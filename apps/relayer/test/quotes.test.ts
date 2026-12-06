import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { fakeChains } from "./fake-chain.ts";
import { fakeTradingApi } from "./fake-trading-api.ts";
import {
  buildWithdrawal,
  createAgent,
  listWithdrawals,
  newLabel,
  newWallet,
  quoteWithdrawal,
  signedInCookie,
} from "./fixtures.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

const baseSepolia = 84_532;

const usdcBaseSepolia = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

const eth = "0x0000000000000000000000000000000000000000";

async function fundedAgent(amount: bigint) {
  const chains = fakeChains();
  const api = fakeTradingApi();
  const wallet = newWallet();
  const cookie = await signedInCookie(wallet);
  const { agent }: { agent: { id: string; receivingAddress: `0x${string}` } } = await (
    await createAgent(cookie, { label: newLabel() })
  ).json();
  const chain = chains[baseSepolia];
  chain.setUpDirectly(wallet.address, 0);
  chain.fund(agent.receivingAddress, amount);
  return { cookie, agent, wallet, chain, api };
}

describe("quoting a Withdrawal", () => {
  test("quotes a swap of the whole balance into ETH with the output the build would sign", async () => {
    const { cookie, agent, api } = await fundedAgent(1_000_000n);
    const recipient = newWallet().address;

    const response = await quoteWithdrawal(cookie, agent.id, {
      chainId: baseSepolia,
      token: eth,
      recipient,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      quote: {
        destination: {
          chainId: baseSepolia,
          token: { address: eth, symbol: "ETH", decimals: 18 },
        },
        transfers: [
          {
            index: 0,
            chainId: baseSepolia,
            kind: "SWAP",
            token: { address: usdcBaseSepolia, symbol: "USDC", decimals: 6 },
            maxAmount: "1000000",
            quotedOutput: "631502650143765",
            minimumOutput: "628345136893046",
          },
        ],
      },
    });
    expect(api.quotes).toEqual([
      expect.objectContaining({
        tokenOut: eth,
        amount: "1000000",
        swapper: agent.receivingAddress,
        recipient,
        decisionOrigin: "human_mediated",
      }),
    ]);
  });

  test("quotes the stablecoin itself as a TRANSFER of the amount asked for, with no Uniswap call", async () => {
    const { cookie, agent, api } = await fundedAgent(5_000_000n);

    const response = await quoteWithdrawal(cookie, agent.id, {
      chainId: baseSepolia,
      token: usdcBaseSepolia,
      recipient: newWallet().address,
      amount: "2.50",
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      quote: {
        destination: {
          chainId: baseSepolia,
          token: { address: usdcBaseSepolia, symbol: "USDC", decimals: 6 },
        },
        transfers: [
          {
            index: 0,
            chainId: baseSepolia,
            kind: "TRANSFER",
            token: { address: usdcBaseSepolia, symbol: "USDC", decimals: 6 },
            maxAmount: "2500000",
            quotedOutput: null,
            minimumOutput: null,
          },
        ],
      },
    });
    expect(api.quotes).toEqual([]);
  });

  test("stores no Withdrawal and leaves the daily limit untouched, however often it quotes", async () => {
    const { cookie, agent } = await fundedAgent(1_000_000n);
    const request = { chainId: baseSepolia, token: eth, recipient: newWallet().address };
    const statuses: Array<number> = [];
    for (let quoted = 0; quoted < 20; quoted += 1) {
      statuses.push((await quoteWithdrawal(cookie, agent.id, request)).status);
    }

    const listed = await (await listWithdrawals(cookie, agent.id)).json();
    const built: Array<number> = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      built.push((await buildWithdrawal(cookie, agent.id, request)).status);
    }

    expect(statuses).toEqual(Array(20).fill(200));
    expect(listed).toEqual({ withdrawals: [] });
    expect(built).toEqual([...Array(10).fill(201), 429]);
  });

  test("quotes a chain where the Receiving Address isn't set up yet", async () => {
    const chains = fakeChains();
    const api = fakeTradingApi();
    const cookie = await signedInCookie();
    const { agent }: { agent: { id: string; receivingAddress: `0x${string}` } } = await (
      await createAgent(cookie, { label: newLabel() })
    ).json();
    chains[baseSepolia].fund(agent.receivingAddress, 1_000_000n);

    const response = await quoteWithdrawal(cookie, agent.id, {
      chainId: baseSepolia,
      token: eth,
      recipient: newWallet().address,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      quote: { transfers: [{ kind: "SWAP", quotedOutput: "631502650143765" }] },
    });
    expect(api.quotes).toHaveLength(1);
  });
});

describe("refusing to quote a Withdrawal", () => {
  test("refuses a Transfer under $1, before asking Uniswap", async () => {
    const { cookie, agent, api } = await fundedAgent(999_999n);

    const response = await quoteWithdrawal(cookie, agent.id, {
      chainId: baseSepolia,
      token: eth,
      recipient: newWallet().address,
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "below_minimum" } });
    expect(api.quotes).toEqual([]);
  });

  test("passes on Uniswap rate-limiting the quote", async () => {
    const { cookie, agent, api } = await fundedAgent(1_000_000n);
    api.failures.push({ status: 429, errorCode: "TooManyRequests", detail: "slow down" });

    const response = await quoteWithdrawal(cookie, agent.id, {
      chainId: baseSepolia,
      token: eth,
      recipient: newWallet().address,
    });

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "quote_rate_limited" } });
  });

  test("refuses another Provider's Agent", async () => {
    const { agent } = await fundedAgent(1_000_000n);

    const response = await quoteWithdrawal(await signedInCookie(), agent.id, {
      chainId: baseSepolia,
      token: eth,
      recipient: newWallet().address,
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "agent_not_found" } });
  });

  test("refuses a Signer's 31st quote within a minute, across its Agents", async () => {
    const { cookie, agent, api } = await fundedAgent(1_000_000n);
    const { agent: second }: { agent: { id: string } } = await (
      await createAgent(cookie, { label: newLabel() })
    ).json();
    const request = { chainId: baseSepolia, token: eth, recipient: newWallet().address };
    for (let quoted = 0; quoted < 30; quoted += 1) {
      await quoteWithdrawal(cookie, quoted % 2 === 0 ? agent.id : second.id, request);
    }
    const asked = api.quotes.length;

    const response = await quoteWithdrawal(cookie, agent.id, request);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await response.json()).toEqual({
      error: {
        code: "rate_limited",
        message:
          "Too many Withdrawal quotes from this Signer in the last minute. Nothing was quoted. Wait a minute and retry.",
      },
    });
    expect(api.quotes).toHaveLength(asked);
    expect((await quoteWithdrawal(await signedInCookie(), agent.id, request)).status).toBe(404);
  });
});
