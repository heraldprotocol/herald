import { setupMessages } from "@hrld/core/account-setup";
import { withdrawalTypedData } from "@hrld/core/withdrawals";
import { Result, TaggedError } from "better-result";
import type { Hex } from "viem";
import { fixtures } from "@/lib/fixtures";
import { fixtureMode } from "@/lib/flags";
import {
  approveWithdrawal,
  buildPlannedWithdrawal,
  checkAgentName,
  createAgent,
  createApiKey,
  deployReceivingAddress,
  fetchAgents,
  fetchApiKeys,
  fetchBalances,
  fetchChainSetups,
  fetchPaymentTotals,
  fetchPayments,
  fetchPaymentsPage,
  fetchSession,
  fetchWithdrawals,
  quotePlannedWithdrawal,
  requestSetup,
  revokeApiKey,
  signOut,
  submitSetup,
} from "@/lib/relayer";
import type {
  ChainStatus,
  PaymentRange,
  PaymentScope,
  RelayerError,
  WithdrawalPlan,
  WithdrawalView,
} from "@/lib/relayer";

export const api = {
  session: () => (fixtureMode ? fixtures.session() : fetchSession()),
  signOut: () => (fixtureMode ? Promise.resolve(Result.ok(undefined)) : signOut()),
  agents: () => (fixtureMode ? fixtures.agents() : fetchAgents()),
  checkName: (label: string, signal: AbortSignal) =>
    fixtureMode ? fixtures.checkName(label) : checkAgentName(label, signal),
  createAgent: (input: { label: string }) =>
    fixtureMode ? fixtures.createAgent(input.label) : createAgent(input),
  balances: (agentId: string) =>
    fixtureMode ? fixtures.balances(agentId) : fetchBalances(agentId),
  payments: (agentId: string) =>
    fixtureMode ? fixtures.payments(agentId) : fetchPayments(agentId),
  paymentsPage: (scope: PaymentScope, range: PaymentRange, cursor: string | undefined) =>
    fixtureMode
      ? fixtures.paymentsPage(scope, range, cursor)
      : fetchPaymentsPage(scope, range, cursor),
  paymentTotals: (scope: PaymentScope, range: PaymentRange) =>
    fixtureMode ? fixtures.paymentTotals(scope, range) : fetchPaymentTotals(scope, range),
  chainSetups: (agentId: string) =>
    fixtureMode ? fixtures.chainSetups(agentId) : fetchChainSetups(agentId),
  withdrawals: (agentId: string) =>
    fixtureMode ? fixtures.withdrawals(agentId) : fetchWithdrawals(agentId),
  build: (agentId: string, plan: WithdrawalPlan) =>
    fixtureMode ? fixtures.build(agentId, plan) : buildPlannedWithdrawal(agentId, plan),
  quote: (agentId: string, plan: WithdrawalPlan, signal: AbortSignal) =>
    fixtureMode ? fixtures.quote(agentId, plan) : quotePlannedWithdrawal(agentId, plan, signal),
  apiKeys: () => (fixtureMode ? fixtures.apiKeys() : fetchApiKeys()),
  createApiKey: (name: string) => (fixtureMode ? fixtures.createApiKey(name) : createApiKey(name)),
  revokeApiKey: (id: string) => (fixtureMode ? fixtures.revokeApiKey(id) : revokeApiKey(id)),
};

export class WalletDeclinedError extends TaggedError("WalletDeclinedError")<{
  message: string;
}> {}

export class SetupFailedError extends TaggedError("SetupFailedError")<{
  message: string;
}> {}

export type FlowError = RelayerError | WalletDeclinedError | SetupFailedError;

export type SetupTypedData = ReturnType<typeof setupMessages>[number]["typedData"];

export type SetupProgress = (step: "deploy" | "switch" | 1 | 2 | 3 | "submit") => void;

const pollMs = 3000;

const giveUpAfterMs = 5 * 60_000;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function untilChain(
  agentId: string,
  chainId: number,
  reached: (status: ChainStatus) => boolean,
  stalled: string,
): Promise<Result<void, SetupFailedError>> {
  const giveUpAt = Date.now() + giveUpAfterMs;
  while (Date.now() < giveUpAt) {
    await pause(pollMs);
    const chains = await api.chainSetups(agentId);
    const chain = chains.isOk() ? chains.value.find((each) => each.chainId === chainId) : undefined;
    if (chain && reached(chain.status)) {
      return Result.ok(undefined);
    }
    if (chain?.error) {
      return Result.err(new SetupFailedError({ message: chain.error }));
    }
  }
  return Result.err(new SetupFailedError({ message: stalled }));
}

function deployed(status: ChainStatus): boolean {
  return status === "deployed" || status === "set_up";
}

function setUp(status: ChainStatus): boolean {
  return status === "set_up";
}

function stalledMessage(what: string): string {
  return `Herald hasn’t seen ${what} after 5 minutes. It may still go through. Try again to continue from where it stopped.`;
}

export async function setUpChain(
  agentId: string,
  chainId: number,
  wallet: {
    switchChain: (chainId: number) => Promise<object>;
    sign: (typedData: SetupTypedData) => Promise<Hex>;
  },
  progress: SetupProgress,
): Promise<Result<void, FlowError>> {
  if (fixtureMode) {
    const status = (await fixtures.chainSetups(agentId)).unwrapOr([]);
    const current = status.find((chain) => chain.chainId === chainId);
    if (current?.status === "not_deployed") {
      progress("deploy");
      await fixtures.deploy(agentId, chainId);
      const mined = await untilChain(
        agentId,
        chainId,
        deployed,
        stalledMessage(`your Address deployed on ${current.name}`),
      );
      if (mined.isErr()) {
        return mined;
      }
    }
    progress("switch");
    await fixtures.signature();
    for (const step of [1, 2, 3] as const) {
      progress(step);
      await fixtures.signature();
    }
    progress("submit");
    await fixtures.setUp(agentId, chainId);
    return untilChain(
      agentId,
      chainId,
      setUp,
      stalledMessage(`the setup finish on ${current?.name ?? "this chain"}`),
    );
  }
  return Result.gen(async function* () {
    const chains = yield* Result.await(fetchChainSetups(agentId));
    const before = chains.find((chain) => chain.chainId === chainId);
    if (before?.status === "not_deployed") {
      progress("deploy");
      const sent = yield* Result.await(deployReceivingAddress(agentId, chainId));
      if (!deployed(sent.status)) {
        yield* Result.await(
          untilChain(
            agentId,
            chainId,
            deployed,
            stalledMessage(`your Address deployed on ${sent.name}`),
          ),
        );
      }
    }
    const requested = yield* Result.await(requestSetup(agentId, chainId));
    if (requested.chain.status === "set_up") {
      return Result.ok(undefined);
    }
    progress("switch");
    yield* Result.await(
      Result.tryPromise({
        try: () => wallet.switchChain(chainId),
        catch: () =>
          new WalletDeclinedError({
            message: `The wallet didn’t switch to ${requested.chain.name}. Nothing was signed.`,
          }),
      }),
    );
    const signatures: Array<Hex> = [];
    for (const { step, typedData } of setupMessages(requested.setup)) {
      progress(step);
      signatures.push(
        yield* Result.await(
          Result.tryPromise({
            try: () => wallet.sign(typedData),
            catch: () =>
              new WalletDeclinedError({
                message: `The wallet didn’t sign setup message ${step} of 3. Press Withdraw again to continue from here.`,
              }),
          }),
        ),
      );
    }
    progress("submit");
    const sent = yield* Result.await(
      submitSetup(agentId, chainId, {
        nonce: requested.setup.nonce,
        deadline: requested.setup.deadline,
        signatures,
      }),
    );
    if (setUp(sent.status)) {
      return Result.ok(undefined);
    }
    return untilChain(
      agentId,
      chainId,
      setUp,
      stalledMessage(`the setup finish on ${requested.chain.name}`),
    );
  });
}

export async function approve(
  agentId: string,
  withdrawal: WithdrawalView,
  sign: (typedData: ReturnType<typeof withdrawalTypedData>) => Promise<Hex>,
): Promise<Result<WithdrawalView, FlowError>> {
  if (fixtureMode) {
    await fixtures.signature();
    return fixtures.approve(agentId, withdrawal.id);
  }
  return Result.gen(async function* () {
    const signature = yield* Result.await(
      Result.tryPromise({
        try: () => sign(withdrawalTypedData(withdrawal.message, withdrawal.operator)),
        catch: () =>
          new WalletDeclinedError({
            message: "The wallet didn’t sign the Approval. Nothing moved. Try again.",
          }),
      }),
    );
    return approveWithdrawal(agentId, withdrawal.id, signature);
  });
}
