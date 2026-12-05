import { withdrawalJson, withdrawalTypedData } from "@hrld/core/withdrawals";
import type { WithdrawalJson } from "@hrld/core/withdrawals";
import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { PrivateKeyAccount } from "viem/accounts";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { fakeChains } from "./fake-chain.ts";
import { fakeTradingApi } from "./fake-trading-api.ts";
import {
  approveWithdrawal,
  buildWithdrawal,
  createAgent,
  getWithdrawal,
  newLabel,
  newWallet,
  signedInCookie,
} from "./fixtures.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type WithdrawalBody = {
  withdrawal: {
    id: string;
    status: string;
    operator: `0x${string}`;
    message: WithdrawalJson;
    destination: unknown;
    transfers: Array<{
      kind: string;
      status: string;
      attempts: number;
      amount: string | null;
      quotedOutput: string | null;
      minimumOutput: string | null;
      error: string | null;
    }>;
  };
};

const baseSepolia = 84_532;

const arbitrumSepolia = 421_614;

const usdcBaseSepolia = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

const eth = "0x0000000000000000000000000000000000000000";

async function fundedAgent(amount: bigint, chainId: number = baseSepolia) {
  const chains = fakeChains();
  const api = fakeTradingApi();
  const wallet = newWallet();
  const cookie = await signedInCookie(wallet);
  const { agent }: { agent: { id: string; receivingAddress: `0x${string}` } } = await (
    await createAgent(cookie, { label: newLabel() })
  ).json();
  const chain = chains[chainId];
  chain.setUpDirectly(wallet.address, 0);
  chain.fund(agent.receivingAddress, amount);
  return { cookie, agent, wallet, chain, api };
}

async function buildSwap(
  cookie: string,
  agentId: string,
  recipient: string,
  token = eth,
  amount?: string,
) {
  return buildWithdrawal(cookie, agentId, { chainId: baseSepolia, token, recipient, amount });
}

describe("building a swap", () => {
  test("quotes the whole balance into ETH and signs the quote's minimum price (scenario 2)", async () => {
    const { cookie, agent, api } = await fundedAgent(1_000_000n);
    const recipient = newWallet().address;

    const response = await buildSwap(cookie, agent.id, recipient);

    expect(response.status).toBe(201);
    const { withdrawal }: WithdrawalBody = await response.json();
    expect(withdrawal.message).toMatchObject({
      destinationChainId: "84532",
      destinationToken: eth,
      recipient,
      transfers: [
        {
          chainId: "84532",
          kind: 2,
          token: usdcBaseSepolia,
          maxAmount: "1000000",
          minPrice: "628345136893046",
        },
      ],
    });
    expect(withdrawal.destination).toEqual({
      chainId: baseSepolia,
      token: { address: eth, symbol: "ETH", decimals: 18 },
    });
    expect(withdrawal.transfers).toEqual([
      expect.objectContaining({
        kind: "SWAP",
        quotedOutput: "631502650143765",
        minimumOutput: "628345136893046",
      }),
    ]);
    expect(api.quotes).toEqual([
      expect.objectContaining({
        tokenInChainId: baseSepolia,
        tokenOutChainId: baseSepolia,
        tokenIn: usdcBaseSepolia,
        tokenOut: eth,
        amount: "1000000",
        swapper: agent.receivingAddress,
        recipient,
        swapSource: "UNIVERSAL_ROUTER",
        decisionOrigin: "human_mediated",
        apiKey: "uniswap-test-key",
      }),
    ]);
  });

  test("swaps into any ERC-20 by address, read from the chain", async () => {
    const { cookie, agent, chain, api } = await fundedAgent(2_000_000n);
    const weth = "0x4200000000000000000000000000000000000006";
    chain.addToken(weth, { symbol: "WETH", decimals: 18 });
    api.outputPerWholeInput = 500_000_000_000_000n;

    const response = await buildSwap(cookie, agent.id, newWallet().address, weth);

    expect(response.status).toBe(201);
    const { withdrawal }: WithdrawalBody = await response.json();
    expect(withdrawal.destination).toEqual({
      chainId: baseSepolia,
      token: { address: weth, symbol: "WETH", decimals: 18 },
    });
    expect(withdrawal.message.transfers[0]?.minPrice).toBe("497500000000000");
  });

  test("refuses a token address that isn't an ERC-20 on the chain", async () => {
    const { cookie, agent, api } = await fundedAgent(2_000_000n);

    const response = await buildSwap(
      cookie,
      agent.id,
      newWallet().address,
      "0x000000000000000000000000000000000000dEaD",
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "unknown_token" } });
    expect(api.quotes).toEqual([]);
  });

  test("refuses when the Trading API has no route, and builds nothing", async () => {
    const { cookie, agent, api } = await fundedAgent(1_000_000n);
    api.failures.push({
      status: 422,
      errorCode: "UnprocessableEntity",
      detail: "no balance-swap route available for this pair",
    });

    const response = await buildSwap(cookie, agent.id, newWallet().address);

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "no_route" } });
  });

  test("refuses a chain where the Operator contract pins no Universal Router", async () => {
    const { cookie, agent, api } = await fundedAgent(1_000_000n, arbitrumSepolia);

    const response = await buildWithdrawal(cookie, agent.id, {
      chainId: arbitrumSepolia,
      token: eth,
      recipient: newWallet().address,
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "swap_unavailable" } });
    expect(api.quotes).toEqual([]);
  });
});

async function sign(wallet: PrivateKeyAccount, withdrawal: WithdrawalBody["withdrawal"]) {
  return wallet.signTypedData(
    withdrawalTypedData(withdrawalJson.parse(withdrawal.message), withdrawal.operator),
  );
}

async function runUntil(
  cookie: string,
  agentId: string,
  withdrawalId: string,
  reached: (withdrawal: WithdrawalBody["withdrawal"]) => boolean,
) {
  const run = env.WITHDRAWAL_RUN.getByName(withdrawalId);
  for (let step = 0; step < 50; step += 1) {
    const body: WithdrawalBody = await (await getWithdrawal(cookie, agentId, withdrawalId)).json();
    if (reached(body.withdrawal)) {
      return body.withdrawal;
    }
    if (!(await runDurableObjectAlarm(run))) {
      await scheduler.wait(10);
    }
  }
  throw new Error("The Withdrawal never reached the expected state.");
}

describe("swapping part of a Balance", () => {
  test("quotes, signs and runs the swap for the amount asked for", async () => {
    const { cookie, agent, wallet, chain, api } = await fundedAgent(5_000_000n);
    const recipient = newWallet().address;

    const response = await buildSwap(cookie, agent.id, recipient, eth, "2.50");

    expect(response.status).toBe(201);
    const { withdrawal }: WithdrawalBody = await response.json();
    expect(withdrawal.message.transfers).toEqual([
      expect.objectContaining({ kind: 2, maxAmount: "2500000", minPrice: "628345136893045" }),
    ]);
    expect(withdrawal.transfers).toEqual([
      expect.objectContaining({
        quotedOutput: "1578756625359412",
        minimumOutput: "1570862842232613",
      }),
    ]);
    await approveWithdrawal(cookie, agent.id, withdrawal.id, await sign(wallet, withdrawal));
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );
    expect(completed.transfers).toEqual([
      expect.objectContaining({ status: "delivered", amount: "2500000" }),
    ]);
    expect(api.quotes.map((quote) => [quote.amount, quote.decisionOrigin])).toEqual([
      ["2500000", "human_mediated"],
      ["2500000", "autonomous"],
    ]);
    expect(chain.nativeBalanceOf(recipient)).toBe(1_578_756_625_359_412n);
    expect(chain.balanceOf(agent.receivingAddress)).toBe(2_500_000n);
  });

  test.each([
    ["5.01", "amount_too_large"],
    ["0.99", "below_minimum"],
  ])("refuses to swap %s of 5 USDC with %s, before quoting", async (amount, code) => {
    const { cookie, agent, api } = await fundedAgent(5_000_000n);

    const response = await buildSwap(cookie, agent.id, newWallet().address, eth, amount);

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code } });
    expect(api.quotes).toEqual([]);
  });
});

describe("running a swap", () => {
  test("gets a fresh quote for what the account holds and pays the recipient in ETH", async () => {
    const { cookie, agent, wallet, chain, api } = await fundedAgent(1_000_000n);
    const recipient = newWallet().address;
    const { withdrawal }: WithdrawalBody = await (
      await buildSwap(cookie, agent.id, recipient)
    ).json();
    chain.fund(agent.receivingAddress, 500_000n);

    await approveWithdrawal(cookie, agent.id, withdrawal.id, await sign(wallet, withdrawal));
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );

    expect(completed.transfers).toEqual([
      expect.objectContaining({ status: "delivered", attempts: 1, amount: "1000000" }),
    ]);
    expect(api.quotes.map((quote) => [quote.amount, quote.decisionOrigin])).toEqual([
      ["1000000", "human_mediated"],
      ["1000000", "autonomous"],
    ]);
    expect(api.swaps).toEqual([expect.objectContaining({ swapSource: "UNIVERSAL_ROUTER" })]);
    expect(chain.nativeBalanceOf(recipient)).toBe(631_502_650_143_765n);
    expect(chain.balanceOf(agent.receivingAddress)).toBe(500_000n);
  });

  test("retries a swap that would pay less than the signed minimum price", async () => {
    const { cookie, agent, wallet, chain, api } = await fundedAgent(1_000_000n);
    const recipient = newWallet().address;
    const { withdrawal }: WithdrawalBody = await (
      await buildSwap(cookie, agent.id, recipient)
    ).json();
    api.outputPerWholeInput = 600_000_000_000_000n;

    await approveWithdrawal(cookie, agent.id, withdrawal.id, await sign(wallet, withdrawal));
    const refused = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.transfers[0]?.status === "failed",
    );
    expect(refused.transfers[0]?.error).toMatch(/BelowMinPrice/);
    expect(chain.nativeBalanceOf(recipient)).toBe(0n);
    api.outputPerWholeInput = 640_000_000_000_000n;
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );

    expect(completed.status).toBe("completed");
    expect(chain.nativeBalanceOf(recipient)).toBe(640_000_000_000_000n);
  });

  test("retries when the Trading API can't quote at run time", async () => {
    const { cookie, agent, wallet, chain, api } = await fundedAgent(1_000_000n);
    const recipient = newWallet().address;
    const { withdrawal }: WithdrawalBody = await (
      await buildSwap(cookie, agent.id, recipient)
    ).json();
    api.failures.push({ status: 429, errorCode: "TooManyRequests", detail: "slow down" });

    await approveWithdrawal(cookie, agent.id, withdrawal.id, await sign(wallet, withdrawal));
    const failed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.transfers[0]?.status === "failed",
    );
    expect(failed.transfers[0]?.error).toMatch(/rate-limited/);
    expect(chain.runs).toEqual([]);
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );

    expect(completed.transfers[0]).toMatchObject({ status: "delivered", attempts: 2 });
  });

  test("refuses a swap transaction that asks for native value, and sends nothing", async () => {
    const { cookie, agent, wallet, chain, api } = await fundedAgent(1_000_000n);
    const { withdrawal }: WithdrawalBody = await (
      await buildSwap(cookie, agent.id, newWallet().address)
    ).json();
    api.swapValue = 1n;

    await approveWithdrawal(cookie, agent.id, withdrawal.id, await sign(wallet, withdrawal));
    const failed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.transfers[0]?.status === "failed",
    );

    expect(failed.transfers[0]?.error).toMatch(/asks for 1 wei of native value/);
    expect(chain.runs).toEqual([]);
    expect(chain.balanceOf(agent.receivingAddress)).toBe(1_000_000n);
  });
});
