import { chains } from "@hrld/core/environments";
import type { Chain } from "@hrld/core/environments";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { emptyDraft, fundingOf, listedFor, planOf, recipientOf } from "@/components/withdraw/draft";
import { estimateText } from "@/components/withdraw/view";
import { api } from "@/lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
});

function baseSepolia(): Chain {
  const found = chains.testnet.find((chain) => chain.key === "BASE_SEPOLIA");
  if (found === undefined) {
    throw new Error("No Base Sepolia");
  }
  return found;
}

const recipient = "0x2222222222222222222222222222222222222222";

const eth = "0x0000000000000000000000000000000000000000";

function swapPlan(chain: Chain) {
  const funding = fundingOf({
    balances: [
      {
        chainId: chain.chainId,
        name: chain.name,
        environment: "testnet",
        token: chain.token,
        amount: 5_000_000n,
      },
    ],
    destination: chain,
    gate: { available: false, reason: "" },
    amount: "2.50",
  });
  const plan = planOf({
    funding,
    destination: chain.chainId,
    token: listedFor(chain, "native"),
    recipient: recipientOf({ ...emptyDraft, recipient }, undefined),
  });
  if (plan === undefined) {
    throw new Error("The draft built no plan.");
  }
  return plan;
}

describe("quoting a Withdrawal from the Withdraw page", () => {
  it("asks the quote route with the build route's body and reads the expected output", async () => {
    const chain = baseSepolia();
    const sent: Array<{ path: string; method: string | undefined; body: unknown }> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({
        path: String(input),
        method: init?.method,
        body: JSON.parse(String(init?.body)),
      });
      return Response.json({
        quote: {
          destination: {
            chainId: chain.chainId,
            token: { address: eth, symbol: "ETH", decimals: 18 },
          },
          transfers: [
            {
              index: 0,
              chainId: chain.chainId,
              kind: "SWAP",
              token: chain.token,
              maxAmount: "2500000",
              quotedOutput: "1578756625359412",
              minimumOutput: "1570862842232613",
            },
          ],
        },
      });
    });

    const quoted = await api.quote("agent_test", swapPlan(chain), new AbortController().signal);

    expect(sent).toEqual([
      {
        path: "/api/agents/agent_test/withdrawals/quote",
        method: "POST",
        body: { chainId: chain.chainId, token: eth, recipient, amount: "2.5" },
      },
    ]);
    expect(quoted.isOk() ? estimateText(quoted.value) : quoted.error.message).toBe(
      "≈ 0.001578 ETH after fees",
    );
  });
});
