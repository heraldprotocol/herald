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
  fetchPayments,
  fetchSession,
  fetchWithdrawals,
  requestSetup,
  revokeApiKey,
  signOut,
  submitSetup,
} from "@/lib/relayer";
import type { RelayerError, WithdrawalPlan, WithdrawalView } from "@/lib/relayer";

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
  chainSetups: (agentId: string) =>
    fixtureMode ? fixtures.chainSetups(agentId) : fetchChainSetups(agentId),
  withdrawals: (agentId: string) =>
    fixtureMode ? fixtures.withdrawals(agentId) : fetchWithdrawals(agentId),
  build: (agentId: string, plan: WithdrawalPlan) =>
    fixtureMode ? fixtures.build(agentId, plan) : buildPlannedWithdrawal(agentId, plan),
  apiKeys: () => (fixtureMode ? fixtures.apiKeys() : fetchApiKeys()),
  createApiKey: (name: string) => (fixtureMode ? fixtures.createApiKey(name) : createApiKey(name)),
  revokeApiKey: (id: string) => (fixtureMode ? fixtures.revokeApiKey(id) : revokeApiKey(id)),
};

export class WalletDeclinedError extends TaggedError("WalletDeclinedError")<{
  message: string;
}> {}

export type FlowError = RelayerError | WalletDeclinedError;

export type SetupTypedData = ReturnType<typeof setupMessages>[number]["typedData"];

export type SetupProgress = (step: "deploy" | "switch" | 1 | 2 | 3 | "submit") => void;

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
    const current = status.find((chain) => chain.chainId === chainId)?.status;
    if (current === "not_deployed") {
      progress("deploy");
      await fixtures.deploy(agentId, chainId);
    }
    progress("switch");
    await fixtures.signature();
    for (const step of [1, 2, 3] as const) {
      progress(step);
      await fixtures.signature();
    }
    progress("submit");
    await fixtures.setUp(agentId, chainId);
    return Result.ok(undefined);
  }
  return Result.gen(async function* () {
    const chains = yield* Result.await(fetchChainSetups(agentId));
    if (chains.find((chain) => chain.chainId === chainId)?.status === "not_deployed") {
      progress("deploy");
      yield* Result.await(deployReceivingAddress(agentId, chainId));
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
    yield* Result.await(
      submitSetup(agentId, chainId, {
        nonce: requested.setup.nonce,
        deadline: requested.setup.deadline,
        signatures,
      }),
    );
    return Result.ok(undefined);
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
