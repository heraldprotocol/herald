import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import {
  fakeTurnstile,
  getSession,
  newWallet,
  passingTurnstileToken,
  postSignIn,
  relayerUrl,
  requestNonce,
  sessionCookie,
  signIn,
  signInMessage,
} from "./fixtures.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("signing up", () => {
  test("a new wallet signs up, sees its API key once, and lands signed in", async () => {
    fakeTurnstile();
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
    const turnstile = fakeTurnstile();
    const wallet = newWallet();
    const signup: { provider: { id: string } } = await (await signIn(wallet)).json();

    const response = await signIn(wallet, "");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      provider: { id: signup.provider.id, signer: wallet.address },
    });
    expect(turnstile.checks).toHaveLength(1);
    const keys = await env.DB.prepare("SELECT id FROM api_keys WHERE provider_id = ?")
      .bind(signup.provider.id)
      .all();
    expect(keys.results).toHaveLength(1);
  });
});

describe("the session", () => {
  test("lasts across requests until the Provider signs out", async () => {
    fakeTurnstile();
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
    fakeTurnstile();
    const wallet = newWallet();
    const message = signInMessage(wallet, await requestNonce());
    const signature = await wallet.signMessage({ message });
    const first = await postSignIn({ message, signature, turnstileToken: passingTurnstileToken });
    expect(first.status).toBe(201);

    const replay = await postSignIn({ message, signature, turnstileToken: passingTurnstileToken });

    expect(replay.status).toBe(401);
    expect(await replay.json()).toMatchObject({ error: { code: "nonce_refused" } });
    expect(replay.headers.get("set-cookie")).toBeNull();
  });

  test("a nonce the Relayer never issued is refused", async () => {
    fakeTurnstile();
    const wallet = newWallet();
    const message = signInMessage(wallet, "abcdef0123456789abcdef0123456789");

    const response = await postSignIn({
      message,
      signature: await wallet.signMessage({ message }),
      turnstileToken: passingTurnstileToken,
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "nonce_refused" } });
    expect(await providerCount(wallet.address)).toBe(0);
  });

  test("an expired message is refused", async () => {
    fakeTurnstile();
    const wallet = newWallet();
    const now = Date.now();
    const message = signInMessage(wallet, await requestNonce(), {
      issuedAt: new Date(now - 10 * 60_000),
      expirationTime: new Date(now - 60_000),
    });

    const response = await postSignIn({
      message,
      signature: await wallet.signMessage({ message }),
      turnstileToken: passingTurnstileToken,
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "message_expired" } });
    expect(await providerCount(wallet.address)).toBe(0);
  });

  test("a signature from another address is refused", async () => {
    fakeTurnstile();
    const wallet = newWallet();
    const impostor = newWallet();
    const message = signInMessage(wallet, await requestNonce());

    const response = await postSignIn({
      message,
      signature: await impostor.signMessage({ message }),
      turnstileToken: passingTurnstileToken,
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "wrong_signer" } });
    expect(await providerCount(wallet.address)).toBe(0);
    expect(await providerCount(impostor.address)).toBe(0);
  });

  test("a message for another domain is refused", async () => {
    fakeTurnstile();
    const wallet = newWallet();
    const message = signInMessage(wallet, await requestNonce(), { domain: "phishing.test" });

    const response = await postSignIn({
      message,
      signature: await wallet.signMessage({ message }),
      turnstileToken: passingTurnstileToken,
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "wrong_domain" } });
    expect(await providerCount(wallet.address)).toBe(0);
  });

  test("a failed Turnstile check is refused and creates nothing", async () => {
    const turnstile = fakeTurnstile();
    const wallet = newWallet();

    const response = await signIn(wallet, "turnstile-fail");

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: {
        code: "turnstile_failed",
        message: "The bot check failed (invalid-input-response). Complete it again and retry.",
      },
    });
    expect(turnstile.checks).toEqual([
      { secret: "turnstile-test-secret", response: "turnstile-fail" },
    ]);
    expect(await providerCount(wallet.address)).toBe(0);
  });

  test("a new wallet without a Turnstile token is refused", async () => {
    fakeTurnstile();
    const wallet = newWallet();

    const response = await signIn(wallet, "");

    expect(response.status).toBe(403);
    expect(await providerCount(wallet.address)).toBe(0);
  });
});

describe("storing the API key", () => {
  test("only the key's SHA-256 hash is stored", async () => {
    fakeTurnstile();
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

async function providerCount(signer: string): Promise<number> {
  const row = await env.DB.prepare("SELECT count(*) AS count FROM providers WHERE signer = ?")
    .bind(signer)
    .first<{ count: number }>();
  return row?.count ?? 0;
}
