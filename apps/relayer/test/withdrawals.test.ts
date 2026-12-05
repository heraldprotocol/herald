import { withdrawalJson, withdrawalTypedData } from "@hrld/core/withdrawals";
import type { WithdrawalJson } from "@hrld/core/withdrawals";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { PrivateKeyAccount } from "viem/accounts";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { fakeChains, operator, relayer } from "./fake-chain.ts";
import type { FakeChain } from "./fake-chain.ts";
import {
  approveWithdrawal,
  balances,
  buildWithdrawal,
  createAgent,
  getWithdrawal,
  listWithdrawals,
  newLabel,
  newWallet,
  signedInCookie,
} from "./fixtures.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type AgentBody = { agent: { id: string; receivingAddress: `0x${string}` } };

type WithdrawalBody = {
  withdrawal: {
    id: string;
    status: string;
    transfersEnded: number;
    endedAt: string | null;
    operator: `0x${string}`;
    message: WithdrawalJson;
    transfers: Array<{
      status: string;
      attempts: number;
      amount: string | null;
      transactionHash: string | null;
      error: string | null;
    }>;
  };
};

const baseSepolia = 84_532;

const usdcBaseSepolia = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

async function newAgent(wallet: PrivateKeyAccount = newWallet()) {
  const cookie = await signedInCookie(wallet);
  const { agent }: AgentBody = await (await createAgent(cookie, { label: newLabel() })).json();
  return { cookie, agent, wallet };
}

async function fundedAgent(amount: bigint = 1_000_000n) {
  const chains = fakeChains();
  const { cookie, agent, wallet } = await newAgent();
  chains[baseSepolia].setUpDirectly(wallet.address, 0);
  chains[baseSepolia].fund(agent.receivingAddress, amount);
  return { cookie, agent, wallet, chain: chains[baseSepolia] };
}

function directWithdrawal(recipient: string) {
  return { chainId: baseSepolia, token: usdcBaseSepolia, recipient };
}

describe("an Agent's balance per chain", () => {
  test("is read from each chain, including funds paid before the account was deployed", async () => {
    const chains = fakeChains();
    const { cookie, agent } = await newAgent();
    chains[baseSepolia].fund(agent.receivingAddress, 1_250_000n);

    const response = await balances(cookie, agent.id);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      balances: [
        {
          chainId: baseSepolia,
          name: "Base Sepolia",
          environment: "testnet",
          token: { address: usdcBaseSepolia, symbol: "USDC", decimals: 6 },
          amount: "1250000",
        },
        expect.objectContaining({ chainId: 421_614, amount: "0" }),
        expect.objectContaining({ chainId: 5_042_002, amount: "0" }),
      ],
    });
  });

  test("is null on a chain Herald can't read, and the other chains still answer", async () => {
    const chains = fakeChains();
    const { cookie, agent } = await newAgent();
    chains[baseSepolia].fund(agent.receivingAddress, 1_000_000n);
    chains[421_614].unreachable = true;

    const response = await balances(cookie, agent.id);

    const body: { balances: Array<{ chainId: number; amount: string | null }> } =
      await response.json();
    expect(body.balances.map(({ chainId, amount }) => [chainId, amount])).toEqual([
      [baseSepolia, "1000000"],
      [421_614, null],
      [5_042_002, "0"],
    ]);
  });

  test("is only shown to the Agent's Provider", async () => {
    fakeChains();
    const { agent } = await newAgent();
    const stranger = await signedInCookie();

    const response = await balances(stranger, agent.id);

    expect(response.status).toBe(404);
  });
});

describe("building a Withdrawal", () => {
  test("withdraws the whole balance on one chain with one TRANSFER, valid for 30 minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { cookie, agent } = await fundedAgent(1_250_000n);
    const recipient = newWallet().address;

    const response = await buildWithdrawal(cookie, agent.id, directWithdrawal(recipient));

    expect(response.status).toBe(201);
    const { withdrawal }: WithdrawalBody = await response.json();
    expect(withdrawal).toMatchObject({
      id: expect.any(String),
      status: "awaiting_approval",
      transfersEnded: 0,
      operator,
      message: {
        account: agent.receivingAddress,
        nonce: expect.stringMatching(/^\d+$/),
        deadline: "1796553000",
        destinationChainId: "84532",
        destinationToken: usdcBaseSepolia,
        recipient,
        transfers: [
          {
            chainId: "84532",
            kind: 1,
            token: usdcBaseSepolia,
            maxAmount: "1250000",
            minPrice: "0",
          },
        ],
      },
      transfers: [
        {
          index: 0,
          chainId: baseSepolia,
          chainName: "Base Sepolia",
          kind: "TRANSFER",
          token: { address: usdcBaseSepolia, symbol: "USDC", decimals: 6 },
          maxAmount: "1250000",
          status: "pending",
          attempts: 0,
          amount: null,
          transactionHash: null,
        },
      ],
    });
  });

  test("gives every Withdrawal its own nonce", async () => {
    const { cookie, agent } = await fundedAgent();
    const recipient = newWallet().address;

    const first: WithdrawalBody = await (
      await buildWithdrawal(cookie, agent.id, directWithdrawal(recipient))
    ).json();
    const second: WithdrawalBody = await (
      await buildWithdrawal(cookie, agent.id, directWithdrawal(recipient))
    ).json();

    expect(first.withdrawal.message.nonce).not.toBe(second.withdrawal.message.nonce);
  });
});

describe("refusing to build a Withdrawal", () => {
  test("refuses a Transfer under $1", async () => {
    const { cookie, agent } = await fundedAgent(999_999n);

    const response = await buildWithdrawal(cookie, agent.id, directWithdrawal(newWallet().address));

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: {
        code: "below_minimum",
        message:
          "A Transfer must move at least $1.00, and the Agent holds 0.999999 USDC on Base Sepolia. Nothing was built.",
      },
    });
  });

  test("builds a Transfer of exactly $1", async () => {
    const { cookie, agent } = await fundedAgent(1_000_000n);

    const response = await buildWithdrawal(cookie, agent.id, directWithdrawal(newWallet().address));

    expect(response.status).toBe(201);
  });

  test("refuses the 11th Withdrawal of an Agent in 24 hours", async () => {
    const { cookie, agent } = await fundedAgent();
    const recipient = newWallet().address;
    const statuses: Array<number> = [];
    for (let built = 0; built < 10; built += 1) {
      statuses.push((await buildWithdrawal(cookie, agent.id, directWithdrawal(recipient))).status);
    }

    const eleventh = await buildWithdrawal(cookie, agent.id, directWithdrawal(recipient));

    expect(statuses).toEqual(Array(10).fill(201));
    expect(eleventh.status).toBe(429);
    expect(await eleventh.json()).toEqual({
      error: {
        code: "withdrawal_limit_reached",
        message:
          "This Agent has made 10 Withdrawals in the last 24 hours, the most allowed. Nothing was built. Try again later.",
      },
    });
  });

  test("counts Withdrawals per Agent, so another Agent can still withdraw", async () => {
    const { cookie, agent, wallet, chain } = await fundedAgent();
    const recipient = newWallet().address;
    for (let built = 0; built < 10; built += 1) {
      await buildWithdrawal(cookie, agent.id, directWithdrawal(recipient));
    }
    const { agent: second }: AgentBody = await (
      await createAgent(cookie, { label: newLabel() })
    ).json();
    chain.setUpDirectly(wallet.address, 1);
    chain.fund(second.receivingAddress, 1_000_000n);

    const response = await buildWithdrawal(cookie, second.id, directWithdrawal(recipient));

    expect(response.status).toBe(201);
  });

  test("allows Withdrawals again 24 hours later", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { cookie, agent } = await fundedAgent();
    const recipient = newWallet().address;
    for (let built = 0; built < 10; built += 1) {
      await buildWithdrawal(cookie, agent.id, directWithdrawal(recipient));
    }
    vi.setSystemTime(new Date("2026-12-07T10:00:01Z"));

    const response = await buildWithdrawal(cookie, agent.id, directWithdrawal(recipient));

    expect(response.status).toBe(201);
  });

  test("refuses a chain where the Receiving Address isn't set up", async () => {
    const chains = fakeChains();
    const { cookie, agent, wallet } = await newAgent();
    chains[baseSepolia].deployDirectly(wallet.address, 0);
    chains[baseSepolia].fund(agent.receivingAddress, 5_000_000n);

    const response = await buildWithdrawal(cookie, agent.id, directWithdrawal(newWallet().address));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "not_set_up" } });
  });

  test("refuses a chain outside the enabled Environments", async () => {
    const { cookie, agent } = await fundedAgent();

    const response = await buildWithdrawal(cookie, agent.id, {
      chainId: 8453,
      token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      recipient: newWallet().address,
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "chain_not_found" } });
  });

  test("refuses the zero address as recipient", async () => {
    const { cookie, agent } = await fundedAgent();

    const response = await buildWithdrawal(
      cookie,
      agent.id,
      directWithdrawal("0x0000000000000000000000000000000000000000"),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
  });

  test("refuses another Provider's Agent", async () => {
    const { agent } = await fundedAgent();
    const stranger = await signedInCookie();

    const response = await buildWithdrawal(
      stranger,
      agent.id,
      directWithdrawal(newWallet().address),
    );

    expect(response.status).toBe(404);
  });
});

async function agentsOnOneChain() {
  const chains = fakeChains();
  const chain = chains[baseSepolia];
  const [first, second, third] = await Promise.all([newAgent(), newAgent(), newAgent()]);
  for (const { agent, wallet } of [first, second, third]) {
    chain.setUpDirectly(wallet.address, 0);
    chain.fund(agent.receivingAddress, 1_000_000n);
  }
  return { chain, first, second, third };
}

async function approvedWithdrawal({ cookie, agent, wallet }: Awaited<ReturnType<typeof newAgent>>) {
  const withdrawal = await built(cookie, agent.id, newWallet().address);
  await approveWithdrawal(cookie, agent.id, withdrawal.id, await sign(wallet, withdrawal));
  return withdrawal;
}

function minedRuns(chain: FakeChain) {
  return chain.runs.map(({ relayerNonce, account, succeeded }) => ({
    nonce: relayerNonce - chain.firstRelayerNonce,
    account,
    succeeded,
  }));
}

async function built(cookie: string, agentId: string, recipient: string) {
  const response = await buildWithdrawal(cookie, agentId, directWithdrawal(recipient));
  const body: WithdrawalBody = await response.json();
  return body.withdrawal;
}

async function sign(wallet: PrivateKeyAccount, withdrawal: WithdrawalBody["withdrawal"]) {
  return wallet.signTypedData(
    withdrawalTypedData(withdrawalJson.parse(withdrawal.message), withdrawal.operator),
  );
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
  for (let step = 0; step < 50; step += 1) {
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

describe("approving a Withdrawal", () => {
  test("moves the whole balance to the recipient with one signature (scenario 1)", async () => {
    const { cookie, agent, wallet, chain } = await fundedAgent(1_000_000n);
    const recipient = newWallet().address;
    const withdrawal = await built(cookie, agent.id, recipient);
    chain.holdReceipts = true;

    const response = await approveWithdrawal(
      cookie,
      agent.id,
      withdrawal.id,
      await sign(wallet, withdrawal),
    );

    expect(response.status).toBe(202);
    const approved: WithdrawalBody = await response.json();
    expect(approved.withdrawal).toMatchObject({
      status: "processing",
      transfersEnded: 0,
      transfers: [{ status: "pending", attempts: 0 }],
    });
    const submitted = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.transfers[0]?.status === "submitted",
    );
    expect(submitted).toMatchObject({
      status: "processing",
      transfersEnded: 0,
      transfers: [
        { status: "submitted", attempts: 1, transactionHash: expect.stringMatching(/^0x/) },
      ],
    });
    chain.holdReceipts = false;
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );
    expect(completed).toMatchObject({
      status: "completed",
      transfersEnded: 1,
      transfers: [{ status: "delivered", attempts: 1, amount: "1000000", error: null }],
    });
    expect(chain.balanceOf(recipient)).toBe(1_000_000n);
    expect(chain.balanceOf(agent.receivingAddress)).toBe(0n);
    expect(chain.runs).toEqual([expect.objectContaining({ succeeded: true })]);
  });

  test("retries a failed Transfer until it's delivered", async () => {
    const { cookie, agent, wallet, chain } = await fundedAgent(2_000_000n);
    const recipient = newWallet().address;
    const withdrawal = await built(cookie, agent.id, recipient);
    chain.revertingRuns = 1;

    await approveWithdrawal(cookie, agent.id, withdrawal.id, await sign(wallet, withdrawal));

    const failed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.transfers[0]?.status === "failed",
    );
    expect(failed).toMatchObject({
      status: "processing",
      transfersEnded: 0,
      transfers: [{ status: "failed", attempts: 1, error: "The transaction reverted onchain." }],
    });
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );
    expect(completed.transfers).toEqual([
      expect.objectContaining({ status: "delivered", attempts: 2, amount: "2000000" }),
    ]);
    expect(chain.balanceOf(recipient)).toBe(2_000_000n);
    expect(chain.runs.map((run) => run.succeeded)).toEqual([false, true]);
  });

  test("fails the Withdrawal when the Transfer still fails at the deadline", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { cookie, agent, wallet, chain } = await fundedAgent(1_000_000n);
    const recipient = newWallet().address;
    const withdrawal = await built(cookie, agent.id, recipient);
    chain.revertingRuns = Number.POSITIVE_INFINITY;
    await approveWithdrawal(cookie, agent.id, withdrawal.id, await sign(wallet, withdrawal));
    await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.transfers[0]?.status === "failed",
    );

    vi.setSystemTime(new Date("2026-12-06T10:30:01Z"));
    const ended = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "failed",
    );

    expect(ended).toMatchObject({
      status: "failed",
      transfersEnded: 1,
      transfers: [{ status: "failed", error: "The transaction reverted onchain." }],
    });
    expect(chain.balanceOf(agent.receivingAddress)).toBe(1_000_000n);
    expect(chain.balanceOf(recipient)).toBe(0n);
  });

  test("retries a Transfer the Operator contract refuses, and delivers once funds arrive", async () => {
    const { cookie, agent, wallet, chain } = await fundedAgent(1_500_000n);
    const recipient = newWallet().address;
    const withdrawal = await built(cookie, agent.id, recipient);
    chain.setBalance(agent.receivingAddress, 0n);

    await approveWithdrawal(cookie, agent.id, withdrawal.id, await sign(wallet, withdrawal));

    const refused = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.transfers[0]?.status === "failed",
    );
    expect(refused.status).toBe("processing");
    expect(refused.transfers[0]?.error).toMatch(/^The Operator contract refused the Transfer: /);
    expect(chain.runs).toEqual([]);
    chain.fund(agent.receivingAddress, 1_200_000n);
    const completed = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "completed",
    );
    expect(completed.transfers).toEqual([
      expect.objectContaining({ status: "delivered", attempts: 2, amount: "1200000" }),
    ]);
    expect(chain.balanceOf(recipient)).toBe(1_200_000n);
  });

  test("fails a Transfer whose transaction never confirms after the deadline", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { cookie, agent, wallet, chain } = await fundedAgent();
    const withdrawal = await built(cookie, agent.id, newWallet().address);
    chain.holdReceipts = true;
    await approveWithdrawal(cookie, agent.id, withdrawal.id, await sign(wallet, withdrawal));
    await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.transfers[0]?.status === "submitted",
    );

    vi.setSystemTime(new Date("2026-12-06T10:32:01Z"));
    const ended = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.status === "failed",
    );

    expect(ended.transfers).toEqual([
      expect.objectContaining({
        status: "failed",
        error: "The transaction never confirmed before the deadline.",
      }),
    ]);
  });

  test("expires 30 minutes after it was built when nobody approves it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { cookie, agent, wallet, chain } = await fundedAgent();
    const withdrawal = await built(cookie, agent.id, newWallet().address);
    const signature = await sign(wallet, withdrawal);

    vi.setSystemTime(new Date("2026-12-06T10:30:01Z"));
    const expired = await runUntil(
      cookie,
      agent.id,
      withdrawal.id,
      (seen) => seen.endedAt !== null,
    );
    const approval = await approveWithdrawal(cookie, agent.id, withdrawal.id, signature);

    expect(expired).toMatchObject({ status: "expired", endedAt: "2026-12-06T10:30:01.000Z" });
    expect(expired.transfers).toEqual([expect.objectContaining({ status: "pending" })]);
    expect(approval.status).toBe(410);
    expect(await approval.json()).toMatchObject({ error: { code: "withdrawal_expired" } });
    expect(chain.runs).toEqual([]);
  });

  test("can still be approved at its deadline", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { cookie, agent, wallet } = await fundedAgent();
    const withdrawal = await built(cookie, agent.id, newWallet().address);
    vi.setSystemTime(new Date("2026-12-06T10:30:00Z"));

    const approval = await approveWithdrawal(
      cookie,
      agent.id,
      withdrawal.id,
      await sign(wallet, withdrawal),
    );

    expect(approval.status).toBe(202);
    await runUntil(cookie, agent.id, withdrawal.id, (seen) => seen.status === "completed");
  });

  test("refuses an Approval signed by another wallet", async () => {
    const { cookie, agent, chain } = await fundedAgent();
    const withdrawal = await built(cookie, agent.id, newWallet().address);

    const response = await approveWithdrawal(
      cookie,
      agent.id,
      withdrawal.id,
      await sign(newWallet(), withdrawal),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "wrong_signer" } });
    expect((await current(cookie, agent.id, withdrawal.id)).status).toBe("awaiting_approval");
    expect(chain.runs).toEqual([]);
  });

  test("refuses a signature over a Withdrawal with another recipient", async () => {
    const { cookie, agent, wallet, chain } = await fundedAgent();
    const withdrawal = await built(cookie, agent.id, newWallet().address);
    const tampered = {
      ...withdrawal,
      message: { ...withdrawal.message, recipient: newWallet().address },
    };

    const response = await approveWithdrawal(
      cookie,
      agent.id,
      withdrawal.id,
      await sign(wallet, tampered),
    );

    expect(response.status).toBe(403);
    expect(chain.runs).toEqual([]);
  });

  test("refuses a second Approval", async () => {
    const { cookie, agent, wallet } = await fundedAgent();
    const withdrawal = await built(cookie, agent.id, newWallet().address);
    const signature = await sign(wallet, withdrawal);
    await approveWithdrawal(cookie, agent.id, withdrawal.id, signature);

    const again = await approveWithdrawal(cookie, agent.id, withdrawal.id, signature);

    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: { code: "already_approved" } });
    await runUntil(cookie, agent.id, withdrawal.id, (seen) => seen.status === "completed");
  });
});

describe("a Withdrawal behind an unconfirmed Relayer transaction on its chain", () => {
  test("rebroadcasts the dropped transaction, and both Withdrawals are delivered", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { chain, first, second } = await agentsOnOneChain();
    chain.droppingSends = 1;
    const dropped = await approvedWithdrawal(first);
    await runUntil(
      first.cookie,
      first.agent.id,
      dropped.id,
      (seen) => seen.transfers[0]?.status === "submitted",
    );

    vi.setSystemTime(new Date("2026-12-06T10:01:01Z"));
    const next = await approvedWithdrawal(second);

    await runUntil(second.cookie, second.agent.id, next.id, (seen) => seen.status === "completed");
    await runUntil(first.cookie, first.agent.id, dropped.id, (seen) => seen.status === "completed");
    expect(chain.rejectedNonces).toEqual([]);
    expect(minedRuns(chain)).toEqual([
      { nonce: 0, account: first.agent.receivingAddress, succeeded: true },
      { nonce: 1, account: second.agent.receivingAddress, succeeded: true },
    ]);
  });

  test("fills the gap with the next transaction when the rebroadcast is dropped too", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { chain, first, second } = await agentsOnOneChain();
    chain.droppingSends = 2;
    const dropped = await approvedWithdrawal(first);
    await runUntil(
      first.cookie,
      first.agent.id,
      dropped.id,
      (seen) => seen.transfers[0]?.status === "submitted",
    );

    vi.setSystemTime(new Date("2026-12-06T10:01:01Z"));
    const next = await approvedWithdrawal(second);

    await runUntil(second.cookie, second.agent.id, next.id, (seen) => seen.status === "completed");
    expect(chain.rejectedNonces).toEqual([]);
    expect(minedRuns(chain)).toEqual([
      { nonce: 0, account: second.agent.receivingAddress, succeeded: true },
    ]);
  });

  test("waits 60 seconds before rebroadcasting a transaction the chain doesn't know", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { chain, first, second, third } = await agentsOnOneChain();
    chain.droppingSends = 1;
    const dropped = await approvedWithdrawal(first);
    await runUntil(
      first.cookie,
      first.agent.id,
      dropped.id,
      (seen) => seen.transfers[0]?.status === "submitted",
    );
    vi.setSystemTime(new Date("2026-12-06T10:00:30Z"));
    const queued = await approvedWithdrawal(second);
    await runUntil(
      second.cookie,
      second.agent.id,
      queued.id,
      (seen) => seen.transfers[0]?.status === "submitted",
    );

    expect(minedRuns(chain)).toEqual([]);
    vi.setSystemTime(new Date("2026-12-06T10:01:01Z"));
    const last = await approvedWithdrawal(third);
    await runUntil(third.cookie, third.agent.id, last.id, (seen) => seen.status === "completed");
    expect(chain.rejectedNonces).toEqual([]);
    expect(minedRuns(chain)).toEqual([
      { nonce: 0, account: first.agent.receivingAddress, succeeded: true },
      { nonce: 1, account: second.agent.receivingAddress, succeeded: true },
      { nonce: 2, account: third.agent.receivingAddress, succeeded: true },
    ]);
  });

  test("leaves a slow transaction the chain still knows alone, and sends the next one after it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { chain, first, second } = await agentsOnOneChain();
    chain.holdTransactions = true;
    const slow = await approvedWithdrawal(first);
    await runUntil(
      first.cookie,
      first.agent.id,
      slow.id,
      (seen) => seen.transfers[0]?.status === "submitted",
    );

    vi.setSystemTime(new Date("2026-12-06T10:01:01Z"));
    const next = await approvedWithdrawal(second);
    await runUntil(
      second.cookie,
      second.agent.id,
      next.id,
      (seen) => seen.transfers[0]?.status === "submitted",
    );
    await chain.mineHeldTransactions();

    await runUntil(first.cookie, first.agent.id, slow.id, (seen) => seen.status === "completed");
    await runUntil(second.cookie, second.agent.id, next.id, (seen) => seen.status === "completed");
    expect(chain.rejectedNonces).toEqual([]);
    expect(minedRuns(chain)).toEqual([
      { nonce: 0, account: first.agent.receivingAddress, succeeded: true },
      { nonce: 1, account: second.agent.receivingAddress, succeeded: true },
    ]);
  });

  test("fills a gap it has no record of, such as one left from before records were kept", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const { chain, first, second } = await agentsOnOneChain();
    await runInDurableObject(
      env.RELAYER_CHAIN.getByName(String(baseSepolia)),
      async (_instance, state) => {
        await state.storage.put(`nonce:${relayer}`, chain.firstRelayerNonce + 1);
      },
    );
    const stuck = await approvedWithdrawal(first);
    await runUntil(
      first.cookie,
      first.agent.id,
      stuck.id,
      (seen) => seen.transfers[0]?.status === "submitted",
    );
    expect(minedRuns(chain)).toEqual([]);

    vi.setSystemTime(new Date("2026-12-06T10:01:01Z"));
    const next = await approvedWithdrawal(second);

    await runUntil(second.cookie, second.agent.id, next.id, (seen) => seen.status === "completed");
    await runUntil(first.cookie, first.agent.id, stuck.id, (seen) => seen.status === "completed");
    expect(chain.rejectedNonces).toEqual([]);
    expect(minedRuns(chain)).toEqual([
      { nonce: 0, account: second.agent.receivingAddress, succeeded: true },
      { nonce: 1, account: first.agent.receivingAddress, succeeded: true },
    ]);
  });
});

describe("withdrawing part of a Balance", () => {
  test("moves exactly the amount asked for, and the rest stays with the Agent", async () => {
    const { cookie, agent, wallet, chain } = await fundedAgent(5_000_000n);
    const recipient = newWallet().address;

    const response = await buildWithdrawal(cookie, agent.id, {
      ...directWithdrawal(recipient),
      amount: "2.50",
    });

    expect(response.status).toBe(201);
    const { withdrawal }: WithdrawalBody = await response.json();
    expect(withdrawal.message.transfers).toEqual([
      expect.objectContaining({ kind: 1, maxAmount: "2500000" }),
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
    expect(chain.balanceOf(recipient)).toBe(2_500_000n);
    expect(chain.balanceOf(agent.receivingAddress)).toBe(2_500_000n);
  });

  test("refuses more than the chain holds, and stores no Withdrawal", async () => {
    const { cookie, agent } = await fundedAgent(5_000_000n);

    const response = await buildWithdrawal(cookie, agent.id, {
      ...directWithdrawal(newWallet().address),
      amount: "5.000001",
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: {
        code: "amount_too_large",
        message:
          "The Agent holds 5 USDC on Base Sepolia, less than the 5.000001 USDC asked for. Nothing was built.",
      },
    });
    const listed: { withdrawals: Array<unknown> } = await (
      await listWithdrawals(cookie, agent.id)
    ).json();
    expect(listed.withdrawals).toEqual([]);
  });

  test("counts no refused amount toward the 10 Withdrawals a day", async () => {
    const { cookie, agent } = await fundedAgent(5_000_000n);
    const recipient = newWallet().address;
    const statuses: Array<number> = [];
    for (let built = 0; built < 9; built += 1) {
      statuses.push((await buildWithdrawal(cookie, agent.id, directWithdrawal(recipient))).status);
    }
    for (const amount of ["0.50", "6"]) {
      statuses.push(
        (await buildWithdrawal(cookie, agent.id, { ...directWithdrawal(recipient), amount }))
          .status,
      );
    }

    const tenth = await buildWithdrawal(cookie, agent.id, {
      ...directWithdrawal(recipient),
      amount: "2.50",
    });
    const eleventh = await buildWithdrawal(cookie, agent.id, {
      ...directWithdrawal(recipient),
      amount: "2.50",
    });

    expect(statuses).toEqual([...Array(9).fill(201), 422, 422]);
    expect([tenth.status, eleventh.status]).toEqual([201, 429]);
  });

  test("refuses more than the chain holds when the chain holds under $1", async () => {
    const { cookie, agent } = await fundedAgent(400_000n);

    const response = await buildWithdrawal(cookie, agent.id, {
      ...directWithdrawal(newWallet().address),
      amount: "1",
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "amount_too_large" } });
  });

  test("refuses an amount under $1, and stores no Withdrawal", async () => {
    const { cookie, agent } = await fundedAgent(5_000_000n);

    const response = await buildWithdrawal(cookie, agent.id, {
      ...directWithdrawal(newWallet().address),
      amount: "0.999999",
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: {
        code: "below_minimum",
        message:
          "A Transfer must move at least $1.00, and 0.999999 USDC was asked for on Base Sepolia. Nothing was built.",
      },
    });
    const listed: { withdrawals: Array<unknown> } = await (
      await listWithdrawals(cookie, agent.id)
    ).json();
    expect(listed.withdrawals).toEqual([]);
  });

  test("builds an amount of exactly $1, and an amount of everything the chain holds", async () => {
    const { cookie, agent } = await fundedAgent(2_000_000n);
    const recipient = newWallet().address;

    const least = await buildWithdrawal(cookie, agent.id, {
      ...directWithdrawal(recipient),
      amount: "1.00",
    });
    const all = await buildWithdrawal(cookie, agent.id, {
      ...directWithdrawal(recipient),
      amount: "2",
    });

    const built = await Promise.all(
      [least, all].map(async (response) => {
        const { withdrawal }: WithdrawalBody = await response.json();
        return [response.status, withdrawal.message.transfers[0]?.maxAmount];
      }),
    );
    expect(built).toEqual([
      [201, "1000000"],
      [201, "2000000"],
    ]);
  });

  test.each([["2.5000001"], ["-1"], ["1e6"], [""], ["2."], [2.5]])(
    "refuses the amount %j as an invalid request",
    async (amount) => {
      const { cookie, agent } = await fundedAgent(5_000_000n);

      const response = await buildWithdrawal(cookie, agent.id, {
        ...directWithdrawal(newWallet().address),
        amount,
      });

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
    },
  );
});

describe("listing an Agent's Withdrawals", () => {
  test("shows them newest first with their statuses", async () => {
    const { cookie, agent } = await fundedAgent();
    const first = await built(cookie, agent.id, newWallet().address);
    const second = await built(cookie, agent.id, newWallet().address);

    const response = await listWithdrawals(cookie, agent.id);

    expect(response.status).toBe(200);
    const body: { withdrawals: Array<WithdrawalBody["withdrawal"]> } = await response.json();
    expect(body.withdrawals.map(({ id, status }) => [id, status])).toEqual([
      [second.id, "awaiting_approval"],
      [first.id, "awaiting_approval"],
    ]);
  });
});
