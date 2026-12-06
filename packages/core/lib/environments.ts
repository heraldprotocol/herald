import { parseGwei, toCoinType, zeroAddress } from "viem";
import type { Address } from "viem";

export type Environment = "mainnet" | "testnet";

export type Network = `eip155:${number}`;

export type Token = { address: Address; symbol: string; decimals: number };

export type Chain = {
  name: string;
  key: string;
  chainId: number;
  network: Network;
  coinType: bigint;
  token: Token;
  explorer: string;
  native: Token;
  universalRouter: Address | undefined;
  spokePool: Address | undefined;
  minBaseFeePerGas: bigint;
  deployGas: bigint;
  chargesGasLimit: boolean;
};

const eip7825Cap = 16_777_216n;

const usdc = (address: Address): Token => ({ address, symbol: "USDC", decimals: 6 });

const native = (symbol: string): Token => ({ address: zeroAddress, symbol, decimals: 18 });

const eth = native("ETH");

function chain(
  name: string,
  key: string,
  chainId: number,
  token: Token,
  explorer: string,
  {
    nativeToken = eth,
    universalRouter,
    spokePool,
    minBaseFeePerGas = 0n,
    deployGas = eip7825Cap,
    chargesGasLimit = false,
  }: {
    nativeToken?: Token;
    universalRouter?: Address;
    spokePool?: Address;
    minBaseFeePerGas?: bigint;
    deployGas?: bigint;
    chargesGasLimit?: boolean;
  } = {},
): Chain {
  return {
    name,
    key,
    chainId,
    network: `eip155:${chainId}`,
    coinType: toCoinType(chainId),
    token,
    explorer,
    native: nativeToken,
    universalRouter,
    spokePool,
    minBaseFeePerGas,
    deployGas,
    chargesGasLimit,
  };
}

const arcMinBaseFee = parseGwei("20");

export const chains: Record<Environment, ReadonlyArray<Chain>> = {
  mainnet: [
    chain(
      "Base",
      "BASE",
      8453,
      usdc("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"),
      "https://basescan.org",
      {
        universalRouter: "0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40",
        spokePool: "0x09aea4b2242abC8bb4BB78D537A67a245A7bEC64",
      },
    ),
    chain(
      "Arbitrum One",
      "ARBITRUM",
      42_161,
      usdc("0xaf88d065e77c8cC2239327C5EDb3A432268e5831"),
      "https://arbiscan.io",
      {
        universalRouter: "0x2d01411773c8C24805306E89A41F7855C3c4Fe65",
        spokePool: "0xe35e9842fceaCA96570B734083f4a58e8F7C5f2A",
        deployGas: 25_000_000n,
      },
    ),
    chain(
      "Arc",
      "ARC",
      5042,
      usdc("0x3600000000000000000000000000000000000000"),
      "https://explorer.arc.io",
      {
        nativeToken: native("USDC"),
        universalRouter: "0x8702463e73f74d0b6765aBceb314Ef07aCb92650",
        spokePool: "0x9b4A302A548c7e313c2b74C461db7b84d3074A84",
        minBaseFeePerGas: arcMinBaseFee,
      },
    ),
    chain(
      "Robinhood",
      "ROBINHOOD",
      4663,
      { address: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", symbol: "USDG", decimals: 6 },
      "https://robinhoodchain.blockscout.com",
      {
        universalRouter: "0x204FAca1764B154221e35c0d20aBb3c525710498",
        spokePool: "0xD29C85F15DF544bA632C9E25829fd29d767d7978",
        deployGas: 30_000_000n,
      },
    ),
    chain(
      "Monad",
      "MONAD",
      143,
      usdc("0x754704Bc059F8C67012fEd69BC8A327a5aafb603"),
      "https://monadscan.com",
      {
        nativeToken: native("MON"),
        universalRouter: "0xa6CE4F10d83dBdDAc17E68e1837ca9cE6a1b596e",
        spokePool: "0xd2ecb3afe598b746F8123CaE365a598DA831A449",
        deployGas: 25_000_000n,
        chargesGasLimit: true,
      },
    ),
  ],
  testnet: [
    chain(
      "Base Sepolia",
      "BASE_SEPOLIA",
      84_532,
      usdc("0x036CbD53842c5426634e7929541eC2318f3dCF7e"),
      "https://sepolia.basescan.org",
      { universalRouter: "0x8702463e73f74d0b6765aBceb314Ef07aCb92650" },
    ),
    chain(
      "Arbitrum Sepolia",
      "ARBITRUM_SEPOLIA",
      421_614,
      usdc("0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d"),
      "https://sepolia.arbiscan.io",
      { deployGas: 25_000_000n },
    ),
    chain(
      "Arc testnet",
      "ARC_TESTNET",
      5_042_002,
      usdc("0x3600000000000000000000000000000000000000"),
      "https://explorer.testnet.arc.io",
      { nativeToken: native("USDC"), minBaseFeePerGas: arcMinBaseFee },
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

export function enabledChains(
  mainnetEnabled: string | undefined,
): Array<Chain & { environment: Environment }> {
  return enabledEnvironments(mainnetEnabled).flatMap((environment) =>
    chains[environment].map((chain) => ({ ...chain, environment })),
  );
}
