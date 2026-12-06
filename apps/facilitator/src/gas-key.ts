import { findChain } from "@hrld/core/environments";
import type { Chain } from "@hrld/core/environments";
import { DurableObject } from "cloudflare:workers";
import { createPublicClient, createWalletClient, http } from "viem";
import type { Address, Hex, PublicClient } from "viem";
import { rpcUrl } from "./chains.ts";
import { facilitatorAccount } from "./key.ts";

export type SendRequest = { chainId: number; to: Address; data: Hex; gas?: bigint };

const nonceErrors = /nonce too (low|high)|already known|replacement transaction underpriced/i;

export class GasKey extends DurableObject<Env> {
  #nextNonce: number | undefined;
  #queue: Promise<unknown> = Promise.resolve();

  async send(request: SendRequest): Promise<Hex> {
    const chain = findChain({ chainId: request.chainId })?.chain;
    if (!chain) {
      throw new Error(`Chain ${request.chainId} is not a Payment chain.`);
    }
    const account = facilitatorAccount(this.env);
    const transport = http(rpcUrl(this.env, chain));
    const client = createPublicClient({ transport });
    const wallet = createWalletClient({ transport });
    const estimate = () =>
      client.estimateGas({ account: account.address, to: request.to, data: request.data });
    const gas = chain.chargesGasLimit
      ? ((await estimate()) * 11n) / 10n
      : (request.gas ?? (await estimate()));
    const fees = await feesPerGas(client, chain);
    return this.#serially(async () => {
      for (let attempt = 0; ; attempt++) {
        const nonce =
          this.#nextNonce ??
          (await client.getTransactionCount({ address: account.address, blockTag: "pending" }));
        const serializedTransaction = await account.signTransaction({
          type: "eip1559",
          chainId: chain.chainId,
          to: request.to,
          data: request.data,
          gas,
          nonce,
          ...fees,
        });
        try {
          const hash = await wallet.sendRawTransaction({ serializedTransaction });
          this.#nextNonce = nonce + 1;
          return hash;
        } catch (error) {
          this.#nextNonce = undefined;
          if (attempt === 0 && nonceErrors.test(String(error))) {
            continue;
          }
          throw error;
        }
      }
    });
  }

  async forgetNonce(): Promise<void> {
    await this.#serially(async () => {
      this.#nextNonce = undefined;
    });
  }

  #serially<T>(run: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(run);
    this.#queue = result.catch(() => undefined);
    return result;
  }
}

async function feesPerGas(
  client: PublicClient,
  chain: Chain,
): Promise<{ maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }> {
  const { maxFeePerGas, maxPriorityFeePerGas } = await client.estimateFeesPerGas();
  const floor = chain.minBaseFeePerGas + maxPriorityFeePerGas;
  return { maxFeePerGas: maxFeePerGas > floor ? maxFeePerGas : floor, maxPriorityFeePerGas };
}
