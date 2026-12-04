import { chains, enabledEnvironments, findChain } from "@hrld/core/environments";
import type { Chain, Environment } from "@hrld/core/environments";

const rpcVariables = new Map<number, keyof Env>([
  [8453, "RPC_BASE"],
  [42_161, "RPC_ARBITRUM"],
  [5042, "RPC_ARC"],
  [4663, "RPC_ROBINHOOD"],
  [143, "RPC_MONAD"],
  [84_532, "RPC_BASE_SEPOLIA"],
  [421_614, "RPC_ARBITRUM_SEPOLIA"],
  [5_042_002, "RPC_ARC_TESTNET"],
]);

export type PaymentChain = { chain: Chain; environment: Environment };

export function paymentChains(env: Env): Array<PaymentChain> {
  return enabledEnvironments(env.MAINNET_ENABLED).flatMap((environment) =>
    chains[environment].map((chain) => ({ chain, environment })),
  );
}

export function paymentChain(env: Env, network: string): PaymentChain | undefined {
  const found = findChain({ network });
  if (!found || !enabledEnvironments(env.MAINNET_ENABLED).includes(found.environment)) {
    return undefined;
  }
  return found;
}

export function rpcUrl(env: Env, chain: Chain): string {
  const variable = rpcVariables.get(chain.chainId);
  const url = variable ? env[variable] : undefined;
  if (typeof url !== "string" || url === "") {
    throw new Error(
      `No RPC URL is configured for ${chain.name}. Set ${variable ?? "RPC_<CHAIN>"}.`,
    );
  }
  return url;
}
