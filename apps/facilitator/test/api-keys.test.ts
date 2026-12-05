import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { installFakeChains } from "./fake-chain.ts";
import {
  addApiKey,
  bearer,
  getSupported,
  lastUsedAtOf,
  newBuyer,
  newProvider,
  pay,
  postPayment,
  requirementsFor,
} from "./fixtures.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

type ErrorBody = { error: { code: string; message: string } };

type SettleBody = { success: boolean };

describe("a Provider with several API keys", () => {
  test("settles Payments with each of them", async () => {
    const fake = installFakeChains().get(84_532)!;
    const provider = await newProvider();
    const second = await addApiKey(provider.id);
    const payTo = provider.agents[0].receivingAddress;

    for (const apiKey of [provider.apiKey, second.apiKey]) {
      const requirements = requirementsFor(fake, payTo, "10000");
      const payload = await pay(newBuyer(fake), requirements);

      const response = await postPayment("/settle", apiKey, payload, requirements);

      expect(response.status).toBe(200);
      const body: SettleBody = await response.json();
      expect(body.success).toBe(true);
    }
    expect(fake.balanceOf(payTo)).toBe(20_000n);
  });
});

describe("a revoked API key", () => {
  test("is refused with 401 like an unknown key, while the other keys keep working", async () => {
    const fake = installFakeChains().get(84_532)!;
    const provider = await newProvider();
    const revoked = await addApiKey(provider.id, { revokedAt: new Date() });
    const payTo = provider.agents[0].receivingAddress;
    const requirements = requirementsFor(fake, payTo, "10000");
    const payload = await pay(newBuyer(fake), requirements);

    const supported = await getSupported(bearer(revoked.apiKey));
    const settled = await postPayment("/settle", revoked.apiKey, payload, requirements);

    for (const response of [supported, settled]) {
      expect(response.status).toBe(401);
      const body: ErrorBody = await response.json();
      expect(body.error.code).toBe("invalid_api_key");
    }
    expect(fake.balanceOf(payTo)).toBe(0n);
    expect(fake.minedTransactions()).toEqual([]);
    const other = await postPayment("/settle", provider.apiKey, payload, requirements);
    expect(other.status).toBe(200);
    expect(fake.balanceOf(payTo)).toBe(10_000n);
  });
});

describe("the last use of an API key", () => {
  test("is recorded on first use", async () => {
    installFakeChains();
    const provider = await newProvider();
    const key = await addApiKey(provider.id);
    const before = Date.now();

    expect((await getSupported(bearer(key.apiKey))).status).toBe(200);

    const lastUsedAt = await lastUsedAtOf(key.id);
    expect(lastUsedAt?.getTime()).toBeGreaterThanOrEqual(before);
  });

  test("is not rewritten within a minute", async () => {
    installFakeChains();
    const provider = await newProvider();
    const recently = new Date(Date.now() - 30_000);
    const key = await addApiKey(provider.id, { lastUsedAt: recently });

    expect((await getSupported(bearer(key.apiKey))).status).toBe(200);

    expect(await lastUsedAtOf(key.id)).toEqual(recently);
  });

  test("is rewritten once a minute has passed", async () => {
    installFakeChains();
    const provider = await newProvider();
    const earlier = new Date(Date.now() - 61_000);
    const key = await addApiKey(provider.id, { lastUsedAt: earlier });
    const before = Date.now();

    expect((await getSupported(bearer(key.apiKey))).status).toBe(200);

    const lastUsedAt = await lastUsedAtOf(key.id);
    expect(lastUsedAt?.getTime()).toBeGreaterThanOrEqual(before);
  });
});
