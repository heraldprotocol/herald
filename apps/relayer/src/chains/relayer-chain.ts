import { DurableObject } from "cloudflare:workers";
import { isAddress, isHex } from "viem";
import type { Address, Hex } from "viem";
import { z } from "zod";
import { chainClient, findEnabledChain, relayerAccount } from "./clients.ts";

export type RelayerTransaction = { chainId: number; to: Address; data: Hex; gas: bigint };

export type SendOutcome = { sent: true; hash: Hex } | { sent: false; reason: string };

const hex = z.custom<Hex>((value) => typeof value === "string" && isHex(value, { strict: true }));

const transactionBody = z.object({
  chainId: z.number().int(),
  to: z.custom<Address>((value) => typeof value === "string" && isAddress(value)),
  data: hex,
  gas: z.string().regex(/^\d+$/).transform(BigInt),
});

const sendOutcome = z.discriminatedUnion("sent", [
  z.object({ sent: z.literal(true), hash: hex }),
  z.object({ sent: z.literal(false), reason: z.string() }),
]);

const nonceKey = "nonce";

export class RelayerChain extends DurableObject<Env> {
  #queue: Promise<unknown> = Promise.resolve();

  override async fetch(request: Request): Promise<Response> {
    const parsed = transactionBody.safeParse(await request.json());
    if (!parsed.success) {
      return Response.json({ sent: false, reason: z.prettifyError(parsed.error) });
    }
    const next = this.#queue.then(() => this.#send(parsed.data));
    this.#queue = next.catch(() => undefined);
    return Response.json(await next);
  }

  async #send({ chainId, to, data, gas }: RelayerTransaction): Promise<SendOutcome> {
    const chain = findEnabledChain(this.env, chainId);
    const client = chain && chainClient(this.env, chain);
    if (!client) {
      return { sent: false, reason: `No RPC is configured for chain ${chainId}.` };
    }
    const account = relayerAccount(this.env);
    try {
      const stored = (await this.ctx.storage.get<number>(nonceKey)) ?? 0;
      const pending = await client.getTransactionCount({
        address: account.address,
        blockTag: "pending",
      });
      const nonce = Math.max(stored, pending);
      const fees = await client.estimateFeesPerGas();
      const serializedTransaction = await account.signTransaction({
        type: "eip1559",
        chainId,
        nonce,
        to,
        data,
        gas,
        maxFeePerGas: fees.maxFeePerGas,
        maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
      });
      const hash = await client.sendRawTransaction({ serializedTransaction });
      await this.ctx.storage.put(nonceKey, nonce + 1);
      return { sent: true, hash };
    } catch (error) {
      return { sent: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }
}

export async function sendAsRelayer(
  env: Env,
  transaction: RelayerTransaction,
): Promise<SendOutcome> {
  const relayer = env.RELAYER_CHAIN.getByName(String(transaction.chainId));
  try {
    const response = await relayer.fetch("https://relayer-chain/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...transaction, gas: transaction.gas.toString() }),
    });
    const outcome = sendOutcome.safeParse(await response.json());
    return outcome.success ? outcome.data : { sent: false, reason: z.prettifyError(outcome.error) };
  } catch (error) {
    return { sent: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
