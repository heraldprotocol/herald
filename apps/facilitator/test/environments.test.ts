import type { Network } from "@x402/core/types";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import worker from "../src/index.ts";
import { installFakeChains } from "./fake-chain.ts";
import {
  bearer,
  facilitatorUrl,
  newBuyer,
  newProvider,
  pay,
  paymentsOf,
  postPayment,
  requirementsFor,
} from "./fixtures.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

type SupportedBody = { kinds: Array<{ scheme: string; network: string }> };

const withMainnet = { ...env, MAINNET_ENABLED: "true" };

async function settleWithMainnetOn(
  apiKey: string,
  body: { paymentPayload: unknown; paymentRequirements: unknown },
): Promise<Response> {
  return worker.fetch(
    new Request(`${facilitatorUrl}/settle`, {
      method: "POST",
      headers: { ...bearer(apiKey), "content-type": "application/json" },
      body: JSON.stringify({ x402Version: 2, ...body }),
    }),
    withMainnet,
  );
}

describe("the Environment of a Payment comes from its network ID", () => {
  test("a mainnet network is refused while mainnet is off, for a key that settles on testnet", async () => {
    const fakes = installFakeChains();
    const base = fakes.get(8453)!;
    const baseSepolia = fakes.get(84_532)!;
    const { apiKey, agents } = await newProvider();
    const agent = agents[0];
    const mainnetRequirements = requirementsFor(base, agent.receivingAddress);
    const testnetRequirements = requirementsFor(baseSepolia, agent.receivingAddress);

    const mainnet = await postPayment(
      "/settle",
      apiKey,
      await pay(newBuyer(base), mainnetRequirements),
      mainnetRequirements,
    );
    const testnet = await postPayment(
      "/settle",
      apiKey,
      await pay(newBuyer(baseSepolia), testnetRequirements),
      testnetRequirements,
    );

    expect(await mainnet.json()).toMatchObject({
      success: false,
      errorReason: "unsupported_network",
      network: "eip155:8453",
    });
    expect(await testnet.json()).toMatchObject({ success: true, network: "eip155:84532" });
    expect(base.sent).toEqual([]);
    expect((await paymentsOf(agent.id)).map(({ chainId }) => chainId)).toEqual([84_532]);
  });

  test("with mainnet on, the same API key settles on mainnet and testnet networks, each recorded on its own chain", async () => {
    const fakes = installFakeChains();
    const base = fakes.get(8453)!;
    const baseSepolia = fakes.get(84_532)!;
    const { apiKey, agents } = await newProvider();
    const agent = agents[0];
    const mainnetRequirements = requirementsFor(base, agent.receivingAddress, "20000");
    const testnetRequirements = requirementsFor(baseSepolia, agent.receivingAddress, "30000");

    const mainnet = await settleWithMainnetOn(apiKey, {
      paymentPayload: await pay(newBuyer(base), mainnetRequirements),
      paymentRequirements: mainnetRequirements,
    });
    const testnet = await settleWithMainnetOn(apiKey, {
      paymentPayload: await pay(newBuyer(baseSepolia), testnetRequirements),
      paymentRequirements: testnetRequirements,
    });

    expect(await mainnet.json()).toMatchObject({ success: true, network: "eip155:8453" });
    expect(await testnet.json()).toMatchObject({ success: true, network: "eip155:84532" });
    expect(base.balanceOf(agent.receivingAddress)).toBe(20_000n);
    expect(baseSepolia.balanceOf(agent.receivingAddress)).toBe(30_000n);
    const recorded = await paymentsOf(agent.id);
    expect(
      recorded
        .map(({ chainId, amount }) => ({ chainId, amount }))
        .toSorted((a, b) => a.chainId - b.chainId),
    ).toEqual([
      { chainId: 8453, amount: "20000" },
      { chainId: 84_532, amount: "30000" },
    ]);
  });

  test("a network that is in neither Environment is refused", async () => {
    const fakes = installFakeChains();
    const { apiKey, agents } = await newProvider();
    const ethereum: Network = "eip155:1";
    const requirements = {
      ...requirementsFor(fakes.get(8453)!, agents[0].receivingAddress),
      network: ethereum,
    };

    const response = await settleWithMainnetOn(apiKey, {
      paymentPayload: { x402Version: 2, accepted: requirements, payload: {} },
      paymentRequirements: requirements,
    });

    expect(await response.json()).toMatchObject({
      success: false,
      errorReason: "unsupported_network",
    });
  });

  test("GET /supported lists mainnet networks next to testnet ones once mainnet is on", async () => {
    const { apiKey } = await newProvider();

    const response = await worker.fetch(
      new Request(`${facilitatorUrl}/supported`, { headers: bearer(apiKey) }),
      withMainnet,
    );

    const body: SupportedBody = await response.json();
    expect([...new Set(body.kinds.map(({ network }) => network))]).toEqual([
      "eip155:8453",
      "eip155:42161",
      "eip155:5042",
      "eip155:4663",
      "eip155:143",
      "eip155:84532",
      "eip155:421614",
      "eip155:5042002",
    ]);
  });
});

describe("a chain with no RPC URL configured", () => {
  test("is not listed, and its Payments are refused while other chains keep settling", async () => {
    const fakes = installFakeChains();
    const arc = fakes.get(5_042_002)!;
    const { apiKey, agents } = await newProvider();
    const withoutArc = { ...env, RPC_ARC_TESTNET: "" };
    const requirements = requirementsFor(arc, agents[0].receivingAddress);

    const supported = await worker.fetch(
      new Request(`${facilitatorUrl}/supported`, { headers: bearer(apiKey) }),
      withoutArc,
    );
    const settled = await worker.fetch(
      new Request(`${facilitatorUrl}/settle`, {
        method: "POST",
        headers: { ...bearer(apiKey), "content-type": "application/json" },
        body: JSON.stringify({
          x402Version: 2,
          paymentPayload: await pay(newBuyer(arc), requirements),
          paymentRequirements: requirements,
        }),
      }),
      withoutArc,
    );

    expect(supported.status).toBe(200);
    const body: SupportedBody = await supported.json();
    expect([...new Set(body.kinds.map(({ network }) => network))]).toEqual([
      "eip155:84532",
      "eip155:421614",
    ]);
    expect(await settled.json()).toMatchObject({
      success: false,
      errorReason: "unsupported_network",
    });
    expect(arc.sent).toEqual([]);
  });
});
