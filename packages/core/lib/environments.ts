import { toCoinType } from "viem";
import type { Address } from "viem";

export type Environment = "mainnet" | "testnet";

export type Chain = {
  name: string;
  key: string;
  chainId: number;
  coinType: bigint;
  stablecoin: Address;
  deployGas: bigint;
};

const eip7825Cap = 16_777_216n;

function chain(
  name: string,
  key: string,
  chainId: number,
  stablecoin: Address,
  deployGas: bigint = eip7825Cap,
): Chain {
  return { name, key, chainId, coinType: toCoinType(chainId), stablecoin, deployGas };
}

export const chains: Record<Environment, ReadonlyArray<Chain>> = {
  mainnet: [
    chain("Base", "BASE", 8453, "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"),
    chain(
      "Arbitrum One",
      "ARBITRUM",
      42_161,
      "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
      25_000_000n,
    ),
    chain("Arc", "ARC", 5042, "0x3600000000000000000000000000000000000000"),
    chain(
      "Robinhood",
      "ROBINHOOD",
      4663,
      "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
      30_000_000n,
    ),
    chain("Monad", "MONAD", 143, "0x754704Bc059F8C67012fEd69BC8A327a5aafb603"),
  ],
  testnet: [
    chain("Base Sepolia", "BASE_SEPOLIA", 84_532, "0x036CbD53842c5426634e7929541eC2318f3dCF7e"),
    chain(
      "Arbitrum Sepolia",
      "ARBITRUM_SEPOLIA",
      421_614,
      "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
      25_000_000n,
    ),
    chain("Arc testnet", "ARC_TESTNET", 5_042_002, "0x3600000000000000000000000000000000000000"),
  ],
};

export function enabledEnvironments(mainnetEnabled: string | undefined): Array<Environment> {
  return mainnetEnabled === "true" ? ["mainnet", "testnet"] : ["testnet"];
}

export function enabledChains(
  mainnetEnabled: string | undefined,
): Array<Chain & { environment: Environment }> {
  return enabledEnvironments(mainnetEnabled).flatMap((environment) =>
    chains[environment].map((chain) => ({ ...chain, environment })),
  );
}
