import { env, exports } from "cloudflare:workers";
import { getAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { addrRequest, answer, coinTypes, lookup } from "./ens.ts";
import {
  checkName,
  createAgent,
  fakeTurnstile,
  listAgents,
  newIp,
  newLabel,
  relayerUrl,
  signedInCookie,
} from "./fixtures.ts";

const knownSigner = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
);

const factoryPredictions = [
  "0xB15B2Af05831F7A0C710Ad0c8F94dACb6eB4Eb09",
  "0x3c7Ff553c4887f800e4A1579823B2D90ba47bD4B",
  "0x150d33Fed65B29D381D21d1ed68cc4b27F565471",
];

afterEach(async () => {
  vi.restoreAllMocks();
  await setLimit("agents_per_provider", 3);
  await setLimit("agent_creations_per_ip_per_day", 10);
});

type AgentBody = {
  agent: { id: string; label: string; name: string; receivingAddress: string };
};

describe("creating an Agent", () => {
  test("shows its Agent name and the Receiving Address the factory predicts for each Agent number", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie(knownSigner);

    for (const receivingAddress of factoryPredictions) {
      const label = newLabel();

      const response = await createAgent(cookie, { label });

      expect(response.status).toBe(201);
      const body: AgentBody = await response.json();
      expect(body.agent).toMatchObject({ label, name: `${label}.xhrld.eth`, receivingAddress });
    }
  });

  test("its Agent name resolves to its Receiving Address on every chain in each Environment", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    const { agent }: AgentBody = await (await createAgent(cookie, { label: newLabel() })).json();

    const everyChain: Array<[string, bigint]> = [
      ["mainnet", coinTypes.base],
      ["mainnet", coinTypes.arbitrum],
      ["mainnet", coinTypes.arc],
      ["mainnet", coinTypes.robinhood],
      ["mainnet", coinTypes.monad],
      ["testnet", coinTypes.baseSepolia],
      ["testnet", coinTypes.arbitrumSepolia],
      ["testnet", coinTypes.arcTestnet],
    ];
    for (const [environment, coinType] of everyChain) {
      const response = await lookup(environment, addrRequest(agent.name, coinType));

      expect(response.status).toBe(200);
      expect(getAddress((await answer(response)).address)).toBe(agent.receivingAddress);
    }
  });

  test("lists the Provider's Agents, oldest first, and no one else's", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    const first: AgentBody = await (await createAgent(cookie, { label: newLabel() })).json();
    const second: AgentBody = await (await createAgent(cookie, { label: newLabel() })).json();
    await createAgent(await signedInCookie(), { label: newLabel() });

    const response = await listAgents(cookie);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ agents: [first.agent, second.agent] });
  });

  test("needs a session", async () => {
    const created = await createAgent("", { label: newLabel() });
    const listed = await listAgents("");

    expect(created.status).toBe(401);
    expect(listed.status).toBe(401);
    expect(await created.json()).toMatchObject({ error: { code: "not_signed_in" } });
  });
});

describe("refusing an Agent name", () => {
  test.each([
    ["ab", "invalid_name", /3 to 32 characters/],
    ["Weather", "invalid_name", /normal form/],
    ["under_score", "invalid_name", /valid ENS name/],
    ["-weather", "invalid_name", /hyphen/],
    ["0xdeadbeef", "invalid_name", /0x address/],
    ["admin", "reserved_name", /reserved/],
    ["uniswap", "reserved_name", /reserved/],
  ])("refuses %s with %s", async (label, code, message) => {
    fakeTurnstile();
    const cookie = await signedInCookie();

    const response = await createAgent(cookie, { label });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code, message: expect.stringMatching(message) },
    });
    expect(await (await listAgents(cookie)).json()).toEqual({ agents: [] });
  });

  test("refuses a name another Provider already took", async () => {
    fakeTurnstile();
    const label = newLabel();
    await createAgent(await signedInCookie(), { label });
    const cookie = await signedInCookie();

    const response = await createAgent(cookie, { label });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { code: "name_taken", message: expect.stringContaining(label) },
    });
    expect(await (await listAgents(cookie)).json()).toEqual({ agents: [] });
  });

  test("refuses a name the same Provider already took, so a name is never reused", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    const label = newLabel();
    const first: AgentBody = await (await createAgent(cookie, { label })).json();

    const response = await createAgent(cookie, { label });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "name_taken" } });
    expect(await (await listAgents(cookie)).json()).toEqual({ agents: [first.agent] });
  });
});

describe("an Agent name never changes", () => {
  test.each(["PATCH", "PUT", "DELETE"])("%s on an Agent changes nothing", async (method) => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    const { agent }: AgentBody = await (await createAgent(cookie, { label: newLabel() })).json();

    const response = await exports.default.fetch(`${relayerUrl}/agents/${agent.id}`, {
      method,
      headers: { "content-type": "application/json", cookie },
      body: method === "DELETE" ? null : JSON.stringify({ label: newLabel() }),
    });

    expect(response.status).toBe(404);
    expect(await (await listAgents(cookie)).json()).toEqual({ agents: [agent] });
    const resolved = await lookup("testnet", addrRequest(agent.name, coinTypes.baseSepolia));
    expect(getAddress((await answer(resolved)).address)).toBe(agent.receivingAddress);
  });
});

describe("checking a name before creating the Agent", () => {
  test("a valid, free name is available", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    const label = newLabel();

    const response = await checkName(cookie, label);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ label, name: `${label}.xhrld.eth`, available: true });
  });

  test.each([
    ["ab", "invalid_name"],
    ["admin", "reserved_name"],
  ])("%s is unavailable with %s", async (label, code) => {
    fakeTurnstile();
    const cookie = await signedInCookie();

    const response = await checkName(cookie, label);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      label,
      available: false,
      error: { code, message: expect.stringContaining(label) },
    });
  });

  test("a taken name is unavailable", async () => {
    fakeTurnstile();
    const label = newLabel();
    await createAgent(await signedInCookie(), { label });

    const response = await checkName(await signedInCookie(), label);

    expect(await response.json()).toMatchObject({
      available: false,
      error: { code: "name_taken" },
    });
  });

  test("needs a session", async () => {
    const response = await checkName("", newLabel());

    expect(response.status).toBe(401);
  });
});

describe("the Turnstile check", () => {
  test("a failed check is refused and stores nothing", async () => {
    const turnstile = fakeTurnstile();
    const cookie = await signedInCookie();
    const ip = newIp();

    const response = await createAgent(
      cookie,
      { label: newLabel(), turnstileToken: "turnstile-fail" },
      ip,
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: {
        code: "turnstile_failed",
        message: "The bot check failed (invalid-input-response). Complete it again and retry.",
      },
    });
    expect(turnstile.checks.at(-1)).toEqual({
      secret: "turnstile-test-secret",
      response: "turnstile-fail",
    });
    expect(await (await listAgents(cookie)).json()).toEqual({ agents: [] });
  });

  test("a missing token is refused", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();

    const response = await createAgent(cookie, { label: newLabel(), turnstileToken: "" });

    expect(response.status).toBe(403);
    expect(await (await listAgents(cookie)).json()).toEqual({ agents: [] });
  });
});

describe("the Agents-per-Provider cap", () => {
  test("refuses a 4th Agent and stores nothing", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    for (let created = 0; created < 3; created++) {
      expect((await createAgent(cookie, { label: newLabel() })).status).toBe(201);
    }

    const response = await createAgent(cookie, { label: newLabel() });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: { code: "agent_limit_reached", message: expect.stringContaining("3 Agents") },
    });
    const { agents }: { agents: Array<unknown> } = await (await listAgents(cookie)).json();
    expect(agents).toHaveLength(3);
  });

  test("follows the setting in D1 without a redeploy", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    await setLimit("agents_per_provider", 1);
    expect((await createAgent(cookie, { label: newLabel() })).status).toBe(201);
    expect((await createAgent(cookie, { label: newLabel() })).status).toBe(403);

    await setLimit("agents_per_provider", 2);

    expect((await createAgent(cookie, { label: newLabel() })).status).toBe(201);
  });
});

describe("burst rate limits", () => {
  test("refuses a Signer's 6th attempt within a minute, from any IP", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();
    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await createAgent(cookie, { label: "ab" }, newIp())).status).toBe(400);
    }

    const response = await createAgent(cookie, { label: newLabel() }, newIp());

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await response.json()).toMatchObject({ error: { code: "rate_limited" } });
    expect(await (await listAgents(cookie)).json()).toEqual({ agents: [] });
  });

  test("refuses an IP's 11th attempt within a minute, from any Signer", async () => {
    fakeTurnstile();
    const ip = newIp();
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await createAgent(await signedInCookie(), { label: "ab" }, ip)).status).toBe(400);
    }
    const cookie = await signedInCookie();

    const response = await createAgent(cookie, { label: newLabel() }, ip);

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ error: { code: "rate_limited" } });
    expect(await (await listAgents(cookie)).json()).toEqual({ agents: [] });
  });
});

describe("the daily cap on Agent creations per IP", () => {
  test("refuses creations from an IP over the cap in D1, while other IPs carry on", async () => {
    fakeTurnstile();
    await setLimit("agent_creations_per_ip_per_day", 2);
    const ip = newIp();
    expect((await createAgent(await signedInCookie(), { label: newLabel() }, ip)).status).toBe(201);
    expect((await createAgent(await signedInCookie(), { label: newLabel() }, ip)).status).toBe(201);
    const cookie = await signedInCookie();

    const response = await createAgent(cookie, { label: newLabel() }, ip);

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      error: { code: "daily_limit_reached", message: expect.stringContaining("2 Agents") },
    });
    expect(await (await listAgents(cookie)).json()).toEqual({ agents: [] });
    expect((await createAgent(cookie, { label: newLabel() }, newIp())).status).toBe(201);
  });

  test("counts only Agents that were created", async () => {
    fakeTurnstile();
    await setLimit("agent_creations_per_ip_per_day", 1);
    const ip = newIp();
    const cookie = await signedInCookie();
    expect((await createAgent(cookie, { label: "admin" }, ip)).status).toBe(400);
    expect(
      (await createAgent(cookie, { label: newLabel(), turnstileToken: "turnstile-fail" }, ip))
        .status,
    ).toBe(403);

    const response = await createAgent(cookie, { label: newLabel() }, ip);

    expect(response.status).toBe(201);
  });
});

describe("concurrent creations", () => {
  test("never let an IP past its daily cap", async () => {
    fakeTurnstile();
    await setLimit("agent_creations_per_ip_per_day", 2);
    const ip = newIp();
    const cookies = await Promise.all([1, 2, 3, 4, 5].map(() => signedInCookie()));

    const responses = await Promise.all(
      cookies.map((cookie) => createAgent(cookie, { label: newLabel() }, ip)),
    );

    expect(responses.map((response) => response.status).toSorted((a, b) => a - b)).toEqual([
      201, 201, 429, 429, 429,
    ]);
  });

  test("from one Provider never pass the cap, and a lost race asks for a retry", async () => {
    fakeTurnstile();
    const cookie = await signedInCookie();

    const responses = await Promise.all(
      [1, 2, 3, 4, 5].map(() => createAgent(cookie, { label: newLabel() })),
    );

    const codes = await Promise.all(
      responses
        .filter((response) => response.status !== 201)
        .map(async (response) => {
          const body: { error: { code: string } } = await response.json();
          return body.error.code;
        }),
    );
    for (const code of codes) {
      expect(["agent_limit_reached", "agent_creation_conflict"]).toContain(code);
    }
    const { agents }: { agents: Array<unknown> } = await (await listAgents(cookie)).json();
    expect(agents.length).toBeLessThanOrEqual(3);
    expect(agents).toHaveLength(responses.length - codes.length);
  });
});

async function setLimit(name: string, value: number) {
  await env.DB.prepare("UPDATE limit_settings SET value = ? WHERE name = ?")
    .bind(value, name)
    .run();
}
