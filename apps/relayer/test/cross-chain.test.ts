import { withdrawalJson, withdrawalTypedData } from "@hrld/core/withdrawals";
import type { WithdrawalJson } from "@hrld/core/withdrawals";
import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { PrivateKeyAccount } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { fakeAcross } from "./fake-across.ts";
import { fakeChains } from "./fake-chain.ts";
import { fakeTradingApi } from "./fake-trading-api.ts";
import {
  approveWithdrawal,
  buildWithdrawal,
  quoteWithdrawal,
  createAgent,
  getWithdrawal,
  listWithdrawals,
  newLabel,
  newWallet,
  signedInCookie,
} from "./fixtures.ts";

beforeEach(() => {
  Object.assign(env, { MAINNET_ENABLED: "true" });
});

afterEach(() => {
  Object.assign(env, { MAINNET_ENABLED: "false" });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type TransferBody = {
  index: number;
  chainId: number;
  kind: string;
  maxAmount: string;
  quotedOutput: string | null;
  minimumOutput: string | null;
  status: string;
  attempts: number;
  amount: string | null;
  error: string | null;
};

type WithdrawalBody = {
  withdrawal: {
    id: string;
    status: string;
    transfersEnded: number;
    transfersDelivered: number;
    operator: `0x${string}`;
    message: WithdrawalJson;
    transfers: Array<TransferBody>;
  };
};

const base = 8453;
const arbitrum = 42_161;
const arc = 5042;
const robinhood = 4663;
const baseSepolia = 84_532;
const arbitrumSepolia = 421_614;

const usdc = {
  base: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  arbitrum: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  baseSepolia: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
};

const usdgRobinhood = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";

const eth = "0x0000000000000000000000000000000000000000";

async function agentHolding(
  holdings: Partial<Record<number, bigint>>,
  setUp: Array<number> = [base, arbitrum, arc],
) {
  const chains = fakeChains();
  const api = fakeTradingApi();
  const across = fakeAcross(chains);
  const wallet = newWallet();
  const cookie = await signedInCookie(wallet);
  const { agent }: { agent: { id: string; receivingAddress: `0x${string}` } } = await (
    await createAgent(cookie, { label: newLabel() })
  ).json();
  for (const chainId of setUp) {
    chains[chainId]?.setUpDirectly(wallet.address, 0);
  }
  for (const [chainId, amount] of Object.entries(holdings)) {
    chains[Number(chainId)]?.fund(agent.receivingAddress, amount ?? 0n);
  }
  return { chains, api, across, wallet, cookie, agent };
}

async function build(
  cookie: string,
  agentId: string,
  body: { chainId: number; token: string; recipient: string; amount?: string },
) {
  const response = await buildWithdrawal(cookie, agentId, body);
  const parsed: WithdrawalBody & { error?: { code: string; message: string } } =
    await response.json();
  return { status: response.status, ...parsed };
}

async function approve(
  wallet: PrivateKeyAccount,
  cookie: string,
  agentId: string,
  withdrawal: WithdrawalBody["withdrawal"],
) {
  const signature = await wallet.signTypedData(
    withdrawalTypedData(withdrawalJson.parse(withdrawal.message), withdrawal.operator),
  );
  const response = await approveWithdrawal(cookie, agentId, withdrawal.id, signature);
  expect(response.status).toBe(202);
}

async function current(cookie: string, agentId: string, withdrawalId: string) {
  const body: WithdrawalBody = await (await getWithdrawal(cookie, agentId, withdrawalId)).json();
  return body.withdrawal;
}

async function runUntil(
  cookie: string,
  agentId: string,
  withdrawalId: string,
  reached: (withdrawal: WithdrawalBody["withdrawal"]) => boolean,
) {
  const run = env.WITHDRAWAL_RUN.getByName(withdrawalId);
  for (let step = 0; step < 60; step += 1) {
    const withdrawal = await current(cookie, agentId, withdrawalId);
    if (reached(withdrawal)) {
      return withdrawal;
    }
    if (!(await runDurableObjectAlarm(run))) {
      await scheduler.wait(10);
    }
  }
  throw new Error("The Withdrawal never reached the expected state.");
}

function bridges(withdrawal: WithdrawalBody["withdrawal"]) {
  return withdrawal.transfers.filter((transfer) => transfer.kind === "BRIDGE");
}

function final(withdrawal: WithdrawalBody["withdrawal"]) {
  return withdrawal.transfers.at(-1);
}

describe("building a cross-chain Withdrawal", () => {
  test("bridges each other chain into the Agent's own address, then swaps once (scenario 3)", async () => {
    const { api, cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 1_000_000n,
    });
    const recipient = newWallet().address;

    const built = await build(cookie, agent.id, { chainId: base, token: eth, recipient });

    expect(built.status).toBe(201);
    expect(built.withdrawal.message).toMatchObject({
      destinationChainId: String(base),
      destinationToken: eth,
      recipient,
      transfers: [
        {
          chainId: String(arbitrum),
          kind: 0,
          token: usdc.arbitrum,
          maxAmount: "1000000",
          minPrice: "985050",
        },
        { chainId: String(base), kind: 2, token: usdc.base, maxAmount: "1995000" },
      ],
    });
    expect(built.withdrawal.transfers).toEqual([
      expect.objectContaining({
        kind: "BRIDGE",
        quotedOutput: "995000",
        minimumOutput: "985050",
        status: "pending",
      }),
      expect.objectContaining({ kind: "SWAP", status: "pending" }),
    ]);
    expect(api.quotes).toEqual([
      expect.objectContaining({
        tokenInChainId: arbitrum,
        tokenOutChainId: base,
        tokenIn: usdc.arbitrum,
        tokenOut: usdc.base,
        amount: "1000000",
        swapper: agent.receivingAddress,
        recipient: agent.receivingAddress,
        decisionOrigin: "human_mediated",
      }),
      expect.objectContaining({
        tokenInChainId: base,
        tokenOutChainId: base,
        amount: "1995000",
        swapper: agent.receivingAddress,
        recipient,
      }),
    ]);
  });

  test("draws an amount from the destination chain first, then the largest other Balances", async () => {
    const { cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 5_000_000n,
      [arc]: 3_000_000n,
    });

    const built = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient: newWallet().address,
      amount: "3.50",
    });

    expect(built.status).toBe(201);
    expect(built.withdrawal.message.transfers).toEqual([
      expect.objectContaining({ chainId: String(arbitrum), kind: 0, maxAmount: "2500000" }),
      expect.objectContaining({ chainId: String(base), kind: 1, maxAmount: "3487500" }),
    ]);
  });

  test("leaves chains holding under $1 out", async () => {
    const { cookie, agent } = await agentHolding({
      [base]: 2_000_000n,
      [arbitrum]: 400_000n,
    });

    const built = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient: newWallet().address,
    });

    expect(built.withdrawal.message.transfers).toEqual([
      expect.objectContaining({ chainId: String(base), kind: 1, maxAmount: "2000000" }),
    ]);
  });

  test("refuses to draw from a chain that isn't set up, names it, and stores nothing", async () => {
    const { cookie, agent } = await agentHolding({ [base]: 1_000_000n, [arbitrum]: 2_000_000n }, [
      base,
    ]);

    const built = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient: newWallet().address,
    });

    expect(built.status).toBe(409);
    expect(built.error).toEqual({
      code: "not_set_up",
      message:
        "The Receiving Address isn't set up on Arbitrum One yet. Set it up there first, then withdraw.",
    });
    const listed: { withdrawals: Array<unknown> } = await (
      await listWithdrawals(cookie, agent.id)
    ).json();
    expect(listed.withdrawals).toEqual([]);
  });

  test("refuses more than the chains hold in parts of at least $1", async () => {
    const { cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 2_000_000n,
      [arc]: 500_000n,
    });

    const built = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient: newWallet().address,
      amount: "3.50",
    });

    expect(built.status).toBe(422);
    expect(built.error).toEqual({
      code: "amount_too_large",
      message:
        "The Agent holds $3 in parts of at least $1 on Base, Arbitrum One, Arc, Robinhood and Monad, less than the $3.50 asked for. Nothing was built.",
    });
  });

  test("refuses an amount that no split into parts of at least $1 can make", async () => {
    const { cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 1_000_000n,
    });

    const built = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient: newWallet().address,
      amount: "1.50",
    });

    expect(built.status).toBe(422);
    expect(built.error).toEqual({
      code: "amount_too_large",
      message:
        "Herald can't make $1.50 from parts of at least $1 on Base, Arbitrum One, Arc, Robinhood and Monad. Ask for $1 instead. Nothing was built.",
    });
    const listed: { withdrawals: Array<unknown> } = await (
      await listWithdrawals(cookie, agent.id)
    ).json();
    expect(listed.withdrawals).toEqual([]);
  });

  test("names a chain it can't read when the amount can't be met without it", async () => {
    const { chains, cookie, agent } = await agentHolding({ [base]: 1_000_000n });
    const unreadable = chains[base];
    if (unreadable) {
      unreadable.unreachable = true;
    }

    const built = await build(cookie, agent.id, {
      chainId: arbitrum,
      token: usdc.arbitrum,
      recipient: newWallet().address,
    });

    expect(built.status).toBe(503);
    expect(built.error).toEqual({
      code: "chain_unavailable",
      message: "Herald can't reach Base right now. Nothing was sent. Retry shortly.",
    });
  });

  test("still builds from the chains it can read when they hold enough", async () => {
    const { chains, cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 2_000_000n,
    });
    const unreadable = chains[arc];
    if (unreadable) {
      unreadable.unreachable = true;
    }

    const built = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient: newWallet().address,
      amount: "2",
    });

    expect(built.status).toBe(201);
  });

  test("draws only from the destination chain on testnet, where no bridge exists", async () => {
    const { cookie, agent } = await agentHolding(
      { [baseSepolia]: 1_000_000n, [arbitrumSepolia]: 5_000_000n },
      [baseSepolia, arbitrumSepolia],
    );

    const built = await build(cookie, agent.id, {
      chainId: baseSepolia,
      token: usdc.baseSepolia,
      recipient: newWallet().address,
      amount: "2",
    });

    expect(built.status).toBe(422);
    expect(built.error?.message).toBe(
      "The Agent holds 1 USDC on Base Sepolia, less than the 2 USDC asked for. Nothing was built.",
    );
  });
});

describe("quoting a cross-chain Withdrawal", () => {
  test("shows each bridge and the final swap, stores nothing, and skips the set-up check", async () => {
    const { cookie, agent } = await agentHolding(
      { [base]: 1_000_000n, [arbitrum]: 1_000_000n },
      [],
    );

    const response = await quoteWithdrawal(cookie, agent.id, {
      chainId: base,
      token: eth,
      recipient: newWallet().address,
    });

    expect(response.status).toBe(200);
    const { quote }: { quote: { transfers: Array<Partial<TransferBody>> } } = await response.json();
    expect(quote.transfers).toEqual([
      expect.objectContaining({
        chainId: arbitrum,
        kind: "BRIDGE",
        maxAmount: "1000000",
        quotedOutput: "995000",
        minimumOutput: "985050",
      }),
      expect.objectContaining({ chainId: base, kind: "SWAP", maxAmount: "1995000" }),
    ]);
    const listed: { withdrawals: Array<unknown> } = await (
      await listWithdrawals(cookie, agent.id)
    ).json();
    expect(listed.withdrawals).toEqual([]);
  });
});

describe("turning mainnet off", () => {
  test("stops an approved mainnet Withdrawal before it sends anything, and refuses new ones", async () => {
    const { chains, wallet, cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 1_000_000n,
    });
    const recipient = newWallet().address;
    const { withdrawal } = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient,
    });
    await approve(wallet, cookie, agent.id, withdrawal);

    Object.assign(env, { MAINNET_ENABLED: "false" });
    const stopped = await runUntil(cookie, agent.id, withdrawal.id, (seen) =>
      seen.transfers.some((transfer) => transfer.attempts > 0),
    );
    const refused = await build(cookie, agent.id, { chainId: base, token: usdc.base, recipient });

    expect(stopped.status).toBe("processing");
    expect(bridges(stopped)[0]).toMatchObject({ status: "failed" });
    expect(bridges(stopped)[0]?.error).toContain("mainnet is paused");
    expect(chains[arbitrum]?.runs).toEqual([]);
    expect(chains[base]?.runs).toEqual([]);
    expect(refused.status).toBe(404);
  });
});

describe("pausing mainnet while a Transfer is in flight", () => {
  test("keeps waiting for the sent Transfer, then sees it delivered once mainnet is back", async () => {
    const { chains, across, wallet, cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 1_000_000n,
    });
    const source = chains[arbitrum];
    if (!source) {
      throw new Error("No fake Arbitrum");
    }
    source.holdReceipts = true;
    const { withdrawal } = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient: newWallet().address,
    });
    await approve(wallet, cookie, agent.id, withdrawal);
    await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => bridges(seen)[0]?.status === "submitted",
    );

    Object.assign(env, { MAINNET_ENABLED: "false" });
    await runDurableObjectAlarm(env.WITHDRAWAL_RUN.getByName(withdrawal.id));
    const paused = await current(cookie, agent.id, withdrawal.id);
    Object.assign(env, { MAINNET_ENABLED: "true" });
    source.holdReceipts = false;
    const bridging = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => bridges(seen)[0]?.status === "bridging",
    );

    expect(bridges(paused)[0]).toMatchObject({ status: "submitted", attempts: 1 });
    expect(bridges(bridging)[0]).toMatchObject({ attempts: 1 });
    expect(source.runs).toHaveLength(1);
    for (const deposit of across.deposits()) {
      across.fill(deposit);
    }
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );
    expect(completed).toMatchObject({ transfersDelivered: 2 });
  });
});

describe("approving a cross-chain Withdrawal", () => {
  test("refuses an Approval in the last 3 minutes, when the bridges could no longer arrive", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { chains, wallet, cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 1_000_000n,
    });
    const { withdrawal } = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient: newWallet().address,
    });
    vi.setSystemTime(new Date("2026-12-06T10:27:00Z"));
    const signature = await wallet.signTypedData(
      withdrawalTypedData(withdrawalJson.parse(withdrawal.message), withdrawal.operator),
    );

    const response = await approveWithdrawal(cookie, agent.id, withdrawal.id, signature);

    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({
      error: {
        code: "approval_too_late",
        message:
          "This Withdrawal bridges from other chains, and its bridges need more than the 3 minutes left before its deadline. Nothing moved. Build a new one.",
      },
    });
    expect((await current(cookie, agent.id, withdrawal.id)).status).toBe("awaiting_approval");
    expect(chains[arbitrum]?.runs).toEqual([]);
  });
});

describe("running a cross-chain Withdrawal", () => {
  test("runs every bridge at once, then pays the recipient once they fill", async () => {
    const { chains, across, wallet, cookie, agent } = await agentHolding({
      [arbitrum]: 2_000_000n,
      [arc]: 2_000_000n,
    });
    const recipient = newWallet().address;
    const { withdrawal } = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient,
    });
    await approve(wallet, cookie, agent.id, withdrawal);

    const bridging = await runUntil(cookie, agent.id, withdrawal.id, (seen) =>
      bridges(seen).every((transfer) => transfer.status === "bridging"),
    );

    expect(bridging).toMatchObject({ status: "processing", transfersEnded: 0 });
    expect(final(bridging)?.status).toBe("pending");
    expect(chains[arbitrum]?.deposits).toEqual([
      expect.objectContaining({
        account: agent.receivingAddress,
        destinationChainId: base,
        inputAmount: 2_000_000n,
      }),
    ]);
    expect(chains[arc]?.deposits).toHaveLength(1);
    expect(chains[base]?.runs).toEqual([]);

    for (const deposit of across.deposits()) {
      across.fill(deposit);
    }
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );

    expect(completed).toMatchObject({ transfersEnded: 3, transfersDelivered: 3 });
    expect(completed.transfers.map((transfer) => transfer.status)).toEqual([
      "delivered",
      "delivered",
      "delivered",
    ]);
    expect(chains[base]?.balanceOf(recipient)).toBe(3_980_000n);
    expect(chains[base]?.balanceOf(agent.receivingAddress)).toBe(0n);
    expect(chains[arbitrum]?.balanceOf(agent.receivingAddress)).toBe(0n);
  });

  test("swaps what arrived with a fresh quote under the signed minimum price (scenario 3)", async () => {
    const { chains, api, across, wallet, cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 1_000_000n,
    });
    const recipient = newWallet().address;
    const { withdrawal } = await build(cookie, agent.id, { chainId: base, token: eth, recipient });
    await approve(wallet, cookie, agent.id, withdrawal);
    await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => bridges(seen)[0]?.status === "bridging",
    );

    for (const deposit of across.deposits()) {
      across.fill(deposit);
    }
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );

    expect(completed.transfers.map((transfer) => transfer.status)).toEqual([
      "delivered",
      "delivered",
    ]);
    expect(api.quotes.at(-1)).toMatchObject({
      tokenInChainId: base,
      amount: "1995000",
      decisionOrigin: "autonomous",
    });
    expect(chains[base]?.nativeBalanceOf(recipient)).toBe(
      (1_995_000n * api.outputPerWholeInput) / 1_000_000n,
    );
    expect(chains[base]?.balanceOf(agent.receivingAddress)).toBe(0n);
  });

  test("bridges USDC from Arbitrum and USDG from Robinhood into Base, then swaps all of it to ETH (scenario 4)", async () => {
    const { chains, api, across, wallet, cookie, agent } = await agentHolding(
      { [arbitrum]: 1_500_000n, [base]: 1_000_000n, [robinhood]: 1_200_000n },
      [base, arbitrum, robinhood],
    );
    const recipient = newWallet().address;

    const built = await build(cookie, agent.id, { chainId: base, token: eth, recipient });

    expect(built.status).toBe(201);
    expect(built.withdrawal.message.transfers).toEqual([
      expect.objectContaining({
        chainId: String(arbitrum),
        kind: 0,
        token: usdc.arbitrum,
        maxAmount: "1500000",
      }),
      expect.objectContaining({
        chainId: String(robinhood),
        kind: 0,
        token: usdgRobinhood,
        maxAmount: "1200000",
      }),
      expect.objectContaining({ chainId: String(base), kind: 2, maxAmount: "3686500" }),
    ]);
    expect(api.quotes).toContainEqual(
      expect.objectContaining({
        tokenInChainId: robinhood,
        tokenOutChainId: base,
        tokenIn: usdgRobinhood,
        tokenOut: usdc.base,
        swapper: agent.receivingAddress,
        recipient: agent.receivingAddress,
      }),
    );

    await approve(wallet, cookie, agent.id, built.withdrawal);
    await runUntil(cookie, agent.id, built.withdrawal.id, (seen) =>
      bridges(seen).every((transfer) => transfer.status === "bridging"),
    );
    for (const deposit of across.deposits()) {
      across.fill(deposit);
    }
    const completed = await runUntil(
      cookie,
      agent.id,
      built.withdrawal.id,
      (seen) => seen.status === "completed",
    );

    expect(completed).toMatchObject({ transfersEnded: 3, transfersDelivered: 3 });
    expect(chains[robinhood]?.deposits).toEqual([
      expect.objectContaining({
        account: agent.receivingAddress,
        destinationChainId: base,
        inputAmount: 1_200_000n,
      }),
    ]);
    expect(chains[base]?.nativeBalanceOf(recipient)).toBe(
      (3_686_500n * api.outputPerWholeInput) / 1_000_000n,
    );
    expect(chains[robinhood]?.balanceOf(agent.receivingAddress)).toBe(0n);
    expect(chains[arbitrum]?.balanceOf(agent.receivingAddress)).toBe(0n);
    expect(chains[base]?.balanceOf(agent.receivingAddress)).toBe(0n);
  });

  test("runs the final Transfer near the deadline, and a late fill stays with the Agent", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { chains, across, wallet, cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 1_000_000n,
    });
    const recipient = newWallet().address;
    const { withdrawal } = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient,
    });
    await approve(wallet, cookie, agent.id, withdrawal);
    await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => bridges(seen)[0]?.status === "bridging",
    );
    vi.setSystemTime(new Date("2026-12-06T10:26:00Z"));
    await runDurableObjectAlarm(env.WITHDRAWAL_RUN.getByName(withdrawal.id));
    const waiting = await current(cookie, agent.id, withdrawal.id);
    expect(final(waiting)?.status).toBe("pending");

    vi.setSystemTime(new Date("2026-12-06T10:27:01Z"));
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );

    expect(completed).toMatchObject({ transfersDelivered: 1 });
    expect(completed.transfers.map((transfer) => transfer.status)).toEqual([
      "bridging",
      "delivered",
    ]);
    expect(chains[base]?.balanceOf(recipient)).toBe(1_000_000n);

    const [deposit] = across.deposits();
    if (deposit) {
      across.fill(deposit);
    }
    const late = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => bridges(seen)[0]?.status === "delivered",
    );

    expect(late).toMatchObject({ status: "completed", transfersDelivered: 1 });
    expect(chains[base]?.balanceOf(agent.receivingAddress)).toBe(995_000n);
    expect(chains[base]?.balanceOf(recipient)).toBe(1_000_000n);
  });

  test("shows a refunded bridge, and the final Transfer pays what the destination chain holds", async () => {
    const { chains, across, wallet, cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 1_000_000n,
    });
    const recipient = newWallet().address;
    const { withdrawal } = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient,
    });
    await approve(wallet, cookie, agent.id, withdrawal);
    await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => bridges(seen)[0]?.status === "bridging",
    );

    const [deposit] = across.deposits();
    if (deposit) {
      across.refund(deposit);
    }
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );

    expect(completed).toMatchObject({ transfersEnded: 2, transfersDelivered: 1 });
    expect(completed.transfers.map((transfer) => transfer.status)).toEqual([
      "refunded",
      "delivered",
    ]);
    expect(chains[base]?.balanceOf(recipient)).toBe(1_000_000n);
    expect(chains[arbitrum]?.balanceOf(agent.receivingAddress)).toBe(1_000_000n);
  });

  test("fails a bridge that never started before the final Transfer ran, and keeps its funds", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { chains, wallet, cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 1_000_000n,
    });
    const arbitrumChain = chains[arbitrum];
    if (arbitrumChain) {
      arbitrumChain.revertingRuns = 1000;
    }
    const recipient = newWallet().address;
    const { withdrawal } = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient,
    });
    await approve(wallet, cookie, agent.id, withdrawal);
    await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => bridges(seen)[0]?.status === "failed",
    );

    vi.setSystemTime(new Date("2026-12-06T10:27:01Z"));
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );

    expect(completed).toMatchObject({ transfersDelivered: 1 });
    expect(bridges(completed)[0]).toMatchObject({
      status: "failed",
      error: "The final Transfer ran before this bridge started.",
    });
    expect(chains[base]?.balanceOf(recipient)).toBe(1_000_000n);
    expect(chains[arbitrum]?.balanceOf(agent.receivingAddress)).toBe(1_000_000n);
  });

  test("keeps following a sent bridge while its chain can't be read, and doesn't fail it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { chains, across, wallet, cookie, agent } = await agentHolding({
      [base]: 1_000_000n,
      [arbitrum]: 1_000_000n,
    });
    const source = chains[arbitrum];
    if (!source) {
      throw new Error("No fake Arbitrum");
    }
    source.holdReceipts = true;
    const recipient = newWallet().address;
    const { withdrawal } = await build(cookie, agent.id, {
      chainId: base,
      token: usdc.base,
      recipient,
    });
    await approve(wallet, cookie, agent.id, withdrawal);
    await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => bridges(seen)[0]?.status === "submitted",
    );
    source.unreachable = true;
    vi.setSystemTime(new Date("2026-12-06T10:27:01Z"));
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );

    vi.setSystemTime(new Date("2026-12-06T10:35:00Z"));
    await runDurableObjectAlarm(env.WITHDRAWAL_RUN.getByName(withdrawal.id));

    expect(bridges(await current(cookie, agent.id, withdrawal.id))[0]?.status).toBe("submitted");
    expect(completed).toMatchObject({ transfersDelivered: 1 });
    source.unreachable = false;
    source.holdReceipts = false;
    const [deposit] = across.deposits();
    if (deposit) {
      across.fill(deposit);
    }
    const late = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => bridges(seen)[0]?.status === "delivered",
    );
    expect(late).toMatchObject({ status: "completed", transfersDelivered: 1 });
    expect(chains[base]?.balanceOf(agent.receivingAddress)).toBe(995_000n);
  });
});
