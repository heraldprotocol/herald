import { enabledChains, findChain } from "@hrld/core/environments";
import type { Chain, Environment } from "@hrld/core/environments";
import { createPublicClient, http, isHex } from "viem";
import type { Hex, PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";

export type EnabledChain = Chain & { environment: Environment };

export function findEnabledChain(env: Env, chainId: number): EnabledChain | undefined {
  return enabledChains(env.MAINNET_ENABLED).find((chain) => chain.chainId === chainId);
}

export function unavailableReason(env: Env, chainId: number): string {
  const known = findChain({ chainId });
  return known && !findEnabledChain(env, chainId)
    ? `${known.environment} is paused`
    : "no RPC is configured for it";
}

function rpcUrls(env: Env): Map<string, string | undefined> {
  return new Map(
    Object.entries({
      BASE: env.RPC_BASE,
      ARBITRUM: env.RPC_ARBITRUM,
      ARC: env.RPC_ARC,
      ROBINHOOD: env.RPC_ROBINHOOD,
      MONAD: env.RPC_MONAD,
      BASE_SEPOLIA: env.RPC_BASE_SEPOLIA,
      ARBITRUM_SEPOLIA: env.RPC_ARBITRUM_SEPOLIA,
      ARC_TESTNET: env.RPC_ARC_TESTNET,
    }),
  );
}

export function chainClient(env: Env, chain: Chain): PublicClient | undefined {
  const url = rpcUrls(env).get(chain.key);
  if (url === undefined || url === "") {
    return undefined;
  }
  return createPublicClient({ transport: http(url, { retryCount: 1 }) });
}

export function relayerAccount(env: Env): PrivateKeyAccount {
  const key: Hex | string = env.RELAYER_KEY;
  if (!isHex(key, { strict: true })) {
    throw new Error("RELAYER_KEY is not a hex private key.");
  }
  return privateKeyToAccount(key);
}
