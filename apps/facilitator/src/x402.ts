import type { Chain } from "@hrld/core/environments";
import { x402Facilitator } from "@x402/core/facilitator";
import { ExactEvmScheme } from "@x402/evm/exact/facilitator";
import type { FacilitatorEvmSigner } from "@x402/evm";
import { UptoEvmScheme } from "@x402/evm/upto/facilitator";
import { exports } from "cloudflare:workers";
import { concatHex, createPublicClient, encodeFunctionData, hashTypedData, http } from "viem";
import { paymentChains, rpcUrl } from "./chains.ts";
import { facilitatorAccount } from "./key.ts";

const receiptTimeoutMs = 60_000;

export function createFacilitator(env: Env, only?: Chain): x402Facilitator {
  const facilitator = new x402Facilitator();
  const chains = only ? [only] : paymentChains(env).map(({ chain }) => chain);
  for (const chain of chains) {
    const signer = chainSigner(env, chain);
    facilitator.register(chain.network, new ExactEvmScheme(signer));
    facilitator.register(chain.network, new UptoEvmScheme(signer));
  }
  return facilitator;
}

function chainSigner(env: Env, chain: Chain): FacilitatorEvmSigner {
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
    waitForTransactionReceipt: ({ hash }) =>
      client.waitForTransactionReceipt({ hash, timeout: receiptTimeoutMs }),
  };
}
