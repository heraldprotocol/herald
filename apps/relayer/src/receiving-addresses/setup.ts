import {
  checkSetupSignatures,
  deploySubmission,
  readAccountSetup,
  setupStepCompleted,
  setupSubmissions,
} from "@hrld/core/account-setup";
import type {
  AccountSetup,
  AccountSetupState,
  SetupSignatureError,
  SetupStatus,
  SetupStep,
} from "@hrld/core/account-setup";
import { enabledChains } from "@hrld/core/environments";
import { agents, setupSends } from "@hrld/db/schema";
import type { SetupSendTransaction } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, eq } from "drizzle-orm";
import { getAddress } from "viem";
import type { Address, Hex, PublicClient } from "viem";
import { chainClient, findEnabledChain, relayerAccount } from "../chains/clients.ts";
import type { EnabledChain } from "../chains/clients.ts";
import { sendAsRelayer } from "../chains/relayer-chain.ts";
import type { RelayerTransaction } from "../chains/relayer-chain.ts";
import { query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";
import type { Provider } from "../session/sessions.ts";
import {
  AgentNotFoundError,
  ChainNotFoundError,
  ChainUnavailableError,
  NotDeployedError,
  SetupChangedError,
  SetupDeadlineError,
  TransactionFailedError,
} from "./errors.ts";

export type SetupDeps = { db: Database; env: Env; now: () => Date };

type SetupAction = "deploy" | "setup";

export type ChainSetup = {
  chainId: number;
  name: string;
  environment: string;
  status: SetupStatus | "unavailable";
  inFlight: SetupAction | null;
  error: string | null;
};

export type SetupRequest = Omit<AccountSetup, "nonce" | "deadline" | "steps"> & {
  nonce: string;
  deadline: string;
  steps: Array<SetupStep>;
};

export type SetupError =
  | AgentNotFoundError
  | ChainNotFoundError
  | ChainUnavailableError
  | NotDeployedError
  | SetupChangedError
  | SetupDeadlineError
  | SetupSignatureError
  | TransactionFailedError
  | DatabaseError;

type OwnedAgent = { signer: Address; agentNumber: number; account: Address };

type Target = { agent: OwnedAgent; chain: EnabledChain; client: PublicClient };

type SetupSend = typeof setupSends.$inferSelect;

type Progress = Pick<ChainSetup, "inFlight" | "error">;

type Outbound = { step?: SetupStep; transaction: RelayerTransaction };

const settled: Progress = { inFlight: null, error: null };

const setupLifetimeSeconds = 60n * 60n;

const deadlineMarginSeconds = 60n;

const unconfirmedAfterMs = 3 * 60_000;

export async function listChainSetups(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
): Promise<Result<Array<ChainSetup>, AgentNotFoundError | DatabaseError>> {
  return Result.gen(async function* () {
    const agent = yield* Result.await(ownedAgent(deps.db, provider, agentId));
    const sends = yield* Result.await(
      query("look up an Agent's setup sends", () =>
        deps.db.select().from(setupSends).where(eq(setupSends.agentId, agentId)),
      ),
    );
    const setups = await Promise.all(
      enabledChains(deps.env.MAINNET_ENABLED).map(
        async (chain): Promise<Result<ChainSetup, DatabaseError>> => {
          const send = sends.find((candidate) => candidate.chainId === chain.chainId);
          const client = chainClient(deps.env, chain);
          const state = client
            ? await readAccount(deps.env, { agent, chain, client })
            : Result.err(new ChainUnavailableError({ chainName: chain.name, cause: "no RPC" }));
          if (!client || state.isErr()) {
            return Result.ok(present(chain, "unavailable", recorded(send)));
          }
          const progress = await follow(deps, { agent, chain, client }, state.value.status, send);
          return progress.map((value) => present(chain, state.value.status, value));
        },
      ),
    );
    return Result.all(setups);
  });
}

export async function deployAccount(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
  chainId: string,
): Promise<Result<{ chain: ChainSetup; transaction: Hex | null }, SetupError>> {
  return Result.gen(async function* () {
    const target = yield* Result.await(resolveTarget(deps, provider, agentId, chainId));
    const state = yield* Result.await(readAccount(deps.env, target));
    const send = yield* Result.await(sendOn(deps.db, agentId, target));
    const progress = yield* Result.await(follow(deps, target, state.status, send));
    if (state.status !== "not_deployed" || progress.inFlight === "deploy") {
      return Result.ok({
        chain: present(target.chain, state.status, progress),
        transaction: progress.inFlight === "deploy" ? firstHash(send) : null,
      });
    }
    const sent = yield* Result.await(
      sendAll(deps, agentId, target, "deploy", [
        {
          transaction: {
            chainId: target.chain.chainId,
            ...deploySubmission({
              factory: getAddress(deps.env.FACTORY_ADDRESS),
              signer: target.agent.signer,
              agentNumber: target.agent.agentNumber,
              gas: target.chain.deployGas,
            }),
          },
        },
      ]),
    );
    return Result.ok({
      chain: present(target.chain, state.status, { inFlight: "deploy", error: null }),
      transaction: sent[0] ?? null,
    });
  });
}

export async function requestSetup(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
  chainId: string,
): Promise<Result<{ chain: ChainSetup; setup: SetupRequest }, SetupError>> {
  return Result.gen(async function* () {
    const target = yield* Result.await(resolveTarget(deps, provider, agentId, chainId));
    const state = yield* Result.await(readAccount(deps.env, target));
    if (state.status === "not_deployed") {
      return Result.err(new NotDeployedError({ chainName: target.chain.name }));
    }
    const send = yield* Result.await(sendOn(deps.db, agentId, target));
    const progress = yield* Result.await(follow(deps, target, state.status, send));
    const setup = accountSetup(deps.env, target, state, nowSeconds(deps) + setupLifetimeSeconds);
    return Result.ok({
      chain: present(target.chain, state.status, progress),
      setup: {
        ...setup,
        nonce: setup.nonce.toString(),
        deadline: setup.deadline.toString(),
        steps: [...setup.steps],
      },
    });
  });
}

export async function submitSetup(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
  chainId: string,
  signed: { nonce: bigint; deadline: bigint; signatures: Array<Hex> },
): Promise<Result<{ chain: ChainSetup; transactions: Array<Hex> }, SetupError>> {
  return Result.gen(async function* () {
    const target = yield* Result.await(resolveTarget(deps, provider, agentId, chainId));
    const state = yield* Result.await(readAccount(deps.env, target));
    if (state.status === "not_deployed") {
      return Result.err(new NotDeployedError({ chainName: target.chain.name }));
    }
    const send = yield* Result.await(sendOn(deps.db, agentId, target));
    const progress = yield* Result.await(follow(deps, target, state.status, send));
    if (state.status === "set_up" || progress.inFlight === "setup") {
      return Result.ok({
        chain: present(target.chain, state.status, progress),
        transactions: progress.inFlight === "setup" ? hashes(send) : [],
      });
    }
    if (state.nonce !== signed.nonce) {
      return Result.err(new SetupChangedError({ chainName: target.chain.name }));
    }
    const now = nowSeconds(deps);
    if (
      signed.deadline < now + deadlineMarginSeconds ||
      signed.deadline > now + setupLifetimeSeconds
    ) {
      return Result.err(new SetupDeadlineError());
    }
    const setup = accountSetup(deps.env, target, state, signed.deadline);
    yield* Result.await(checkSetupSignatures(setup, signed.signatures));
    const transactions = yield* Result.await(
      sendAll(
        deps,
        agentId,
        target,
        "setup",
        setupSubmissions(setup, signed.signatures).map(({ step, ...submission }) => ({
          step,
          transaction: { chainId: target.chain.chainId, ...submission },
        })),
      ),
    );
    return Result.ok({
      chain: present(target.chain, state.status, { inFlight: "setup", error: null }),
      transactions,
    });
  });
}

function present(
  chain: EnabledChain,
  status: ChainSetup["status"],
  progress: Progress,
): ChainSetup {
  return {
    chainId: chain.chainId,
    name: chain.name,
    environment: chain.environment,
    status,
    ...progress,
  };
}

function nowSeconds(deps: SetupDeps): bigint {
  return BigInt(Math.floor(deps.now().getTime() / 1000));
}

function accountSetup(
  env: Env,
  target: Target,
  state: AccountSetupState,
  deadline: bigint,
): AccountSetup {
  return {
    chainId: target.chain.chainId,
    account: target.agent.account,
    signer: target.agent.signer,
    stablecoin: target.chain.token.address,
    operator: getAddress(env.OPERATOR_ADDRESS),
    nonce: state.nonce,
    deadline,
    steps: state.steps,
  };
}

export async function ownedAgent(
  db: Database,
  provider: Provider,
  agentId: string,
): Promise<Result<OwnedAgent, AgentNotFoundError | DatabaseError>> {
  const rows = await query("look up one of a Provider's Agents", () =>
    db
      .select({ number: agents.number, receivingAddress: agents.receivingAddress })
      .from(agents)
      .where(and(eq(agents.id, agentId), eq(agents.providerId, provider.id)))
      .limit(1),
  );
  return rows.andThen(([agent]) =>
    agent
      ? Result.ok({
          signer: getAddress(provider.signer),
          agentNumber: agent.number,
          account: getAddress(agent.receivingAddress),
        })
      : Result.err(new AgentNotFoundError({ agentId })),
  );
}

export async function resolveTarget(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
  chainId: string,
): Promise<
  Result<Target, AgentNotFoundError | ChainNotFoundError | ChainUnavailableError | DatabaseError>
> {
  return Result.gen(async function* () {
    const agent = yield* Result.await(ownedAgent(deps.db, provider, agentId));
    const chain = /^\d{1,12}$/.test(chainId)
      ? findEnabledChain(deps.env, Number(chainId))
      : undefined;
    if (!chain) {
      return Result.err(new ChainNotFoundError({ chainId }));
    }
    const client = chainClient(deps.env, chain);
    if (!client) {
      return Result.err(new ChainUnavailableError({ chainName: chain.name, cause: "no RPC" }));
    }
    return Result.ok({ agent, chain, client });
  });
}

export async function readAccount(
  env: Env,
  { agent, chain, client }: Target,
): Promise<Result<AccountSetupState, ChainUnavailableError>> {
  return Result.tryPromise({
    try: () =>
      readAccountSetup(client, {
        account: agent.account,
        signer: agent.signer,
        stablecoin: chain.token.address,
        operator: getAddress(env.OPERATOR_ADDRESS),
        reader: relayerAccount(env).address,
      }),
    catch: (cause) => new ChainUnavailableError({ chainName: chain.name, cause }),
  });
}

async function sendOn(
  db: Database,
  agentId: string,
  { chain }: Target,
): Promise<Result<SetupSend | undefined, DatabaseError>> {
  const rows = await query("look up a setup send", () =>
    db
      .select()
      .from(setupSends)
      .where(and(eq(setupSends.agentId, agentId), eq(setupSends.chainId, chain.chainId)))
      .limit(1),
  );
  return rows.map(([send]) => send);
}

function recorded(send: SetupSend | undefined): Progress {
  if (!send) {
    return settled;
  }
  return send.error === null
    ? { inFlight: send.action, error: null }
    : { inFlight: null, error: send.error };
}

function firstHash(send: SetupSend | undefined): Hex | null {
  return hashes(send)[0] ?? null;
}

function hashes(send: SetupSend | undefined): Array<Hex> {
  return (send?.transactions ?? []).map((transaction) => hexOf(transaction.hash));
}

function hexOf(value: string): Hex {
  return `0x${value.slice(2)}`;
}

function reached(action: SetupAction, status: SetupStatus): boolean {
  return action === "deploy" ? status !== "not_deployed" : status === "set_up";
}

function actionOf(step: number | undefined): string {
  return step === undefined ? "deploy the Receiving Address" : `submit setup step ${step} of 3`;
}

async function follow(
  deps: SetupDeps,
  target: Target,
  status: SetupStatus,
  send: SetupSend | undefined,
): Promise<Result<Progress, DatabaseError>> {
  if (!send) {
    return Result.ok(settled);
  }
  if (reached(send.action, status)) {
    return (await forget(deps.db, send)).map(() => settled);
  }
  if (send.error !== null) {
    return Result.ok(recorded(send));
  }
  const failure = (await failedReceipt(target, send)) ?? unconfirmed(deps, target, send);
  if (!failure) {
    return Result.ok({ inFlight: send.action, error: null });
  }
  console.error(failure.message, `${failure.failure}: ${failure.detail}`);
  const marked = await query("record a failed setup send", () =>
    deps.db.update(setupSends).set({ error: failure.message }).where(sameSend(send)),
  );
  return marked.map(() => ({ inFlight: null, error: failure.message }));
}

async function failedReceipt(
  { chain, client, agent }: Target,
  send: SetupSend,
): Promise<TransactionFailedError | undefined> {
  for (const transaction of send.transactions) {
    const receipt = await Result.tryPromise(() =>
      client.getTransactionReceipt({ hash: hexOf(transaction.hash) }),
    );
    if (receipt.isErr()) {
      return undefined;
    }
    const failure =
      receipt.value.status !== "success"
        ? "reverted"
        : transaction.step !== undefined && !setupStepCompleted(receipt.value.logs, agent.account)
          ? "inner_call_failed"
          : undefined;
    if (failure) {
      return new TransactionFailedError({
        chainName: chain.name,
        action: actionOf(transaction.step),
        failure,
        detail: transaction.hash,
      });
    }
  }
  return undefined;
}

function unconfirmed(
  deps: SetupDeps,
  { chain }: Target,
  send: SetupSend,
): TransactionFailedError | undefined {
  if (deps.now().getTime() - send.sentAt.getTime() <= unconfirmedAfterMs) {
    return undefined;
  }
  const last = send.transactions.at(-1);
  return new TransactionFailedError({
    chainName: chain.name,
    action: actionOf(last?.step),
    failure: "unconfirmed",
    detail: last?.hash ?? "no transaction",
  });
}

function sameSend(send: SetupSend) {
  return and(
    eq(setupSends.agentId, send.agentId),
    eq(setupSends.chainId, send.chainId),
    eq(setupSends.sentAt, send.sentAt),
  );
}

async function forget(db: Database, send: SetupSend): Promise<Result<void, DatabaseError>> {
  const deleted = await query("forget a finished setup send", () =>
    db.delete(setupSends).where(sameSend(send)),
  );
  return deleted.map(() => undefined);
}

async function sendAll(
  deps: SetupDeps,
  agentId: string,
  target: Target,
  action: SetupAction,
  outbound: Array<Outbound>,
): Promise<Result<Array<Hex>, TransactionFailedError | DatabaseError>> {
  const sent: Array<SetupSendTransaction> = [];
  let failure: TransactionFailedError | undefined;
  for (const { step, transaction } of outbound) {
    const hash = await sendAsRelayer(deps.env, transaction);
    if (hash.isErr()) {
      failure = new TransactionFailedError({
        chainName: target.chain.name,
        action: actionOf(step),
        failure: "not_sent",
        detail: hash.error.reason,
      });
      break;
    }
    sent.push(step === undefined ? { hash: hash.value } : { hash: hash.value, step });
  }
  if (sent.length > 0) {
    const sentAt = deps.now();
    const error = failure?.message ?? null;
    const stored = await query("record a setup send", () =>
      deps.db
        .insert(setupSends)
        .values({
          agentId,
          chainId: target.chain.chainId,
          action,
          transactions: sent,
          sentAt,
          error,
        })
        .onConflictDoUpdate({
          target: [setupSends.agentId, setupSends.chainId],
          set: { action, transactions: sent, sentAt, error },
        }),
    );
    if (stored.isErr()) {
      return Result.err(stored.error);
    }
  }
  return failure
    ? Result.err(failure)
    : Result.ok(sent.map((transaction) => hexOf(transaction.hash)));
}
