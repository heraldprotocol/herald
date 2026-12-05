import { chains } from "@hrld/core/environments";
import type { Chain } from "@hrld/core/environments";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { emptyDraft, fundingOf, listedFor, planOf, recipientOf } from "@/components/withdraw/draft";
import { api } from "@/lib/api";
import type { Balance } from "@/lib/relayer";

afterEach(() => {
  vi.unstubAllGlobals();
});

const baseSepolia = chains.testnet.find((chain) => chain.key === "BASE_SEPOLIA");

const recipient = "0x2222222222222222222222222222222222222222";

function balanceOn(chain: Chain, amount: bigint): Balance {
  return {
    chainId: chain.chainId,
    name: chain.name,
    environment: "testnet",
    token: chain.token,
    amount,
  };
}

type Sent = { path: string; method: string | undefined; body: unknown };

async function sentBody(chain: Chain, amount: string | undefined): Promise<Array<Sent>> {
  const bodies: Array<Sent> = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push({
      path: String(input),
      method: init?.method,
      body: JSON.parse(String(init?.body)),
    });
    return Response.json(
      { error: { code: "below_minimum", message: "Refused for the test." } },
      { status: 422 },
    );
  });
  const funding = fundingOf({
    balances: [balanceOn(chain, 5_000_000n)],
    destination: chain,
    gate: { available: false, reason: "" },
    amount,
  });
  const plan = planOf({
    funding,
    destination: chain.chainId,
    token: listedFor(chain, "stable"),
    recipient: recipientOf({ ...emptyDraft, recipient }, undefined),
  });
  if (plan === undefined) {
    throw new Error("The draft built no plan.");
  }
  const built = await api.build("agent_test", plan);
  expect(built.isErr()).toBe(true);
  return bodies;
}

describe("building a Withdrawal from the Withdraw page", () => {
  it("sends the amount the Provider typed with the build route's body", async () => {
    if (baseSepolia === undefined) {
      throw new Error("No Base Sepolia");
    }

    expect(await sentBody(baseSepolia, "2.50")).toEqual([
      {
        path: "/api/agents/agent_test/withdrawals",
        method: "POST",
        body: {
          chainId: baseSepolia.chainId,
          token: baseSepolia.token.address,
          recipient,
          amount: "2.5",
        },
      },
    ]);
  });

  it("sends no amount for Max, so the whole Balance on the chain moves", async () => {
    if (baseSepolia === undefined) {
      throw new Error("No Base Sepolia");
    }

    expect(await sentBody(baseSepolia, undefined)).toEqual([
      {
        path: "/api/agents/agent_test/withdrawals",
        method: "POST",
        body: { chainId: baseSepolia.chainId, token: baseSepolia.token.address, recipient },
      },
    ]);
  });
});
