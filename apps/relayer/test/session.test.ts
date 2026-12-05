import { env, exports } from "cloudflare:workers";
import { describe, expect, onTestFinished, test } from "vite-plus/test";
import {
  getSession,
  newIp,
  newWallet,
  postSignIn,
  relayerUrl,
  requestNonce,
  sessionCookie,
  signIn,
  signInMessage,
} from "./fixtures.ts";

describe("signing up", () => {
  test("a new wallet signs up, sees its API key once, and lands signed in", async () => {
    const wallet = newWallet();

    const response = await signIn(wallet);

    expect(response.status).toBe(201);
    const body: { provider: { id: string; signer: string }; apiKey: string } =
      await response.json();
    expect(body.provider.signer).toBe(wallet.address);
    expect(body.apiKey).toMatch(/^hrld_[A-Za-z0-9_-]{43}$/);
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/);

    const session = await getSession(sessionCookie(response));
    expect(session.status).toBe(200);
    expect(await session.json()).toEqual({ provider: body.provider });
  });
});

describe("signing in again", () => {
  test("a returning wallet gets the same Provider and no second API key", async () => {
    const wallet = newWallet();
    const signup: { provider: { id: string } } = await (await signIn(wallet)).json();

    const response = await signIn(wallet);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      provider: { id: signup.provider.id, signer: wallet.address },
    });
    const keys = await env.DB.prepare("SELECT id FROM api_keys WHERE provider_id = ?")
      .bind(signup.provider.id)
      .all();
    expect(keys.results).toHaveLength(1);
  });
});

describe("the session", () => {
  test("lasts across requests until the Provider signs out", async () => {
    const cookie = sessionCookie(await signIn(newWallet()));
    expect((await getSession(cookie)).status).toBe(200);
    expect((await getSession(cookie)).status).toBe(200);

    const signOut = await exports.default.fetch(`${relayerUrl}/session`, {
      method: "DELETE",
      headers: { cookie },
    });

    expect(signOut.status).toBe(204);
    expect(signOut.headers.get("set-cookie")).toMatch(/herald_session=;.*Max-Age=0/);
    const after = await getSession(cookie);
    expect(after.status).toBe(401);
    expect(await after.json()).toMatchObject({ error: { code: "not_signed_in" } });
  });

  test("is refused without a cookie", async () => {
    const response = await getSession("");

    expect(response.status).toBe(401);
  });
});

describe("refusing a sign-in", () => {
  test("a reused nonce is refused", async () => {
    const wallet = newWallet();
    const message = signInMessage(wallet, await requestNonce());
    const signature = await wallet.signMessage({ message });
    const first = await postSignIn({ message, signature });
    expect(first.status).toBe(201);

    const replay = await postSignIn({ message, signature });

    expect(replay.status).toBe(401);
    expect(await replay.json()).toMatchObject({ error: { code: "nonce_refused" } });
    expect(replay.headers.get("set-cookie")).toBeNull();
  });

  test("a nonce the Relayer never issued is refused", async () => {
    const wallet = newWallet();
    const message = signInMessage(wallet, "abcdef0123456789abcdef0123456789");

    const response = await postSignIn({
      message,
      signature: await wallet.signMessage({ message }),
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "nonce_refused" } });
    expect(await providerCount(wallet.address)).toBe(0);
  });

  test("an expired message is refused", async () => {
    const wallet = newWallet();
    const now = Date.now();
    const message = signInMessage(wallet, await requestNonce(), {
      issuedAt: new Date(now - 10 * 60_000),
      expirationTime: new Date(now - 60_000),
    });

    const response = await postSignIn({
      message,
      signature: await wallet.signMessage({ message }),
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "message_expired" } });
    expect(await providerCount(wallet.address)).toBe(0);
  });

  test("a signature from another address is refused", async () => {
    const wallet = newWallet();
    const impostor = newWallet();
    const message = signInMessage(wallet, await requestNonce());

    const response = await postSignIn({
      message,
      signature: await impostor.signMessage({ message }),
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "wrong_signer" } });
    expect(await providerCount(wallet.address)).toBe(0);
    expect(await providerCount(impostor.address)).toBe(0);
  });

  test("a message for another domain is refused", async () => {
    const wallet = newWallet();
    const message = signInMessage(wallet, await requestNonce(), { domain: "phishing.test" });

    const response = await postSignIn({
      message,
      signature: await wallet.signMessage({ message }),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "wrong_domain" } });
    expect(await providerCount(wallet.address)).toBe(0);
  });
});

describe("the burst rate limit on sign-ups", () => {
  test("refuses an IP's 11th new Provider within a minute, but not a returning Provider", async () => {
    await setLimit("sign_ups_per_ip_per_day", 100);
    const ip = newIp();
    const returning = newWallet();
    expect((await signIn(returning, ip)).status).toBe(201);
    for (let signUp = 1; signUp < 10; signUp++) {
      expect((await signIn(newWallet(), ip)).status).toBe(201);
    }
    const wallet = newWallet();

    const response = await signIn(wallet, ip);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await response.json()).toMatchObject({ error: { code: "sign_up_rate_limited" } });
    expect(await providerCount(wallet.address)).toBe(0);
    expect((await signIn(returning, ip)).status).toBe(200);
    expect((await signIn(newWallet(), newIp())).status).toBe(201);
  });
});

describe("the daily cap on sign-ups per IP", () => {
  test("refuses a 6th new Provider from one IP and creates nothing", async () => {
    const ip = newIp();
    for (let signUp = 0; signUp < 5; signUp++) {
      expect((await signIn(newWallet(), ip)).status).toBe(201);
    }
    const wallet = newWallet();

    const response = await signIn(wallet, ip);

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      error: { code: "sign_up_daily_limit_reached", message: expect.stringContaining("5") },
    });
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await providerCount(wallet.address)).toBe(0);
  });

  test("still signs in a returning Provider from an IP over the cap", async () => {
    await setLimit("sign_ups_per_ip_per_day", 1);
    const ip = newIp();
    const returning = newWallet();
    expect((await signIn(returning, ip)).status).toBe(201);
    expect((await signIn(newWallet(), ip)).status).toBe(429);

    const response = await signIn(returning, ip);

    expect(response.status).toBe(200);
    expect(sessionCookie(response)).toMatch(/^herald_session=/);
  });

  test("follows the setting in D1 without a redeploy", async () => {
    await setLimit("sign_ups_per_ip_per_day", 1);
    const ip = newIp();
    expect((await signIn(newWallet(), ip)).status).toBe(201);
    expect((await signIn(newWallet(), ip)).status).toBe(429);

    await setLimit("sign_ups_per_ip_per_day", 2);

    expect((await signIn(newWallet(), ip)).status).toBe(201);
  });

  test("does not count refused sign-ups, and leaves their nonce usable", async () => {
    await setLimit("sign_ups_per_ip_per_day", 1);
    const ip = newIp();
    const impostor = newWallet();
    const refusedMessage = signInMessage(newWallet(), await requestNonce());
    expect(
      (
        await postSignIn(
          {
            message: refusedMessage,
            signature: await impostor.signMessage({ message: refusedMessage }),
          },
          ip,
        )
      ).status,
    ).toBe(401);
    const first = newWallet();
    expect((await signIn(first, ip)).status).toBe(201);
    const capped = newWallet();
    const cappedMessage = signInMessage(capped, await requestNonce());
    const cappedSignature = await capped.signMessage({ message: cappedMessage });
    expect(
      (await postSignIn({ message: cappedMessage, signature: cappedSignature }, ip)).status,
    ).toBe(429);

    const elsewhere = await postSignIn(
      { message: cappedMessage, signature: cappedSignature },
      newIp(),
    );

    expect(elsewhere.status).toBe(201);
  });
});

describe("storing the API key", () => {
  test("only the key's SHA-256 hash is stored", async () => {
    const response = await signIn(newWallet());
    const { provider, apiKey }: { provider: { id: string }; apiKey: string } =
      await response.json();

    const stored = await env.DB.prepare("SELECT * FROM api_keys WHERE provider_id = ?")
      .bind(provider.id)
      .first();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(apiKey));
    const expectedHash = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    expect(stored).toMatchObject({ provider_id: provider.id, hash: expectedHash });

    const everyRow = await env.DB.batch([
      env.DB.prepare("SELECT * FROM providers"),
      env.DB.prepare("SELECT * FROM api_keys"),
      env.DB.prepare("SELECT * FROM sessions"),
      env.DB.prepare("SELECT * FROM sign_in_nonces"),
    ]);
    expect(JSON.stringify(everyRow.map((result) => result.results))).not.toContain(
      apiKey.slice("hrld_".length),
    );
  });
});

async function setLimit(name: string, value: number) {
  const update = env.DB.prepare("UPDATE limit_settings SET value = ? WHERE name = ?");
  const before = await env.DB.prepare("SELECT value FROM limit_settings WHERE name = ?")
    .bind(name)
    .first<number>("value");
  onTestFinished(async () => {
    await update.bind(before, name).run();
  });
  await update.bind(value, name).run();
}

async function providerCount(signer: string): Promise<number> {
  const row = await env.DB.prepare("SELECT count(*) AS count FROM providers WHERE signer = ?")
    .bind(signer)
    .first<{ count: number }>();
  return row?.count ?? 0;
}
