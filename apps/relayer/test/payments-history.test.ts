import { payments } from "@hrld/db/schema";
import { env, exports } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { describe, expect, test } from "vite-plus/test";
import { createAgent, newLabel, relayerUrl, signedInCookie } from "./fixtures.ts";

type AgentBody = { agent: { id: string } };

type Page = {
  payments: Array<{ agentId: string; amount: string; transactionHash: string; settledAt: string }>;
  nextCursor: string | null;
};

async function newAgent(cookie: string): Promise<string> {
  const body: AgentBody = await (await createAgent(cookie, { label: newLabel() })).json();
  return body.agent.id;
}

type Settled = {
  agentId: string;
  chainId?: number;
  asset?: string;
  amount?: string;
  transactionHash: string;
  settledAt: Date;
};

const baseSepoliaUsdc = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

async function settle(list: Array<Settled>) {
  const db = drizzle(env.DB);
  for (const payment of list) {
    await db.insert(payments).values({
      id: crypto.randomUUID(),
      scheme: "exact",
      chainId: 84_532,
      asset: baseSepoliaUsdc,
      amount: "10000",
      buyer: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
      ...payment,
    });
  }
}

function hash(n: number): string {
  return `0x${n.toString(16).padStart(64, "0")}`;
}

async function listPayments(cookie: string, query: Record<string, string> = {}): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/payments?${new URLSearchParams(query).toString()}`, {
    headers: { cookie },
  });
}

async function allPages(cookie: string, query: Record<string, string> = {}): Promise<Array<Page>> {
  const pages: Array<Page> = [];
  let cursor: string | null = null;
  do {
    const response = await listPayments(cookie, cursor === null ? query : { ...query, cursor });
    expect(response.status).toBe(200);
    const page: Page = await response.json();
    pages.push(page);
    cursor = page.nextCursor;
  } while (cursor !== null && pages.length < 10);
  return pages;
}

const dayMs = 86_400_000;

function utcDay(daysAgo: number) {
  const today = new Date();
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const at = start - daysAgo * dayMs;
  return { start: at, label: new Date(at).toISOString().slice(0, 10) };
}

const november = { from: "2026-11-01", to: "2026-11-30" };

describe("a Provider's Payments across Agents", () => {
  test("pages through a 30-day range, listing every Payment in it once and none outside it", async () => {
    const cookie = await signedInCookie();
    const first = await newAgent(cookie);
    const second = await newAgent(cookie);
    const from = Date.parse("2026-10-01T00:00:00Z");
    const to = Date.parse("2026-10-31T00:00:00Z");
    const inside = Array.from({ length: 56 }, (_, index) => ({
      agentId: index % 2 === 0 ? first : second,
      transactionHash: hash(10_000 + index),
      settledAt: new Date(from + index * 12 * 3_600_000),
    }));
    await settle([
      ...inside,
      { agentId: first, transactionHash: hash(10_100), settledAt: new Date(from - 1) },
      { agentId: second, transactionHash: hash(10_101), settledAt: new Date(to) },
      { agentId: first, transactionHash: hash(10_102), settledAt: new Date(to + 60_000) },
    ]);
    await settle([{ agentId: second, transactionHash: hash(10_103), settledAt: new Date(to - 1) }]);

    const pages = await allPages(cookie, {
      from: "2026-10-01",
      to: "2026-10-31T00:00:00.000Z",
    });

    expect(pages.map((page) => page.payments.length)).toEqual([25, 25, 7]);
    expect(pages.at(-1)?.nextCursor).toBeNull();
    expect(pages.flatMap((page) => page.payments.map((each) => each.transactionHash))).toEqual([
      hash(10_103),
      ...Array.from({ length: 56 }, (_, index) => hash(10_055 - index)),
    ]);
  });

  test("pages 60 Payments of two Agents newest first, 25 a page, with no duplicates", async () => {
    const cookie = await signedInCookie();
    const first = await newAgent(cookie);
    const second = await newAgent(cookie);
    const start = Date.parse("2026-11-01T00:00:00Z");
    await settle(
      Array.from({ length: 60 }, (_, index) => ({
        agentId: index % 2 === 0 ? first : second,
        transactionHash: hash(index + 1),
        settledAt: new Date(start + index * 60_000),
      })),
    );

    const pages = await allPages(cookie, november);

    expect(pages.map((page) => page.payments.length)).toEqual([25, 25, 10]);
    expect(pages.at(-1)?.nextCursor).toBeNull();
    const listed = pages.flatMap((page) => page.payments);
    expect(listed.map((payment) => payment.transactionHash)).toEqual(
      Array.from({ length: 60 }, (_, index) => hash(60 - index)),
    );
    expect(listed[0]).toMatchObject({
      agentId: second,
      settledAt: "2026-11-01T00:59:00.000Z",
      amount: "10000",
      token: { address: baseSepoliaUsdc, symbol: "USDC", decimals: 6 },
      chain: { chainId: 84_532, name: "Base Sepolia" },
    });
  });

  test("pages Payments settled at the same instant without skipping or repeating any", async () => {
    const cookie = await signedInCookie();
    const first = await newAgent(cookie);
    const second = await newAgent(cookie);
    const at = new Date("2026-11-03T00:00:00Z");
    await settle(
      Array.from({ length: 30 }, (_, index) => ({
        agentId: index % 2 === 0 ? first : second,
        transactionHash: hash(8000 + index),
        settledAt: at,
      })),
    );

    const pages = await allPages(cookie, november);

    expect(pages.map((page) => page.payments.length)).toEqual([25, 5]);
    const listed = pages.flatMap((page) => page.payments.map((each) => each.transactionHash));
    expect(listed.toSorted()).toEqual(Array.from({ length: 30 }, (_, index) => hash(8000 + index)));
  });

  test("filtered to one Agent, lists only that Agent's Payments", async () => {
    const cookie = await signedInCookie();
    const first = await newAgent(cookie);
    const second = await newAgent(cookie);
    const start = Date.parse("2026-11-02T00:00:00Z");
    await settle(
      Array.from({ length: 60 }, (_, index) => ({
        agentId: index % 2 === 0 ? first : second,
        transactionHash: hash(1000 + index),
        settledAt: new Date(start + index * 60_000),
      })),
    );

    const pages = await allPages(cookie, { ...november, agent: first });

    expect(pages.map((page) => page.payments.length)).toEqual([25, 5]);
    const listed = pages.flatMap((page) => page.payments);
    expect(listed.every((payment) => payment.agentId === first)).toBe(true);
    expect(listed.map((payment) => payment.transactionHash)).toEqual(
      Array.from({ length: 30 }, (_, index) => hash(1058 - index * 2)),
    );
  });

  test("leaves out another Provider's Payments", async () => {
    const theirs = await newAgent(await signedInCookie());
    await settle([{ agentId: theirs, transactionHash: hash(2000), settledAt: new Date() }]);
    const cookie = await signedInCookie();
    const mine = await newAgent(cookie);
    await settle([{ agentId: mine, transactionHash: hash(2001), settledAt: new Date() }]);

    const pages = await allPages(cookie);

    expect(
      pages.flatMap((page) => page.payments.map((payment) => payment.transactionHash)),
    ).toEqual([hash(2001)]);
  });

  test("filtered to one Environment, lists only Payments on its chains", async () => {
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    const now = Date.now();
    await settle([
      { agentId: agent, transactionHash: hash(4000), settledAt: new Date(now - 3000) },
      {
        agentId: agent,
        chainId: 8453,
        asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        transactionHash: hash(4001),
        settledAt: new Date(now - 2000),
      },
      {
        agentId: agent,
        chainId: 999_999,
        transactionHash: hash(4002),
        settledAt: new Date(now - 1000),
      },
    ]);

    const testnet = await allPages(cookie, { environment: "testnet" });
    const mainnet = await allPages(cookie, { environment: "mainnet" });

    expect(testnet.flatMap((page) => page.payments.map((each) => each.transactionHash))).toEqual([
      hash(4000),
    ]);
    expect(mainnet.flatMap((page) => page.payments.map((each) => each.transactionHash))).toEqual([
      hash(4001),
    ]);
  });

  test("refuses another Provider's Agent", async () => {
    const theirs = await newAgent(await signedInCookie());
    await settle([{ agentId: theirs, transactionHash: hash(3000), settledAt: new Date() }]);

    const response = await listPayments(await signedInCookie(), { agent: theirs });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "agent_not_found" } });
  });

  test("refuses a cursor it didn't hand out", async () => {
    const response = await listPayments(await signedInCookie(), { cursor: "not-a-cursor" });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  test("refuses a range over 30 days, and one that ends before it starts", async () => {
    const cookie = await signedInCookie();

    const long = await listPayments(cookie, { from: "2026-10-01", to: "2026-10-31T00:00:01Z" });
    const backwards = await listPayments(cookie, { from: "2026-10-10", to: "2026-10-09" });
    const thirty = await listPayments(cookie, { from: "2026-10-01", to: "2026-10-31T00:00:00Z" });

    expect(long.status).toBe(400);
    expect(await long.json()).toMatchObject({ error: { code: "invalid_request" } });
    expect(backwards.status).toBe(400);
    expect(await backwards.json()).toMatchObject({ error: { code: "invalid_request" } });
    expect(thirty.status).toBe(200);
  });

  test("refuses a cursor reused with another range", async () => {
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    const start = Date.parse("2026-11-04T00:00:00Z");
    await settle(
      Array.from({ length: 30 }, (_, index) => ({
        agentId: agent,
        transactionHash: hash(11_000 + index),
        settledAt: new Date(start + index * 60_000),
      })),
    );
    const first: Page = await (await listPayments(cookie, november)).json();
    const cursor = first.nextCursor ?? "";

    const same = await listPayments(cookie, { ...november, cursor });
    const other = await listPayments(cookie, { from: "2026-11-02", to: "2026-11-30", cursor });

    expect(cursor).not.toBe("");
    expect(same.status).toBe(200);
    expect(other.status).toBe(400);
    expect(await other.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  test("with a cursor and no range, continues in the cursor's range", async () => {
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    const start = Date.parse("2026-11-05T00:00:00Z");
    await settle(
      Array.from({ length: 30 }, (_, index) => ({
        agentId: agent,
        transactionHash: hash(16_000 + index),
        settledAt: new Date(start + index * 60_000),
      })),
    );
    const first: Page = await (await listPayments(cookie, november)).json();

    const next = await listPayments(cookie, { cursor: first.nextCursor ?? "" });

    expect(next.status).toBe(200);
    const page: Page = await next.json();
    expect(page.payments.map((each) => each.transactionHash)).toEqual(
      Array.from({ length: 5 }, (_, index) => hash(16_004 - index)),
    );
    expect(page.nextCursor).toBeNull();
  });

  test("refuses a cursor whose position lies outside its own range", async () => {
    const forged = btoa(
      [Date.parse("2026-11-01"), Date.parse("2026-11-30"), Date.parse("2026-12-05"), "x"].join("."),
    ).replace(/=+$/, "");

    const response = await listPayments(await signedInCookie(), { ...november, cursor: forged });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  test("takes timestamps with an offset and refuses ones without", async () => {
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    await settle([
      {
        agentId: agent,
        transactionHash: hash(14_000),
        settledAt: new Date("2026-08-10T11:59:59.999Z"),
      },
      {
        agentId: agent,
        transactionHash: hash(14_001),
        settledAt: new Date("2026-08-10T12:00:00Z"),
      },
    ]);

    const offset = await allPages(cookie, {
      from: "2026-08-10T14:00:00+02:00",
      to: "2026-08-11T00:00:00Z",
    });
    const local = await listPayments(cookie, { from: "2026-08-10T12:00:00", to: "2026-08-11" });

    expect(offset.flatMap((page) => page.payments.map((each) => each.transactionHash))).toEqual([
      hash(14_001),
    ]);
    expect(local.status).toBe(400);
  });

  test("with no range, lists the last 30 UTC days up to today", async () => {
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    await settle([
      { agentId: agent, transactionHash: hash(12_000), settledAt: new Date(utcDay(29).start) },
      { agentId: agent, transactionHash: hash(12_001), settledAt: new Date(utcDay(29).start - 1) },
      { agentId: agent, transactionHash: hash(12_002), settledAt: new Date(Date.now() - 1000) },
    ]);

    const pages = await allPages(cookie);

    expect(pages.flatMap((page) => page.payments.map((each) => each.transactionHash))).toEqual([
      hash(12_002),
      hash(12_000),
    ]);
  });

  test("needs a session", async () => {
    const response = await listPayments("");

    expect(response.status).toBe(401);
  });
});

type Totals = {
  days: Array<{
    day: string;
    totals: Array<{
      token: { address: string; symbol?: string; decimals?: number };
      amount: string;
      count: number;
    }>;
  }>;
};

async function paymentTotals(cookie: string, query: Record<string, string>): Promise<Response> {
  return exports.default.fetch(
    `${relayerUrl}/payments/totals?${new URLSearchParams(query).toString()}`,
    { headers: { cookie } },
  );
}

function lastWeek() {
  return { from: utcDay(6).label, to: utcDay(-1).label };
}

const arbitrumSepoliaToken = "0x1111111111111111111111111111111111111111";

describe("a Provider's Payments received per day", () => {
  test("with no range, sums the last 30 UTC days per day and token, with every day present", async () => {
    const cookie = await signedInCookie();
    const first = await newAgent(cookie);
    const second = await newAgent(cookie);
    const theirs = await newAgent(await signedInCookie());
    await settle([
      {
        agentId: first,
        amount: "10000",
        transactionHash: hash(5000),
        settledAt: new Date(utcDay(2).start + 60_000),
      },
      {
        agentId: second,
        amount: "2500",
        transactionHash: hash(5001),
        settledAt: new Date(utcDay(2).start + dayMs - 1),
      },
      {
        agentId: first,
        chainId: 5_042_002,
        asset: "0x3600000000000000000000000000000000000000",
        amount: "2500000",
        transactionHash: hash(5002),
        settledAt: new Date(utcDay(2).start + 3_600_000),
      },
      {
        agentId: second,
        chainId: 421_614,
        asset: arbitrumSepoliaToken,
        amount: "1500000000000000000000",
        transactionHash: hash(5003),
        settledAt: new Date(utcDay(0).start),
      },
      {
        agentId: first,
        chainId: 421_614,
        asset: arbitrumSepoliaToken,
        amount: "2500000000000000000001",
        transactionHash: hash(5004),
        settledAt: new Date(utcDay(0).start + 1000),
      },
      {
        agentId: first,
        amount: "7",
        transactionHash: hash(5005),
        settledAt: new Date(utcDay(29).start),
      },
      {
        agentId: first,
        amount: "900",
        transactionHash: hash(5006),
        settledAt: new Date(utcDay(29).start - 1),
      },
      {
        agentId: theirs,
        amount: "800",
        transactionHash: hash(5007),
        settledAt: new Date(utcDay(2).start),
      },
    ]);

    const response = await paymentTotals(cookie, {});

    expect(response.status).toBe(200);
    const body: Totals = await response.json();
    expect(body.days).toHaveLength(30);
    expect(body.days[0]).toEqual({
      day: utcDay(29).label,
      totals: [
        {
          token: { address: baseSepoliaUsdc, symbol: "USDC", decimals: 6 },
          amount: "7",
          count: 1,
        },
      ],
    });
    expect(body.days[27]).toEqual({
      day: utcDay(2).label,
      totals: [
        {
          token: { address: baseSepoliaUsdc, symbol: "USDC", decimals: 6 },
          amount: "12500",
          count: 2,
        },
        {
          token: {
            address: "0x3600000000000000000000000000000000000000",
            symbol: "USDC",
            decimals: 6,
          },
          amount: "2500000",
          count: 1,
        },
      ],
    });
    expect(body.days[29]).toEqual({
      day: utcDay(0).label,
      totals: [
        {
          token: { address: arbitrumSepoliaToken },
          amount: "4000000000000000000001",
          count: 2,
        },
      ],
    });
    expect(body.days.filter((day) => day.totals.length === 0)).toHaveLength(27);
    expect(body.days[1]).toEqual({ day: utcDay(28).label, totals: [] });
  });

  test("filtered to one Agent, sums only that Agent's Payments", async () => {
    const cookie = await signedInCookie();
    const first = await newAgent(cookie);
    const second = await newAgent(cookie);
    await settle([
      { agentId: first, amount: "100", transactionHash: hash(6000), settledAt: new Date() },
      { agentId: second, amount: "200", transactionHash: hash(6001), settledAt: new Date() },
    ]);

    const response = await paymentTotals(cookie, { ...lastWeek(), agent: second });

    const body: Totals = await response.json();
    expect(body.days).toHaveLength(7);
    expect(body.days.at(-1)?.totals).toEqual([
      {
        token: { address: baseSepoliaUsdc, symbol: "USDC", decimals: 6 },
        amount: "200",
        count: 1,
      },
    ]);
  });

  test("filtered to one Environment, sums only Payments on its chains", async () => {
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    await settle([
      { agentId: agent, amount: "100", transactionHash: hash(7000), settledAt: new Date() },
      {
        agentId: agent,
        chainId: 8453,
        asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        amount: "300",
        transactionHash: hash(7001),
        settledAt: new Date(),
      },
    ]);

    const response = await paymentTotals(cookie, { ...lastWeek(), environment: "mainnet" });

    const body: Totals = await response.json();
    expect(body.days.at(-1)?.totals).toEqual([
      {
        token: {
          address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
          symbol: "USDC",
          decimals: 6,
        },
        amount: "300",
        count: 1,
      },
    ]);
  });

  test("refuses another Provider's Agent", async () => {
    const theirs = await newAgent(await signedInCookie());

    const response = await paymentTotals(await signedInCookie(), { agent: theirs });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "agent_not_found" } });
  });

  test("refuses a range over 30 days", async () => {
    const response = await paymentTotals(await signedInCookie(), {
      from: "2026-10-01",
      to: "2026-11-01",
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  test("sums per day in the time zone it is given", async () => {
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    await settle([
      {
        agentId: agent,
        amount: "1",
        transactionHash: hash(17_000),
        settledAt: new Date("2026-08-09T16:59:59Z"),
      },
      {
        agentId: agent,
        amount: "20",
        transactionHash: hash(17_001),
        settledAt: new Date("2026-08-09T17:00:00Z"),
      },
      {
        agentId: agent,
        amount: "300",
        transactionHash: hash(17_002),
        settledAt: new Date("2026-08-10T16:59:59Z"),
      },
      {
        agentId: agent,
        amount: "4000",
        transactionHash: hash(17_003),
        settledAt: new Date("2026-08-10T17:00:00Z"),
      },
    ]);

    const body: Totals = await (
      await paymentTotals(cookie, {
        from: "2026-08-10T00:00:00+07:00",
        to: "2026-08-12T00:00:00+07:00",
        timeZone: "Asia/Jakarta",
      })
    ).json();

    expect(body.days).toEqual([
      { day: "2026-08-10", totals: [expect.objectContaining({ amount: "320", count: 2 })] },
      { day: "2026-08-11", totals: [expect.objectContaining({ amount: "4000", count: 1 })] },
    ]);
  });

  test("takes 30 days across a daylight saving change, with the 25-hour day as one day", async () => {
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    await settle([
      {
        agentId: agent,
        amount: "5",
        transactionHash: hash(18_000),
        settledAt: new Date("2026-11-01T04:30:00Z"),
      },
      {
        agentId: agent,
        amount: "7",
        transactionHash: hash(18_001),
        settledAt: new Date("2026-11-02T04:30:00Z"),
      },
    ]);
    const range = { from: "2026-10-15T00:00:00-04:00", timeZone: "America/New_York" };

    const thirty = await paymentTotals(cookie, { ...range, to: "2026-11-14T00:00:00-05:00" });
    const longer = await paymentTotals(cookie, { ...range, to: "2026-11-14T00:00:01-05:00" });

    expect(thirty.status).toBe(200);
    const body: Totals = await thirty.json();
    expect(body.days).toHaveLength(30);
    expect(body.days.find((day) => day.day === "2026-11-01")?.totals).toEqual([
      expect.objectContaining({ amount: "12", count: 2 }),
    ]);
    expect(longer.status).toBe(400);
  });

  test("with no range, sums the last 30 days up to today in the given time zone", async () => {
    const timeZone = "Pacific/Kiritimati";

    const body: Totals = await (await paymentTotals(await signedInCookie(), { timeZone })).json();

    expect(body.days).toHaveLength(30);
    expect(body.days.at(-1)?.day).toBe(
      new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date()),
    );
  });

  test("refuses a time zone it doesn't know", async () => {
    const response = await paymentTotals(await signedInCookie(), { timeZone: "Mars/Olympus" });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  test("refuses a range that ends before it starts", async () => {
    const response = await paymentTotals(await signedInCookie(), {
      from: "2026-10-10",
      to: "2026-10-09",
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  test("sums a range that starts and ends mid-day into UTC days, leaving out what falls outside", async () => {
    const cookie = await signedInCookie();
    const agent = await newAgent(cookie);
    await settle([
      {
        agentId: agent,
        amount: "1",
        transactionHash: hash(15_000),
        settledAt: new Date("2026-08-10T11:59:59.999Z"),
      },
      {
        agentId: agent,
        amount: "20",
        transactionHash: hash(15_001),
        settledAt: new Date("2026-08-10T12:00:00Z"),
      },
      {
        agentId: agent,
        amount: "300",
        transactionHash: hash(15_002),
        settledAt: new Date("2026-08-20T11:59:59.999Z"),
      },
      {
        agentId: agent,
        amount: "4000",
        transactionHash: hash(15_003),
        settledAt: new Date("2026-08-20T12:00:00Z"),
      },
    ]);

    const body: Totals = await (
      await paymentTotals(cookie, { from: "2026-08-10T12:00:00Z", to: "2026-08-20T12:00:00Z" })
    ).json();

    expect(body.days).toHaveLength(11);
    expect(body.days[0]).toMatchObject({ day: "2026-08-10", totals: [{ amount: "20", count: 1 }] });
    expect(body.days[10]).toMatchObject({
      day: "2026-08-20",
      totals: [{ amount: "300", count: 1 }],
    });
    expect(body.days.slice(1, 10).every((day) => day.totals.length === 0)).toBe(true);
  });

  test("sums a range to the same amounts and counts as the Payments it lists", async () => {
    const cookie = await signedInCookie();
    const first = await newAgent(cookie);
    const second = await newAgent(cookie);
    const from = Date.parse("2026-09-10T00:00:00Z");
    const range = { from: "2026-09-10", to: "2026-10-01" };
    await settle([
      ...Array.from({ length: 40 }, (_, index) => ({
        agentId: index % 2 === 0 ? first : second,
        amount: (1000 + index * 37).toString(),
        transactionHash: hash(13_000 + index),
        settledAt: new Date(from + index * 11 * 3_600_000),
      })),
      {
        agentId: first,
        amount: "999",
        transactionHash: hash(13_100),
        settledAt: new Date(from - 1),
      },
      {
        agentId: second,
        amount: "999",
        transactionHash: hash(13_101),
        settledAt: new Date(Date.parse("2026-10-01T00:00:00Z")),
      },
    ]);

    const listed = (await allPages(cookie, range)).flatMap((page) => page.payments);
    const body: Totals = await (await paymentTotals(cookie, range)).json();

    const summed = body.days.flatMap((day) => day.totals);
    expect(body.days).toHaveLength(21);
    expect(body.days[0]?.day).toBe("2026-09-10");
    expect(body.days.at(-1)?.day).toBe("2026-09-30");
    expect(summed.reduce((sum, total) => sum + total.count, 0)).toBe(40);
    expect(listed).toHaveLength(40);
    expect(summed.reduce((sum, total) => sum + BigInt(total.amount), 0n)).toBe(
      listed.reduce((sum, payment) => sum + BigInt(payment.amount), 0n),
    );
    expect(summed.reduce((sum, total) => sum + BigInt(total.amount), 0n)).toBe(68_860n);
  });
});
