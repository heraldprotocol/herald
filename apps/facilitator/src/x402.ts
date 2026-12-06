import type { Chain } from "@hrld/core/environments";
import { x402Facilitator } from "@x402/core/facilitator";
import { ExactEvmScheme } from "@x402/evm/exact/facilitator";
import type { FacilitatorEvmSigner } from "@x402/evm";
import { UptoEvmScheme } from "@x402/evm/upto/facilitator";
import { exports } from "cloudflare:workers";
import {
  concatHex,
  createPublicClient,
  encodeFunctionData,
  hashTypedData,
  http,
  TransactionNotFoundError,
  TransactionReceiptNotFoundError,
  WaitForTransactionReceiptTimeoutError,
} from "viem";
import type { Hex, PublicClient, TransactionReceipt } from "viem";
import { paymentChains, rpcUrl } from "./chains.ts";
import { facilitatorAccount } from "./key.ts";

const receiptTimeoutMs = 60_000;

const receiptPollMs = 1000;

const droppedAfterMs = 15_000;

export type Settlement = { dropped: Hex | undefined };

export class TransactionDroppedError extends Error {
  constructor(hash: Hex) {
    super(`The chain dropped transaction ${hash} without including it.`);
  }
}

export function createFacilitator(
  env: Env,
  only?: Chain,
  settlement?: Settlement,
): x402Facilitator {
  const facilitator = new x402Facilitator();
  const chains = only ? [only] : paymentChains(env).map(({ chain }) => chain);
  for (const chain of chains) {
    const signer = chainSigner(env, chain, settlement);
    facilitator.register(chain.network, new ExactEvmScheme(signer));
    facilitator.register(chain.network, new UptoEvmScheme(signer));
  }
  return facilitator;
}

function chainSigner(env: Env, chain: Chain, settlement?: Settlement): FacilitatorEvmSigner {
  const { address } = facilitatorAccount(env);
  const client = createPublicClient({ transport: http(rpcUrl(env, chain)), pollingInterval: 1000 });
  const gasKey = () => exports.GasKey.getByName(chain.network);
  return {
    getAddresses: () => [address],
    readContract: (args) => client.readContract(args),
    verifyTypedData: ({ address: signer, signature, ...typedData }) =>
      client.verifyHash({ address: signer, signature, hash: hashTypedData(typedData) }),
    getCode: (args) => client.getCode(args),
    writeContract: async ({ address: to, abi, functionName, args, gas, dataSuffix }) => {
      const call = encodeFunctionData({ abi, functionName, args });
      const data = dataSuffix ? concatHex([call, dataSuffix]) : call;
      return gasKey().send({ chainId: chain.chainId, to, data, gas });
    },
    sendTransaction: ({ to, data }) => gasKey().send({ chainId: chain.chainId, to, data }),
    waitForTransactionReceipt: async ({ hash }) => {
      try {
        return await landedReceipt(client, hash);
      } catch (error) {
        if (error instanceof TransactionDroppedError) {
          if (settlement) {
            settlement.dropped = hash;
          }
          await gasKey().forgetNonce();
        }
        throw error;
      }
    },
  };
}

async function landedReceipt(client: PublicClient, hash: Hex): Promise<TransactionReceipt> {
  const sentAt = Date.now();
  for (;;) {
    const receipt = await client.getTransactionReceipt({ hash }).catch((error: unknown) => {
      if (error instanceof TransactionReceiptNotFoundError) {
        return undefined;
      }
      throw error;
    });
    if (receipt) {
      return receipt;
    }
    const waited = Date.now() - sentAt;
    if (waited >= receiptTimeoutMs) {
      throw new WaitForTransactionReceiptTimeoutError({ hash });
    }
    if (waited >= droppedAfterMs && !(await isKnown(client, hash))) {
      throw new TransactionDroppedError(hash);
    }
    await scheduler.wait(receiptPollMs);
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
