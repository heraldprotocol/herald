import { env, exports } from "cloudflare:workers";
import { parseGwei } from "viem";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import worker from "../src/index.ts";
import { installFakeChains } from "./fake-chain.ts";
import type { FakeChain } from "./fake-chain.ts";
import {
  bearer,
  facilitatorAddress,
  newAddress,
  facilitatorUrl,
  newBuyer,
  newProvider,
  pay,
  paymentsOf,
  requirementsFor,
} from "./fixtures.ts";
import type { TestAgent } from "./fixtures.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type SettleBody = {
  success: boolean;
  transaction: string;
  network: string;
  payer?: string;
  errorReason?: string;
  errorMessage?: string;
};

const withMainnet = { ...env, MAINNET_ENABLED: "true" };

async function settleOnMainnet(
  fake: FakeChain,
  apiKey: string,
  agent: TestAgent,
  amount = "10000",
): Promise<SettleBody> {
  const requirements = requirementsFor(fake, agent.receivingAddress, amount);
  const response = await worker.fetch(
    new Request(`${facilitatorUrl}/settle`, {
      method: "POST",
      headers: { ...bearer(apiKey), "content-type": "application/json" },
      body: JSON.stringify({
        x402Version: 2,
        paymentPayload: await pay(newBuyer(fake), requirements),
        paymentRequirements: requirements,
      }),
    }),
    withMainnet,
  );
  expect(response.status).toBe(200);
  return response.json();
}

describe("Payments on the mainnet chains", () => {
  test.each([
    ["Arc", "USDC", 5042],
    ["Robinhood", "USDG", 4663],
    ["Monad", "USDC", 143],
  ])(
    "a stock x402 client pays an Agent on %s in %s, and the Payment is recorded",
    async (_name, symbol, chainId) => {
      const fake = installFakeChains().get(chainId)!;
      const { apiKey, agents } = await newProvider();
      const agent = agents[0];

      const body = await settleOnMainnet(fake, apiKey, agent, "250000");

      expect(fake.chain.token.symbol).toBe(symbol);
      expect(body).toMatchObject({ success: true, network: `eip155:${chainId}` });
      expect(fake.balanceOf(agent.receivingAddress)).toBe(250_000n);
      expect(await paymentsOf(agent.id)).toEqual([
        expect.objectContaining({
          chainId,
          asset: fake.chain.token.address,
          amount: "250000",
          transactionHash: body.transaction,
        }),
      ]);
    },
  );

  test("never prices an Arc settlement below Arc's 20 gwei minimum base fee", async () => {
    const fake = installFakeChains().get(5042)!;
    fake.baseFeePerGas = parseGwei("1");
    const { apiKey, agents } = await newProvider();

    const body = await settleOnMainnet(fake, apiKey, agents[0]);

    expect(body.success).toBe(true);
    expect(fake.sent[0]?.maxFeePerGas).toBeGreaterThanOrEqual(parseGwei("20"));
  });
});

describe("a settlement the chain silently drops", () => {
  test("answers failed with its transaction, records no Payment, and gives its nonce to the next settlement", async () => {
    const fake = installFakeChains().get(4663)!;
    const { apiKey, agents } = await newProvider();
    const agent = agents[0];
    vi.useFakeTimers({ toFake: ["Date"] });
    fake.droppingSends = 1;
    fake.onReceiptMiss = () => {
      vi.setSystemTime(Date.now() + 10_000);
    };
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const dropped = await settleOnMainnet(fake, apiKey, agent);
    const refusedBefore = fake.refusedSends.length;
    const next = await settleOnMainnet(fake, apiKey, agent);

    const droppedHash = fake.sent[0]?.hash;
    expect(dropped).toMatchObject({
      success: false,
      errorReason: "transaction_dropped",
      transaction: droppedHash,
      network: "eip155:4663",
    });
    expect(dropped.errorMessage).toContain("Robinhood");
    expect(next.success).toBe(true);
    expect(fake.minedTransactions()).toEqual([
      expect.objectContaining({ hash: next.transaction, from: facilitatorAddress, nonce: 0 }),
    ]);
    expect(fake.refusedSends.slice(refusedBefore)).toEqual([]);
    expect((await paymentsOf(agent.id)).map(({ transactionHash }) => transactionHash)).toEqual([
      next.transaction,
    ]);
    expect(errors).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`${droppedHash}.*Robinhood.*${agent.id}`)),
    );
  });
});

describe("the gas limit of a settlement", () => {
  test.each([
    ["Monad, which charges for the whole limit, gets only the estimate", 143, 90_000n],
    ["Base keeps the limit x402 asked for", 8453, 300_000n],
  ])("%s", async (_name, chainId, expectedGas) => {
    const fake = installFakeChains().get(chainId)!;

    await exports.GasKey.getByName(fake.chain.network).send({
      chainId,
      to: newAddress(),
      data: "0x",
      gas: 300_000n,
    });

    expect(fake.sent.map(({ gas }) => gas)).toEqual([expectedGas]);
  });
});
