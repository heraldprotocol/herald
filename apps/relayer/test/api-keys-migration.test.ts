import { hashApiKey } from "@hrld/core/api-keys";
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, test } from "vite-plus/test";
import worker from "../src/index.ts";
import { newWallet, relayerUrl, sessionCookie, signInMessage } from "./fixtures.ts";

const db = env.PRE_MULTIPLE_KEYS_DB;

const withOldDatabase = { ...env, DB: db };

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  return worker.fetch(new Request(`${relayerUrl}${path}`, init), withOldDatabase);
}

describe("migrating to several API keys per Provider", () => {
  test("an existing Provider keeps its key, listed as Default with no prefix", async () => {
    const before = env.TEST_MIGRATIONS.filter((migration) => migration.name < "0008");
    await applyD1Migrations(db, before);
    const wallet = newWallet();
    const createdAt = Date.UTC(2026, 0, 2);
    await db.batch([
      db
        .prepare("INSERT INTO providers (id, signer, created_at) VALUES (?, ?, ?)")
        .bind("provider-before", wallet.address, createdAt),
      db
        .prepare("INSERT INTO api_keys (id, provider_id, hash, created_at) VALUES (?, ?, ?, ?)")
        .bind("key-before", "provider-before", hashApiKey("hrld_before"), createdAt),
    ]);

    await applyD1Migrations(db, env.TEST_MIGRATIONS);

    const { nonce }: { nonce: string } = await (
      await call("/session/nonce", { method: "POST" })
    ).json();
    const message = signInMessage(wallet, nonce);
    const signedIn = await call("/session", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "10.0.0.1" },
      body: JSON.stringify({ message, signature: await wallet.signMessage({ message }) }),
    });
    expect(signedIn.status).toBe(200);
    const listed = await call("/api-keys", { headers: { cookie: sessionCookie(signedIn) } });
    expect(await listed.json()).toEqual({
      apiKeys: [
        {
          id: "key-before",
          name: "Default",
          prefix: null,
          createdAt: "2026-01-02T00:00:00.000Z",
          lastUsedAt: null,
          revokedAt: null,
        },
      ],
    });
  });
});
