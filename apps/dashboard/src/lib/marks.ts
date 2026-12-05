import { chains, findChain } from "@hrld/core/environments";
import type { Chain, Environment } from "@hrld/core/environments";
import { isAddress, isAddressEqual, zeroAddress } from "viem";
import type { Address } from "viem";
import arbitrum from "@/assets/logos/chain-arbitrum.svg?url";
import arc from "@/assets/logos/chain-arc.svg?url";
import base from "@/assets/logos/chain-base.svg?url";
import monad from "@/assets/logos/chain-monad.svg?url";
import robinhood from "@/assets/logos/chain-robinhood.svg?url";
import eth from "@/assets/logos/token-eth.svg?url";
import mon from "@/assets/logos/token-mon.svg?url";
import usdc from "@/assets/logos/token-usdc.svg?url";
import usdg from "@/assets/logos/token-usdg.svg?url";

const chainLogos = new Map<string, string>([
  ["BASE", base],
  ["BASE_SEPOLIA", base],
  ["ARBITRUM", arbitrum],
  ["ARBITRUM_SEPOLIA", arbitrum],
  ["ARC", arc],
  ["ARC_TESTNET", arc],
  ["ROBINHOOD", robinhood],
  ["MONAD", monad],
]);

export type TokenMark = {
  address: Address;
  symbol: string;
  name: string;
  decimals: number;
  logo: string | undefined;
  listed: boolean;
};

const tokenFaces = new Map<string, { name: string; logo: string }>([
  ["USDC", { name: "USD Coin", logo: usdc }],
  ["USDG", { name: "Global Dollar", logo: usdg }],
  ["ETH", { name: "Ether", logo: eth }],
  ["MON", { name: "Monad", logo: mon }],
]);

export function chainLogo(chain: Pick<Chain, "key">): string | undefined {
  return chainLogos.get(chain.key);
}

export function chainById(chainId: number): Chain | undefined {
  return findChain({ chainId })?.chain;
}

export function chainsOf(environment: Environment): ReadonlyArray<Chain> {
  return chains[environment];
}

export function isTestnetChain(chainId: number): boolean {
  return findChain({ chainId })?.environment === "testnet";
}

function face(
  token: { address: Address; symbol: string; decimals: number },
  listed: boolean,
): TokenMark {
  const known = tokenFaces.get(token.symbol);
  return {
    ...token,
    name: known?.name ?? token.symbol,
    logo: known?.logo,
    listed,
  };
}

export function listedTokens(chain: Chain): Array<TokenMark> {
  const stable = face(chain.token, true);
  if (chain.native.symbol === chain.token.symbol) {
    return [stable];
  }
  return [stable, face(chain.native, true)];
}

export function tokenMark(
  chainId: number,
  token: { address: string; symbol?: string | undefined; decimals?: number | undefined },
): TokenMark | undefined {
  const address = token.address;
  if (!isAddress(address, { strict: false })) {
    return undefined;
  }
  const chain = chainById(chainId);
  if (chain) {
    const listed = listedTokens(chain).find((candidate) =>
      isAddressEqual(candidate.address, address),
    );
    if (listed) {
      return listed;
    }
    if (isAddressEqual(address, zeroAddress)) {
      return face(chain.native, true);
    }
  }
  if (token.symbol === undefined || token.decimals === undefined) {
    return undefined;
  }
  return face({ address, symbol: token.symbol, decimals: token.decimals }, false);
}
