import { describe, expect, test } from "vite-plus/test";
import {
  createApiKey,
  listApiKeys,
  newWallet,
  revokeApiKey,
  sessionCookie,
  signIn,
  signedInCookie,
} from "./fixtures.ts";

type ApiKey = {
  id: string;
  name: string;
  prefix: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

describe("listing API keys", () => {
  test("a new Provider has one active key named Default, listed by its prefix", async () => {
    const signUp = await signIn(newWallet());
    const { apiKey }: { apiKey: string } = await signUp.json();

    const response = await listApiKeys(sessionCookie(signUp));

    expect(response.status).toBe(200);
    const body: { apiKeys: Array<ApiKey> } = await response.json();
    expect(body.apiKeys).toEqual([
      {
        id: expect.any(String),
        name: "Default",
        prefix: apiKey.slice(0, 9),
        createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        lastUsedAt: null,
        revokedAt: null,
      },
    ]);
  });

  test("is refused without a session", async () => {
    const response = await listApiKeys("");

    expect(response.status).toBe(401);
  });
});

type ErrorBody = { error: { code: string; message: string } };

type Created = { apiKey: ApiKey; secret: string };

async function keysOf(cookie: string): Promise<Array<ApiKey>> {
  const body: { apiKeys: Array<ApiKey> } = await (await listApiKeys(cookie)).json();
  return body.apiKeys;
}

async function created(cookie: string, name: string): Promise<Created> {
  const response = await createApiKey(cookie, { name });
  expect(response.status).toBe(201);
  return response.json();
}

describe("creating an API key", () => {
  test("returns the secret once and lists the key first, without its secret", async () => {
    const cookie = await signedInCookie();

    const response = await createApiKey(cookie, { name: "Staging server" });

    expect(response.status).toBe(201);
    const body: Created = await response.json();
    expect(body.secret).toMatch(/^hrld_[A-Za-z0-9_-]{43}$/);
    expect(body.apiKey).toEqual({
      id: expect.any(String),
      name: "Staging server",
      prefix: body.secret.slice(0, 9),
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      lastUsedAt: null,
      revokedAt: null,
    });
    const listed = await listApiKeys(cookie);
    const text = await listed.text();
    expect(text).not.toContain(body.secret);
    const keys: { apiKeys: Array<ApiKey> } = JSON.parse(text);
    expect(keys.apiKeys.map((key) => key.name)).toEqual(["Staging server", "Default"]);
    expect(keys.apiKeys[0]).toEqual(body.apiKey);
  });

  test("trims the name", async () => {
    const cookie = await signedInCookie();

    const { apiKey } = await created(cookie, "  Production  ");

    expect(apiKey.name).toBe("Production");
  });

  test.each([
    ["an empty name", ""],
    ["a blank name", "   "],
    ["a name over 48 characters", "x".repeat(49)],
    ["a name that is not a string", 7],
  ])("refuses %s", async (_case, name) => {
    const cookie = await signedInCookie();

    const response = await createApiKey(cookie, { name });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
    expect(await keysOf(cookie)).toHaveLength(1);
  });

  test("accepts a name of exactly 48 characters", async () => {
    const cookie = await signedInCookie();

    const { apiKey } = await created(cookie, "x".repeat(48));

    expect(apiKey.name).toBe("x".repeat(48));
  });

  test("is refused without a session", async () => {
    const response = await createApiKey("", { name: "Staging" });

    expect(response.status).toBe(401);
  });
});

describe("the cap on active API keys", () => {
  test("refuses the 11th active key, and revoking one allows another", async () => {
    const cookie = await signedInCookie();
    for (let index = 2; index <= 10; index++) {
      await created(cookie, `Key ${index}`);
    }

    const eleventh = await createApiKey(cookie, { name: "Key 11" });

    expect(eleventh.status).toBe(409);
    const refused: ErrorBody = await eleventh.json();
    expect(refused.error.code).toBe("api_key_cap_reached");
    expect(refused.error.message).toMatch(/10 active API keys/);
    const keys = await keysOf(cookie);
    expect(keys).toHaveLength(10);

    const [newest] = keys;
    expect((await revokeApiKey(cookie, newest.id)).status).toBe(200);
    const again = await created(cookie, "Key 11");

    expect(again.apiKey.name).toBe("Key 11");
    expect(await keysOf(cookie)).toHaveLength(11);
  });
});

describe("revoking an API key", () => {
  test("marks it revoked and keeps it listed", async () => {
    const cookie = await signedInCookie();
    const { apiKey } = await created(cookie, "Staging server");

    const response = await revokeApiKey(cookie, apiKey.id);

    expect(response.status).toBe(200);
    const body: { apiKey: ApiKey } = await response.json();
    expect(body.apiKey).toEqual({ ...apiKey, revokedAt: expect.stringMatching(/^\d{4}-/) });
    const keys = await keysOf(cookie);
    expect(keys).toEqual([
      body.apiKey,
      expect.objectContaining({ name: "Default", revokedAt: null }),
    ]);
  });

  test("refuses a key that is already revoked", async () => {
    const cookie = await signedInCookie();
    const { apiKey } = await created(cookie, "Staging server");
    const first: { apiKey: ApiKey } = await (await revokeApiKey(cookie, apiKey.id)).json();

    const response = await revokeApiKey(cookie, apiKey.id);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "api_key_already_revoked" } });
    expect((await keysOf(cookie))[0]).toEqual(first.apiKey);
  });

  test("refuses another Provider's key and leaves it active", async () => {
    const owner = await signedInCookie();
    const other = await signedInCookie();
    const { apiKey } = await created(owner, "Production");

    const response = await revokeApiKey(other, apiKey.id);

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "api_key_not_found" } });
    expect((await keysOf(owner))[0]).toEqual(apiKey);
  });

  test("refuses an unknown key", async () => {
    const cookie = await signedInCookie();

    const response = await revokeApiKey(cookie, crypto.randomUUID());

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "api_key_not_found" } });
  });

  test("is refused without a session", async () => {
    const response = await revokeApiKey("", crypto.randomUUID());

    expect(response.status).toBe(401);
  });
});

describe("one Provider's keys", () => {
  test("are not listed to another Provider", async () => {
    const owner = await signedInCookie();
    const other = await signedInCookie();
    await created(owner, "Production");

    expect((await keysOf(other)).map((key) => key.name)).toEqual(["Default"]);
  });
});
