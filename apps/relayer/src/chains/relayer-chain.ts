import { Result } from "better-result";
import { DurableObject } from "cloudflare:workers";
import { isAddress, isHex, TransactionNotFoundError } from "viem";
import type { Address, Hex, PublicClient } from "viem";
import { z } from "zod";
import { chainClient, findEnabledChain, relayerAccount, unavailableReason } from "./clients.ts";
import { TransactionNotSentError } from "./errors.ts";

export type RelayerTransaction = { chainId: number; to: Address; data: Hex; gas: bigint };

const hex = z.custom<Hex>((value) => typeof value === "string" && isHex(value, { strict: true }));

const notSentWire = z.object({
  _tag: z.literal("TransactionNotSentError"),
  chainId: z.number(),
  reason: z.string(),
});

const sendResultCodec = Result.codec({
  serialize: {
    ok: hex,
    err: z
      .instanceof(TransactionNotSentError)
      .transform(({ _tag, chainId, reason }) => ({ _tag, chainId, reason })),
  },
  deserialize: {
    ok: hex,
    err: notSentWire.transform((wire) => new TransactionNotSentError(wire)),
  },
});

const transactionBody = z.object({
  chainId: z.number().int(),
  to: z.custom<Address>((value) => typeof value === "string" && isAddress(value)),
  data: hex,
  gas: z.string().regex(/^\d+$/).transform(BigInt),
});

const droppedAfterMs = 60_000;

type SentRecord = { nonce: number; hash: Hex; raw: Hex; sentAt: number; rebroadcast: boolean };

type UnrecordedGap = { nonce: number; seenAt: number };

function nonceKey(relayer: Address): string {
  return `nonce:${relayer}`;
}

function sentPrefix(relayer: Address): string {
  return `sent:${relayer}:`;
}

function sentKey(relayer: Address, nonce: number): string {
  return `${sentPrefix(relayer)}${nonce}`;
}

function gapKey(relayer: Address): string {
  return `gap:${relayer}`;
}

export class RelayerChain extends DurableObject<Env> {
  #queue: Promise<unknown> = Promise.resolve();

  override async fetch(request: Request): Promise<Response> {
    const transaction = transactionBody.parse(await request.json());
    const next = this.#queue.then(() => this.#send(transaction));
    this.#queue = next.catch(() => undefined);
    return Response.json(sendResultCodec.serializeUnsafe(await next));
  }

  async #send({
    chainId,
    to,
    data,
    gas,
  }: RelayerTransaction): Promise<Result<Hex, TransactionNotSentError>> {
    const chain = findEnabledChain(this.env, chainId);
    const client = chain && chainClient(this.env, chain);
    if (!client) {
      return Result.err(
        new TransactionNotSentError({ chainId, reason: unavailableReason(this.env, chainId) }),
      );
    }
    const account = relayerAccount(this.env);
    return Result.tryPromise({
      try: async () => {
        const outstanding = await this.#recoverDropped(client, account.address);
        const pending = await client.getTransactionCount({
          address: account.address,
          blockTag: "pending",
        });
        const stored = await this.#closeUnrecordedGap(account.address, pending, outstanding);
        let nonce = Math.max(stored, pending);
        while (outstanding.has(nonce)) {
          nonce += 1;
        }
        const fees = await client.estimateFeesPerGas();
        const floor = chain.minBaseFeePerGas + fees.maxPriorityFeePerGas;
        const serializedTransaction = await account.signTransaction({
          type: "eip1559",
          chainId,
          nonce,
          to,
          data,
          gas,
          maxFeePerGas: fees.maxFeePerGas > floor ? fees.maxFeePerGas : floor,
          maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
        });
        const hash = await client.sendRawTransaction({ serializedTransaction });
        const sent: SentRecord = {
          nonce,
          hash,
          raw: serializedTransaction,
          sentAt: Date.now(),
          rebroadcast: false,
        };
        await this.ctx.storage.put({
          [nonceKey(account.address)]: nonce + 1,
          [sentKey(account.address, nonce)]: sent,
        });
        return hash;
      },
      catch: (cause) => new TransactionNotSentError({ chainId, reason: errorReason(cause) }),
    });
  }

  async #recoverDropped(client: PublicClient, relayer: Address): Promise<Set<number>> {
    const records = await this.ctx.storage.list<SentRecord>({ prefix: sentPrefix(relayer) });
    const outstanding = new Set<number>();
    if (records.size === 0) {
      return outstanding;
    }
    const mined = await client.getTransactionCount({ address: relayer, blockTag: "latest" });
    const sorted = [...records.values()].sort((a, b) => a.nonce - b.nonce);
    for (const record of sorted) {
      const key = sentKey(relayer, record.nonce);
      if (record.nonce < mined) {
        await this.ctx.storage.delete(key);
        continue;
      }
      if (Date.now() - record.sentAt < droppedAfterMs || (await isKnown(client, record.hash))) {
        outstanding.add(record.nonce);
        continue;
      }
      if (!record.rebroadcast && (await rebroadcast(client, record))) {
        await this.ctx.storage.put(key, { ...record, sentAt: Date.now(), rebroadcast: true });
        outstanding.add(record.nonce);
        continue;
      }
      const pending = await client.getTransactionCount({ address: relayer, blockTag: "pending" });
      await this.ctx.storage.transaction(async (storage) => {
        await storage.delete(key);
        await storage.put(nonceKey(relayer), pending);
      });
    }
    return outstanding;
  }

  async #closeUnrecordedGap(
    relayer: Address,
    pending: number,
    outstanding: Set<number>,
  ): Promise<number> {
    const stored = (await this.ctx.storage.get<number>(nonceKey(relayer))) ?? 0;
    const gap = await this.ctx.storage.get<UnrecordedGap>(gapKey(relayer));
    if (stored <= pending || outstanding.has(pending)) {
      if (gap) {
        await this.ctx.storage.delete(gapKey(relayer));
      }
      return stored;
    }
    if (gap?.nonce !== pending) {
      await this.ctx.storage.put(gapKey(relayer), { nonce: pending, seenAt: Date.now() });
      return stored;
    }
    if (Date.now() - gap.seenAt < droppedAfterMs) {
      return stored;
    }
    await this.ctx.storage.transaction(async (storage) => {
      await storage.delete(gapKey(relayer));
      await storage.put(nonceKey(relayer), pending);
    });
    return pending;
  }
}

async function isKnown(client: PublicClient, hash: Hex): Promise<boolean> {
  return client.getTransaction({ hash }).then(
    () => true,
    (error: unknown) => {
      if (error instanceof TransactionNotFoundError) {
        return false;
      }
      throw error;
    },
  );
}

async function rebroadcast(client: PublicClient, record: SentRecord): Promise<boolean> {
  await Result.tryPromise(() => client.sendRawTransaction({ serializedTransaction: record.raw }));
  return isKnown(client, record.hash);
}

function errorReason(cause: unknown): string {
  return cause instanceof Error ? cause.message : "unknown error";
}

export async function sendAsRelayer(
  env: Env,
  transaction: RelayerTransaction,
): Promise<Result<Hex, TransactionNotSentError>> {
  const relayer = env.RELAYER_CHAIN.getByName(String(transaction.chainId));
  const reply = await Result.tryPromise({
    try: async () => {
      const response = await relayer.fetch("https://relayer-chain/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...transaction, gas: transaction.gas.toString() }),
      });
      const body: unknown = await response.json();
      return body;
    },
    catch: (cause) =>
      new TransactionNotSentError({ chainId: transaction.chainId, reason: errorReason(cause) }),
  });
  if (reply.isErr()) {
    return Result.err(reply.error);
  }
  return await sendResultCodec.deserializeUnsafe(reply.value);
}
