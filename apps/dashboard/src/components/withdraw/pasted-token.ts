import { erc20Abi, getAddress, isAddress, zeroAddress } from "viem";
import { useReadContracts } from "wagmi";
import { fixtureMode } from "@/lib/flags";
import { tokenMark } from "@/lib/marks";
import type { TokenMark } from "@/lib/marks";

export type PastedToken =
  | { state: "empty" }
  | { state: "invalid" }
  | { state: "loading" }
  | { state: "missing" }
  | { state: "ok"; token: TokenMark };

export function usePastedToken(chainId: number | undefined, text: string): PastedToken {
  const trimmed = text.trim();
  const address = isAddress(trimmed, { strict: false }) ? getAddress(trimmed) : undefined;
  const target = address ?? zeroAddress;
  const reads = useReadContracts({
    allowFailure: false,
    contracts: [
      { address: target, abi: erc20Abi, functionName: "name", chainId },
      { address: target, abi: erc20Abi, functionName: "symbol", chainId },
      { address: target, abi: erc20Abi, functionName: "decimals", chainId },
    ],
    query: {
      enabled: address !== undefined && chainId !== undefined && !fixtureMode,
      retry: 1,
      staleTime: Infinity,
    },
  });
  if (trimmed === "") {
    return { state: "empty" };
  }
  if (address === undefined || chainId === undefined) {
    return { state: "invalid" };
  }
  const listed = tokenMark(chainId, { address });
  if (listed?.listed) {
    return { state: "ok", token: listed };
  }
  if (fixtureMode) {
    return {
      state: "ok",
      token: {
        address,
        name: "Test Token",
        symbol: "TEST",
        decimals: 18,
        logo: undefined,
        listed: false,
      },
    };
  }
  if (reads.isPending) {
    return { state: "loading" };
  }
  if (reads.data === undefined) {
    return { state: "missing" };
  }
  const [name, symbol, decimals] = reads.data;
  return {
    state: "ok",
    token: { address, name, symbol, decimals, logo: undefined, listed: false },
  };
}
