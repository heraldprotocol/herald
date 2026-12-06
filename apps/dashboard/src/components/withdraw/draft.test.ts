import { chains } from "@hrld/core/environments";
import type { Chain, Environment } from "@hrld/core/environments";
import { describe, expect, it } from "vite-plus/test";
import { fundingOf } from "@/components/withdraw/draft";
import type { Balance } from "@/lib/relayer";

function chainOf(environment: Environment, key: string): Chain {
  const found = chains[environment].find((chain) => chain.key === key);
  if (found === undefined) {
    throw new Error(`No chain ${key}`);
  }
  return found;
}

const base = chainOf("mainnet", "BASE");
const arbitrum = chainOf("mainnet", "ARBITRUM");
const baseSepolia = chainOf("testnet", "BASE_SEPOLIA");
const arc = chainOf("testnet", "ARC_TESTNET");

function balanceOf(chain: Chain, environment: Environment, usdc: string): Balance {
  const [whole = "0", part = ""] = usdc.split(".");
  return {
    chainId: chain.chainId,
    name: chain.name,
    environment,
    token: chain.token,
    amount: BigInt(whole) * 10n ** 6n + BigInt(part.padEnd(6, "0")),
  };
}

function withdraw(balances: Array<Balance>, destination: Chain, amount: string) {
  return fundingOf({
    balances,
    destination,
    gate: { available: true, reason: "" },
    amount,
  }).sources;
}

describe("fundingOf", () => {
  const owners = [balanceOf(base, "mainnet", "1"), balanceOf(arbitrum, "mainnet", "2")];

  it("takes all of Base and the rest from Arbitrum for 2.50 to Base", () => {
    expect(withdraw(owners, base, "2.50")).toEqual([
      { chainId: base.chainId, amount: undefined },
      { chainId: arbitrum.chainId, amount: 1_500_000n },
    ]);
  });

  it("sends 1.50 to Base from Arbitrum alone", () => {
    expect(withdraw(owners, base, "1.50")).toEqual([
      { chainId: arbitrum.chainId, amount: 1_500_000n },
    ]);
  });

  it("sends 1.80 to Arc testnet from Base Sepolia when Arc holds 1.68", () => {
    const balances = [balanceOf(arc, "testnet", "1.68"), balanceOf(baseSepolia, "testnet", "8.42")];
    expect(withdraw(balances, arc, "1.80")).toEqual([
      { chainId: baseSepolia.chainId, amount: 1_800_000n },
    ]);
  });

  it("uses Arc first, then Base Sepolia, for 10 to Arc testnet", () => {
    const balances = [balanceOf(arc, "testnet", "5"), balanceOf(baseSepolia, "testnet", "20")];
    expect(withdraw(balances, arc, "10")).toEqual([
      { chainId: arc.chainId, amount: undefined },
      { chainId: baseSepolia.chainId, amount: 5_000_000n },
    ]);
  });
});

describe("an amount no split can make", () => {
  it("is refused with the nearest amount, as the Relayer refuses it", () => {
    const funding = fundingOf({
      balances: [balanceOf(base, "mainnet", "1"), balanceOf(arbitrum, "mainnet", "1")],
      destination: base,
      gate: { available: true, reason: "" },
      amount: "1.50",
    });

    expect(funding.sources).toEqual([]);
    expect(funding.error).toBe(
      "Herald can’t make $1.50 from parts of at least $1. Ask for $1.00 instead.",
    );
  });
});
