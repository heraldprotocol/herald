import { parseGwei, toCoinType } from "viem";
import type { Address } from "viem";

export type Environment = "mainnet" | "testnet";

export type Network = `eip155:${number}`;

export type Token = { address: Address; symbol: string; decimals: number };

export type Chain = {
  name: string;
  chainId: number;
  network: Network;
  coinType: bigint;
  token: Token;
  explorer: string;
  minBaseFeePerGas: bigint;
};

const usdc = (address: Address): Token => ({ address, symbol: "USDC", decimals: 6 });

function chain(
  name: string,
  chainId: number,
  token: Token,
  explorer: string,
  minBaseFeePerGas = 0n,
): Chain {
  return {
    name,
    chainId,
    network: `eip155:${chainId}`,
    coinType: toCoinType(chainId),
    token,
    explorer,
    minBaseFeePerGas,
  };
}

const arcMinBaseFee = parseGwei("20");

export const chains: Record<Environment, ReadonlyArray<Chain>> = {
  mainnet: [
    chain("Base", 8453, usdc("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"), "https://basescan.org"),
    chain(
      "Arbitrum One",
      42_161,
      usdc("0xaf88d065e77c8cC2239327C5EDb3A432268e5831"),
      "https://arbiscan.io",
    ),
    chain(
      "Arc",
      5042,
      usdc("0x3600000000000000000000000000000000000000"),
      "https://explorer.arc.io",
      arcMinBaseFee,
    ),
    chain(
      "Robinhood",
      4663,
      { address: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", symbol: "USDG", decimals: 6 },
      "https://robinhoodchain.blockscout.com",
    ),
    chain(
      "Monad",
      143,
      usdc("0x754704Bc059F8C67012fEd69BC8A327a5aafb603"),
      "https://monadscan.com",
    ),
  ],
  testnet: [
    chain(
      "Base Sepolia",
      84_532,
      usdc("0x036CbD53842c5426634e7929541eC2318f3dCF7e"),
      "https://sepolia.basescan.org",
    ),
    chain(
      "Arbitrum Sepolia",
      421_614,
      usdc("0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d"),
      "https://sepolia.arbiscan.io",
    ),
    chain(
      "Arc testnet",
      5_042_002,
      usdc("0x3600000000000000000000000000000000000000"),
      "https://explorer.testnet.arc.io",
      arcMinBaseFee,
    ),
  ],
};

export function enabledEnvironments(mainnetEnabled: string | undefined): Array<Environment> {
  return mainnetEnabled === "true" ? ["mainnet", "testnet"] : ["testnet"];
}

export function findChain(
  where: { network: string } | { chainId: number },
): { chain: Chain; environment: Environment } | undefined {
  const environments: Array<Environment> = ["mainnet", "testnet"];
  for (const environment of environments) {
    const found = chains[environment].find((candidate) =>
      "network" in where
        ? candidate.network === where.network
        : candidate.chainId === where.chainId,
    );
    if (found) {
      return { chain: found, environment };
    }
  }
  return undefined;
}
