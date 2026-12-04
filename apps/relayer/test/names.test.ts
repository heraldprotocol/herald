import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, test } from "vite-plus/test";
import { newLabel, newWallet, relayerUrl } from "./fixtures.ts";

const label = newLabel();
const receivingAddress = newWallet().address;

beforeAll(async () => {
  const providerId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO providers (id, signer, created_at) VALUES (?, ?, ?)").bind(
      providerId,
      newWallet().address,
      Date.now(),
    ),
    env.DB.prepare(
      "INSERT INTO agents (id, provider_id, number, name, receiving_address, created_at) VALUES (?, ?, 0, ?, ?, ?)",
    ).bind(crypto.randomUUID(), providerId, label, receivingAddress.toLowerCase(), Date.now()),
  ]);
});

async function lookUp(name: string): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/names/${encodeURIComponent(name)}`);
}

type ErrorBody = { error: { code: string; message: string } };

describe("GET /names/:name", () => {
  test("answers anyone with the Agent's Receiving Address and its networks per Environment", async () => {
    const response = await lookUp(`${label}.xhrld.eth`);

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(await response.json()).toEqual({
      name: `${label}.xhrld.eth`,
      receivingAddress,
      networks: {
        mainnet: ["eip155:8453", "eip155:42161", "eip155:5042", "eip155:4663", "eip155:143"],
        testnet: ["eip155:84532", "eip155:421614", "eip155:5042002"],
      },
    });
  });

  test.each([
    ["an Agent name nobody took", () => `${newLabel()}.xhrld.eth`],
    ["a bare label", () => label],
    ["a name under another parent", () => `${label}.other.eth`],
    ["a subname of an Agent name", () => `sub.${label}.xhrld.eth`],
  ])("answers 404 for %s", async (_, name) => {
    const response = await lookUp(name());

    expect(response.status).toBe(404);
    const body: ErrorBody = await response.json();
    expect(body.error.code).toBe("agent_not_found");
  });
});
