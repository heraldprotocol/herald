import { fromAny, fromPartial } from "@total-typescript/shoehorn";
import type { PaymentPayload, PaymentRequirements } from "@x402/core/types";
import { runDurableObjectAlarm } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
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
  requirementsFor,
} from "./fixtures.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const paymentInsert = 'insert into "payments"';

type SettleBody = { success: boolean; transaction: string; network: string };

function failingPaymentInserts(): D1Database {
  return fromPartial({
    prepare: (sql: string) => {
      if (sql.startsWith(paymentInsert)) {
        throw new Error("D1 is unavailable.");
      }
      return env.DB.prepare(sql);
    },
  });
}

function paymentInsertsThatLandButFail(): D1Database {
  return fromPartial({
    prepare: (sql: string) => {
      const statement = env.DB.prepare(sql);
      if (!sql.startsWith(paymentInsert)) {
        return statement;
      }
      return fromPartial({
        bind: (...values: Array<unknown>) =>
          fromPartial({
            run: async () => {
              await statement.bind(...values).run();
              throw new Error("D1 timed out after the write.");
            },
          }),
      });
    },
  });
}

function refusePaymentInsertsEverywhere() {
  const d1 = fromAny<D1Database, unknown>(Object.getPrototypeOf(env.DB));
  const prepare = d1.prepare;
  return vi.spyOn(d1, "prepare").mockImplementation(function (this: D1Database, sql: string) {
    if (sql.startsWith(paymentInsert)) {
      throw new Error("D1 is unavailable.");
    }
    return prepare.call(this, sql);
  });
}

async function settleWith(
  db: D1Database,
  apiKey: string,
  paymentPayload: PaymentPayload,
  paymentRequirements: PaymentRequirements,
): Promise<SettleBody> {
  const response = await worker.fetch(
    new Request(`${facilitatorUrl}/settle`, {
      method: "POST",
      headers: { ...bearer(apiKey), "content-type": "application/json" },
      body: JSON.stringify({ x402Version: 2, paymentPayload, paymentRequirements }),
    }),
    { ...env, DB: db },
  );
  expect(response.status).toBe(200);
  return response.json();
}

describe("a settled Payment D1 fails to record", () => {
  test("still answers success, and reaches the payment log once D1 accepts it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fake = installFakeChains().get(84_532)!;
    const { apiKey, agents } = await newProvider();
    const agent = agents[0];
    const requirements = requirementsFor(fake, agent.receivingAddress, "10000");
    const payload = await pay(newBuyer(fake), requirements);

    const body = await settleWith(failingPaymentInserts(), apiKey, payload, requirements);

    expect(body.success).toBe(true);
    expect(await paymentsOf(agent.id)).toEqual([]);

    expect(await runDurableObjectAlarm(exports.UnrecordedPayments.getByName(body.network))).toBe(
      true,
    );

    expect(await paymentsOf(agent.id)).toEqual([
      expect.objectContaining({
        agentId: agent.id,
        chainId: 84_532,
        amount: "10000",
        transactionHash: body.transaction,
      }),
    ]);
  });

  test("is stored once when the write D1 reported as failed had landed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fake = installFakeChains().get(421_614)!;
    const { apiKey, agents } = await newProvider();
    const agent = agents[0];
    const requirements = requirementsFor(fake, agent.receivingAddress, "2500");
    const payload = await pay(newBuyer(fake), requirements);

    const body = await settleWith(paymentInsertsThatLandButFail(), apiKey, payload, requirements);
    const unrecorded = exports.UnrecordedPayments.getByName(body.network);
    expect(await runDurableObjectAlarm(unrecorded)).toBe(true);

    expect(body.success).toBe(true);
    expect(await paymentsOf(agent.id)).toEqual([
      expect.objectContaining({ amount: "2500", transactionHash: body.transaction }),
    ]);
    expect(await runDurableObjectAlarm(unrecorded)).toBe(false);
  });

  test("is retried for 24 hours, then logged once with its chain, transaction and Agent, and dropped", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date());
    const fake = installFakeChains().get(5_042_002)!;
    const { apiKey, agents } = await newProvider();
    const agent = agents[0];
    const requirements = requirementsFor(fake, agent.receivingAddress);
    const payload = await pay(newBuyer(fake), requirements);
    const body = await settleWith(failingPaymentInserts(), apiKey, payload, requirements);
    const unrecorded = exports.UnrecordedPayments.getByName(body.network);
    const d1Down = refusePaymentInsertsEverywhere();
    const gaveUp = () =>
      errors.mock.calls.filter(([message]) => String(message).includes("within 24 hours"));

    vi.advanceTimersByTime(23 * 3_600_000);
    expect(await runDurableObjectAlarm(unrecorded)).toBe(true);
    expect(gaveUp()).toEqual([]);

    vi.advanceTimersByTime(3_600_000);
    expect(await runDurableObjectAlarm(unrecorded)).toBe(true);
    expect(gaveUp()).toEqual([
      [
        expect.stringMatching(new RegExp(`${body.transaction}.*chain 5042002.*Agent ${agent.id}`)),
        expect.any(String),
        expect.anything(),
      ],
    ]);

    d1Down.mockRestore();
    expect(await runDurableObjectAlarm(unrecorded)).toBe(false);
    expect(await paymentsOf(agent.id)).toEqual([]);
  });
});
