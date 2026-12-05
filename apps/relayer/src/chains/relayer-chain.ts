import { Result } from "better-result";
import { DurableObject } from "cloudflare:workers";
import { isAddress, isHex } from "viem";
import type { Address, Hex } from "viem";
import { z } from "zod";
import { chainClient, findEnabledChain, relayerAccount } from "./clients.ts";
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

function nonceKey(relayer: Address): string {
  return `nonce:${relayer}`;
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
        new TransactionNotSentError({ chainId, reason: "no RPC is configured for it" }),
      );
    }
    const account = relayerAccount(this.env);
    return Result.tryPromise({
      try: async () => {
        const stored = (await this.ctx.storage.get<number>(nonceKey(account.address))) ?? 0;
        const pending = await client.getTransactionCount({
          address: account.address,
          blockTag: "pending",
        });
        const nonce = Math.max(stored, pending);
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
        await this.ctx.storage.put(nonceKey(account.address), nonce + 1);
        return hash;
      },
      catch: (cause) => new TransactionNotSentError({ chainId, reason: errorReason(cause) }),
    });
  }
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
