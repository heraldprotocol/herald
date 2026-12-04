import { toCoinType } from "viem";

export type Environment = "mainnet" | "testnet";

export type Chain = { name: string; chainId: number; coinType: bigint };

function chain(name: string, chainId: number): Chain {
  return { name, chainId, coinType: toCoinType(chainId) };
}

export const chains: Record<Environment, ReadonlyArray<Chain>> = {
  mainnet: [
    chain("Base", 8453),
    chain("Arbitrum One", 42_161),
    chain("Arc", 5042),
    chain("Robinhood", 4663),
    chain("Monad", 143),
  ],
  testnet: [
    chain("Base Sepolia", 84_532),
    chain("Arbitrum Sepolia", 421_614),
    chain("Arc testnet", 5_042_002),
  ],
};

export function enabledEnvironments(mainnetEnabled: string | undefined): Array<Environment> {
  return mainnetEnabled === "true" ? ["mainnet", "testnet"] : ["testnet"];
}
