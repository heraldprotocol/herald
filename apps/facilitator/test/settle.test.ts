import { exports } from "cloudflare:workers";
import { parseGwei } from "viem";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { installFakeChains } from "./fake-chain.ts";
import {
  facilitatorAddress,
  facilitatorUrl,
  newAddress,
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

type ErrorBody = { error: { code: string; message: string } };

type SettleBody = {
  success: boolean;
  transaction: string;
  network: string;
  payer?: string;
  errorReason?: string;
};

describe("POST /settle", () => {
  test.each([
    ["Base Sepolia", 84_532],
    ["Arbitrum Sepolia", 421_614],
    ["Arc testnet", 5_042_002],
  ])(
    "settles a Buyer's Payment on %s into the Agent's undeployed Receiving Address and records it",
    async (_name, chainId) => {
      const fake = installFakeChains().get(chainId)!;
      const { apiKey, agents } = await newProvider();
      const agent = agents[0];
      const buyer = newBuyer(fake);
      const requirements = requirementsFor(fake, agent.receivingAddress, "10000");
      const payload = await pay(buyer, requirements);

      const response = await postPayment("/settle", apiKey, payload, requirements);

      expect(response.status).toBe(200);
      const body: SettleBody = await response.json();
      expect(body).toMatchObject({
        success: true,
        network: fake.chain.network,
        payer: buyer.address,
      });
      expect(fake.balanceOf(agent.receivingAddress)).toBe(10_000n);
      expect(fake.minedTransactions()).toEqual([
        expect.objectContaining({ hash: body.transaction, from: facilitatorAddress }),
      ]);
      expect(await paymentsOf(agent.id)).toEqual([
        expect.objectContaining({
          agentId: agent.id,
          chainId,
          scheme: "exact",
          buyer: buyer.address,
          asset: fake.chain.token.address,
          amount: "10000",
          transactionHash: body.transaction,
        }),
      ]);
    },
  );
});

describe("POST /settle refuses", () => {
  test("a request with no API key, or with a wrong one, and sends nothing", async () => {
    const fake = installFakeChains().get(84_532)!;
    const { agents } = await newProvider();
    const requirements = requirementsFor(fake, agents[0].receivingAddress);
    const payload = await pay(newBuyer(fake), requirements);

    const missing = await exports.default.fetch(`${facilitatorUrl}/settle`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        x402Version: 2,
        paymentPayload: payload,
        paymentRequirements: requirements,
      }),
    });
    const wrong = await postPayment("/settle", "hrld_not-a-real-key", payload, requirements);

    expect(missing.status).toBe(401);
    expect(wrong.status).toBe(401);
    const bodies: Array<ErrorBody> = [await missing.json(), await wrong.json()];
    expect(bodies.map((body) => body.error.code)).toEqual(["missing_api_key", "invalid_api_key"]);
    expect(fake.sent).toEqual([]);
    expect(await paymentsOf(agents[0].id)).toEqual([]);
  });

  test("a Payment to another Provider's Agent, without spending gas or recording it", async () => {
    const fake = installFakeChains().get(84_532)!;
    const { apiKey } = await newProvider();
    const other = await newProvider();
    const requirements = requirementsFor(fake, other.agents[0].receivingAddress);
    const buyer = newBuyer(fake);
    const payload = await pay(buyer, requirements);

    const verified = await postPayment("/verify", apiKey, payload, requirements);
    const settled = await postPayment("/settle", apiKey, payload, requirements);

    expect(verified.status).toBe(200);
    expect(await verified.json()).toMatchObject({
      isValid: false,
      invalidReason: "pay_to_not_a_receiving_address",
      payer: buyer.address,
    });
    expect(settled.status).toBe(200);
    expect(await settled.json()).toMatchObject({
      success: false,
      errorReason: "pay_to_not_a_receiving_address",
      transaction: "",
      network: "eip155:84532",
    });
    expect(fake.sent).toEqual([]);
    expect(fake.balanceOf(other.agents[0].receivingAddress)).toBe(0n);
    expect(await paymentsOf(other.agents[0].id)).toEqual([]);
  });

  test("a Payment to an address that is no Agent's Receiving Address", async () => {
    const fake = installFakeChains().get(421_614)!;
    const { apiKey } = await newProvider();
    const requirements = requirementsFor(fake, newAddress());
    const payload = await pay(newBuyer(fake), requirements);

    const response = await postPayment("/settle", apiKey, payload, requirements);

    expect(await response.json()).toMatchObject({
      success: false,
      errorReason: "pay_to_not_a_receiving_address",
    });
    expect(fake.sent).toEqual([]);
  });
});

describe("POST /verify", () => {
  test("checks a Payment to one of the key's Agents without sending it", async () => {
    const fake = installFakeChains().get(5_042_002)!;
    const { apiKey, agents } = await newProvider();
    const buyer = newBuyer(fake);
    const requirements = requirementsFor(fake, agents[0].receivingAddress);
    const payload = await pay(buyer, requirements);

    const response = await postPayment("/verify", apiKey, payload, requirements);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ isValid: true, payer: buyer.address });
    expect(fake.sent).toEqual([]);
    expect(await paymentsOf(agents[0].id)).toEqual([]);
  });

  test("reports a Buyer who can't cover the Payment", async () => {
    const fake = installFakeChains().get(84_532)!;
    const { apiKey, agents } = await newProvider();
    const requirements = requirementsFor(fake, agents[0].receivingAddress, "10000");
    const payload = await pay(newBuyer(fake, 9999n), requirements);

    const response = await postPayment("/verify", apiKey, payload, requirements);

    expect(await response.json()).toMatchObject({ isValid: false });
    expect(fake.sent).toEqual([]);
  });
});

describe("the Facilitator's gas key", () => {
  test("gives concurrent settlements on one chain distinct, consecutive nonces", async () => {
    const fake = installFakeChains().get(84_532)!;
    const { apiKey, agents } = await newProvider();
    const agent = agents[0];
    const payments = await Promise.all(
      Array.from({ length: 6 }, async () => {
        const requirements = requirementsFor(fake, agent.receivingAddress, "1000");
        return { requirements, payload: await pay(newBuyer(fake), requirements) };
      }),
    );

    const responses = await Promise.all(
      payments.map(({ payload, requirements }) =>
        postPayment("/settle", apiKey, payload, requirements),
      ),
    );

    const bodies = await Promise.all(
      responses.map(async (response): Promise<SettleBody> => response.json()),
    );
    expect(bodies.map((body) => body.success)).toEqual([true, true, true, true, true, true]);
    const nonces = fake.sent.map(({ nonce }) => nonce).toSorted((a, b) => a - b);
    expect(nonces).toEqual([0, 1, 2, 3, 4, 5]);
    expect(fake.balanceOf(agent.receivingAddress)).toBe(6000n);
    expect(await paymentsOf(agent.id)).toHaveLength(6);
  });

  test("picks up the chain's nonce when the key was used elsewhere", async () => {
    const fake = installFakeChains().get(421_614)!;
    const { apiKey, agents } = await newProvider();
    const settleOne = async () => {
      const requirements = requirementsFor(fake, agents[0].receivingAddress, "1000");
      const payload = await pay(newBuyer(fake), requirements);
      const response = await postPayment("/settle", apiKey, payload, requirements);
      const body: SettleBody = await response.json();
      return body;
    };
    await settleOne();

    fake.useNonces(facilitatorAddress, 3);
    const body = await settleOne();

    expect(body.success).toBe(true);
    expect(fake.minedTransactions().map(({ nonce }) => nonce)).toEqual([0, 4]);
  });

  test("never prices an Arc testnet settlement below Arc's 20 gwei minimum base fee", async () => {
    const fake = installFakeChains().get(5_042_002)!;
    fake.baseFeePerGas = parseGwei("1");
    fake.maxPriorityFeePerGas = parseGwei("0.001");
    const { apiKey, agents } = await newProvider();
    const requirements = requirementsFor(fake, agents[0].receivingAddress);
    const payload = await pay(newBuyer(fake), requirements);

    const response = await postPayment("/settle", apiKey, payload, requirements);

    expect(await response.json()).toMatchObject({ success: true });
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0].maxFeePerGas).toBeGreaterThanOrEqual(parseGwei("20"));
  });
});
