import { setupMessages } from "@hrld/core/account-setup";
import { getAddress, maxUint256 } from "viem";
import type { Hex } from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { z } from "zod";
import { fakeChains, operator } from "./fake-chain.ts";
import {
  chainSetups,
  createAgent,
  deployOn,
  fakeTurnstile,
  newLabel,
  newWallet,
  requestSetup,
  signedInCookie,
  submitSetup,
} from "./fixtures.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type AgentBody = { agent: { id: string; receivingAddress: string } };

const baseSepolia = 84_532;

const arcTestnet = 5_042_002;

async function newAgent(wallet: PrivateKeyAccount = newWallet()) {
  const cookie = await signedInCookie(wallet);
  const { agent }: AgentBody = await (await createAgent(cookie, { label: newLabel() })).json();
  return { cookie, agent, wallet };
}

const address = z.string().transform((value) => getAddress(value));

const setupBody = z.object({
  chain: z.object({ status: z.string() }),
  setup: z.object({
    chainId: z.number(),
    account: address,
    signer: address,
    stablecoin: address,
    operator: address,
    nonce: z.string(),
    deadline: z.string(),
    steps: z.array(z.union([z.literal(1), z.literal(2), z.literal(3)])),
  }),
});

async function signSetup(
  cookie: string,
  agentId: string,
  chainId: number,
  wallet: PrivateKeyAccount,
): Promise<{ nonce: string; deadline: string; signatures: Array<Hex> }> {
  const { setup } = setupBody.parse(await (await requestSetup(cookie, agentId, chainId)).json());
  const messages = setupMessages({
    ...setup,
    nonce: BigInt(setup.nonce),
    deadline: BigInt(setup.deadline),
  });
  const signatures = await Promise.all(
    messages.map(({ typedData }) => wallet.signTypedData(typedData)),
  );
  return { nonce: setup.nonce, deadline: setup.deadline, signatures };
}

async function statusOn(cookie: string, agentId: string, chainId: number) {
  const { chains }: { chains: Array<{ chainId: number; status: string }> } = await (
    await chainSetups(cookie, agentId)
  ).json();
  return chains.find((chain) => chain.chainId === chainId)?.status;
}

describe("an Agent's Receiving Address per chain", () => {
  test("a fresh Agent's account isn't deployed on any testnet chain", async () => {
    fakeTurnstile();
    fakeChains();
    const { cookie, agent } = await newAgent();

    const response = await chainSetups(cookie, agent.id);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      chains: [
        { chainId: 84_532, name: "Base Sepolia", environment: "testnet", status: "not_deployed" },
        {
          chainId: 421_614,
          name: "Arbitrum Sepolia",
          environment: "testnet",
          status: "not_deployed",
        },
        { chainId: 5_042_002, name: "Arc testnet", environment: "testnet", status: "not_deployed" },
      ],
    });
  });
});

describe("deploying the account on a chain", () => {
  test("the Relayer deploys it through the factory, and only on that chain", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const { cookie, agent } = await newAgent();

    const response = await deployOn(cookie, agent.id, baseSepolia);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      chain: { chainId: baseSepolia, status: "deployed" },
      transaction: expect.stringMatching(/^0x[0-9a-f]{64}$/),
    });
    expect(chains[baseSepolia].sent).toEqual([
      expect.objectContaining({ kind: "deploy", account: agent.receivingAddress, succeeded: true }),
    ]);
    expect(await statusOn(cookie, agent.id, baseSepolia)).toBe("deployed");
    expect(await statusOn(cookie, agent.id, 421_614)).toBe("not_deployed");
  });

  test("is skipped when the account is already deployed", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const { cookie, agent, wallet } = await newAgent();
    chains[baseSepolia].deployDirectly(wallet.address, 0);

    const response = await deployOn(cookie, agent.id, baseSepolia);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      chain: { status: "deployed" },
      transaction: null,
    });
    expect(chains[baseSepolia].sent).toEqual([]);
  });
});

describe("deploying the same account twice at once", () => {
  test("deploys it once and reports it deployed to both requests", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const { cookie, agent } = await newAgent();

    const responses = await Promise.all([
      deployOn(cookie, agent.id, baseSepolia),
      deployOn(cookie, agent.id, baseSepolia),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    const deploys = chains[baseSepolia].sent.filter((sent) => sent.succeeded);
    expect(deploys).toHaveLength(1);
    expect(await statusOn(cookie, agent.id, baseSepolia)).toBe("deployed");
  });
});

describe("setting up the account on a chain", () => {
  test("the Signer's 3 messages are submitted in nonce order and leave the Operator the stablecoin allowance", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const { cookie, agent, wallet } = await newAgent();
    await deployOn(cookie, agent.id, baseSepolia);
    const signed = await signSetup(cookie, agent.id, baseSepolia, wallet);

    const response = await submitSetup(cookie, agent.id, baseSepolia, signed);

    expect(response.status).toBe(200);
    const body: { chain: { status: string }; transactions: Array<string> } = await response.json();
    expect(body.chain.status).toBe("set_up");
    expect(body.transactions).toHaveLength(3);
    const chain = chains[baseSepolia];
    expect(chain.sent.filter((sent) => sent.kind === "setup")).toEqual([
      expect.objectContaining({ step: 1, signerNonce: 0n, succeeded: true }),
      expect.objectContaining({ step: 2, signerNonce: 1n, succeeded: true }),
      expect.objectContaining({ step: 3, signerNonce: 2n, succeeded: true }),
    ]);
    expect(chain.allowance(getAddress(agent.receivingAddress))).toBe(maxUint256);
    expect(await statusOn(cookie, agent.id, baseSepolia)).toBe("set_up");
  });

  test("asks for the messages with the account, Signer, stablecoin and Operator on that chain", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const { cookie, agent, wallet } = await newAgent();
    chains[baseSepolia].deployDirectly(wallet.address, 0);

    const response = await requestSetup(cookie, agent.id, baseSepolia);

    expect(response.status).toBe(200);
    expect(setupBody.parse(await response.json()).setup).toMatchObject({
      chainId: baseSepolia,
      account: getAddress(agent.receivingAddress),
      signer: wallet.address,
      stablecoin: chains[baseSepolia].stablecoin,
      operator,
      nonce: "0",
      steps: [1, 2, 3],
    });
  });

  test("is skipped when the account is already set up", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const { cookie, agent, wallet } = await newAgent();
    chains[baseSepolia].setUpDirectly(wallet.address, 0);

    const requested = setupBody.parse(
      await (await requestSetup(cookie, agent.id, baseSepolia)).json(),
    );
    const submitted = await submitSetup(cookie, agent.id, baseSepolia, {
      nonce: "3",
      deadline: requested.setup.deadline,
      signatures: [],
    });

    expect(requested).toMatchObject({ chain: { status: "set_up" }, setup: { steps: [] } });
    expect(submitted.status).toBe(200);
    expect(await submitted.json()).toEqual({
      chain: expect.objectContaining({ status: "set_up" }),
      transactions: [],
    });
    expect(chains[baseSepolia].sent).toEqual([]);
  });

  test("after an inner call failed, asks again for the steps that didn't take effect", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const chain = chains[baseSepolia];
    const { cookie, agent, wallet } = await newAgent();
    await deployOn(cookie, agent.id, baseSepolia);
    chain.failingInnerCalls.add(1);
    const failed = await submitSetup(
      cookie,
      agent.id,
      baseSepolia,
      await signSetup(cookie, agent.id, baseSepolia, wallet),
    );
    expect(failed.status).toBe(502);
    expect(await failed.json()).toMatchObject({ error: { code: "transaction_failed" } });

    const retry = setupBody.parse(await (await requestSetup(cookie, agent.id, baseSepolia)).json());
    const response = await submitSetup(
      cookie,
      agent.id,
      baseSepolia,
      await signSetup(cookie, agent.id, baseSepolia, wallet),
    );

    expect(retry.setup).toMatchObject({ nonce: "1", steps: [1, 2, 3] });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ chain: { status: "set_up" } });
    expect(chain.allowance(getAddress(agent.receivingAddress))).toBe(maxUint256);
  });

  test("refuses messages signed by a wallet other than the Agent's Signer and submits nothing", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const { cookie, agent } = await newAgent();
    await deployOn(cookie, agent.id, baseSepolia);
    const signed = await signSetup(cookie, agent.id, baseSepolia, newWallet());

    const response = await submitSetup(cookie, agent.id, baseSepolia, signed);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      error: { code: "wrong_signer", message: expect.stringContaining("not signed by") },
    });
    expect(chains[baseSepolia].sent.filter((sent) => sent.kind === "setup")).toEqual([]);
    expect(await statusOn(cookie, agent.id, baseSepolia)).toBe("deployed");
  });

  test("needs the account to be deployed first", async () => {
    fakeTurnstile();
    fakeChains();
    const { cookie, agent } = await newAgent();

    const response = await requestSetup(cookie, agent.id, baseSepolia);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "not_deployed" } });
  });

  test("refuses messages built for a Signer nonce the account has moved past", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const { cookie, agent, wallet } = await newAgent();
    await deployOn(cookie, agent.id, baseSepolia);
    const signed = await signSetup(cookie, agent.id, baseSepolia, wallet);
    chains[baseSepolia].useSignerNonce(getAddress(agent.receivingAddress));

    const response = await submitSetup(cookie, agent.id, baseSepolia, signed);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "setup_changed" } });
    expect(chains[baseSepolia].sent.filter((sent) => sent.kind === "setup")).toEqual([]);
  });
});

describe("Agents of other Providers", () => {
  test("can't be read, deployed or set up", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const { agent } = await newAgent();
    const stranger = await signedInCookie();

    const responses = await Promise.all([
      chainSetups(stranger, agent.id),
      deployOn(stranger, agent.id, baseSepolia),
      requestSetup(stranger, agent.id, baseSepolia),
    ]);

    expect(responses.map((response) => response.status)).toEqual([404, 404, 404]);
    expect(chains[baseSepolia].sent).toEqual([]);
  });
});

describe("two setups on one chain at once", () => {
  test("don't collide on the Relayer's nonce", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const agents = await Promise.all([newAgent(), newAgent()]);

    const results = await Promise.all(
      agents.map(async ({ cookie, agent, wallet }) => {
        await deployOn(cookie, agent.id, baseSepolia);
        const signed = await signSetup(cookie, agent.id, baseSepolia, wallet);
        return submitSetup(cookie, agent.id, baseSepolia, signed);
      }),
    );

    expect(results.map((response) => response.status)).toEqual([200, 200]);
    const chain = chains[baseSepolia];
    expect(chain.rejectedNonces).toEqual([]);
    expect(chain.sent.map((sent) => sent.relayerNonce - chain.firstRelayerNonce)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(chain.sent.every((sent) => sent.succeeded)).toBe(true);
    for (const { agent } of agents) {
      expect(chain.allowance(getAddress(agent.receivingAddress))).toBe(maxUint256);
    }
  });
});

describe("after the Relayer's key changes", () => {
  test("a nonce stored for an earlier key isn't used", async () => {
    fakeTurnstile();
    const chains = fakeChains();
    const relayerChain = env.RELAYER_CHAIN.getByName(String(arcTestnet));
    await runInDurableObject(relayerChain, async (_instance, state) => {
      await state.storage.put("nonce", 9999);
      await state.storage.put("nonce:0x3c3e7579732039CeB39f92ccC7c59e4a43213152", 9999);
    });
    const { cookie, agent } = await newAgent();

    const response = await deployOn(cookie, agent.id, arcTestnet);

    expect(response.status).toBe(200);
    expect(chains[arcTestnet].rejectedNonces).toEqual([]);
    expect(chains[arcTestnet].sent).toEqual([
      expect.objectContaining({ kind: "deploy", succeeded: true }),
    ]);
  });
});
