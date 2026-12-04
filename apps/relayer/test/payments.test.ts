import { payments } from "@hrld/db/schema";
import { env, exports } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { createAgent, fakeTurnstile, newLabel, relayerUrl, signedInCookie } from "./fixtures.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

type AgentBody = { agent: { id: string; receivingAddress: string } };

async function newAgent(cookie: string): Promise<AgentBody["agent"]> {
  const body: AgentBody = await (await createAgent(cookie, { label: newLabel() })).json();
  return body.agent;
}

async function settled(payment: {
  agentId: string;
  chainId: number;
  asset: string;
  amount: string;
  buyer: string;
  transactionHash: string;
  settledAt: Date;
}) {
  await drizzle(env.DB)
    .insert(payments)
    .values({ id: crypto.randomUUID(), scheme: "exact", ...payment });
}

async function paymentLog(cookie: string, agentId: string): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/${agentId}/payments`, {
    headers: { cookie },
  });
}

const buyer = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";

describe("an Agent's payment log", () => {
  test("lists the Payments the Facilitator settled, newest first, with chain, Buyer, amount and transaction", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    await settled({
      agentId: agent.id,
      chainId: 84_532,
      asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      amount: "10000",
      buyer,
      transactionHash: "0x1111111111111111111111111111111111111111111111111111111111111111",
      settledAt: new Date("2026-12-05T10:00:00Z"),
    });
    await settled({
      agentId: agent.id,
      chainId: 5_042_002,
      asset: "0x3600000000000000000000000000000000000000",
      amount: "2500000",
      buyer,
      transactionHash: "0x2222222222222222222222222222222222222222222222222222222222222222",
      settledAt: new Date("2026-12-05T11:00:00Z"),
    });

    const response = await paymentLog(cookie, agent.id);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      payments: [
        {
          chain: {
            chainId: 5_042_002,
            name: "Arc testnet",
            environment: "testnet",
            explorer: "https://explorer.testnet.arc.io",
          },
          buyer,
          amount: "2500000",
          token: {
            address: "0x3600000000000000000000000000000000000000",
            symbol: "USDC",
            decimals: 6,
          },
          transactionHash: "0x2222222222222222222222222222222222222222222222222222222222222222",
          settledAt: "2026-12-05T11:00:00.000Z",
        },
        {
          chain: {
            chainId: 84_532,
            name: "Base Sepolia",
            environment: "testnet",
            explorer: "https://sepolia.basescan.org",
          },
          buyer,
          amount: "10000",
          token: {
            address: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
            symbol: "USDC",
            decimals: 6,
          },
          transactionHash: "0x1111111111111111111111111111111111111111111111111111111111111111",
          settledAt: "2026-12-05T10:00:00.000Z",
        },
      ],
    });
  });

  test("shows a Payment in a token that isn't the chain's default without a symbol", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    await settled({
      agentId: agent.id,
      chainId: 421_614,
      asset: "0x1111111111111111111111111111111111111111",
      amount: "7",
      buyer,
      transactionHash: "0x3333333333333333333333333333333333333333333333333333333333333333",
      settledAt: new Date(),
    });

    const response = await paymentLog(cookie, agent.id);

    expect(await response.json()).toMatchObject({
      payments: [
        {
          amount: "7",
          token: { address: "0x1111111111111111111111111111111111111111" },
        },
      ],
    });
  });

  test("is empty for an Agent nobody has paid yet", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);

    const response = await paymentLog(cookie, agent.id);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ payments: [] });
  });

  test("is not shown to another Provider", async () => {
    fakeTurnstile();
    const agent = await newAgent(await signedInCookie());
    await settled({
      agentId: agent.id,
      chainId: 84_532,
      asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      amount: "10000",
      buyer,
      transactionHash: "0x4444444444444444444444444444444444444444444444444444444444444444",
      settledAt: new Date(),
    });

    const response = await paymentLog(await signedInCookie(), agent.id);

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "agent_not_found" } });
  });

  test("needs a session", async () => {
    const response = await paymentLog("", crypto.randomUUID());

    expect(response.status).toBe(401);
  });
});
