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
import { agents } from "@hrld/db/schema";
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
import type { TransactionFailure } from "./errors.ts";

export type SetupDeps = { db: Database; env: Env; now: () => Date };

export type ChainSetup = {
  chainId: number;
  name: string;
  environment: string;
  status: SetupStatus | "unavailable";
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

export type OwnedAgent = { signer: Address; agentNumber: number; account: Address };

export type Target = { agent: OwnedAgent; chain: EnabledChain; client: PublicClient };

const setupLifetimeSeconds = 60n * 60n;

const deadlineMarginSeconds = 60n;

const confirmationTimeoutMs = 90_000;

const confirmationPollMs = 1000;

export async function listChainSetups(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
): Promise<Result<Array<ChainSetup>, AgentNotFoundError | DatabaseError>> {
  return Result.gen(async function* () {
    const agent = yield* Result.await(ownedAgent(deps.db, provider, agentId));
    const setups = await Promise.all(
      enabledChains(deps.env.MAINNET_ENABLED).map(async (chain) => {
        const client = chainClient(deps.env, chain);
        const state = client
          ? await readAccount(deps.env, { agent, chain, client })
          : Result.err(new ChainUnavailableError({ chainName: chain.name, cause: "no RPC" }));
        return present(chain, state.isOk() ? state.value.status : "unavailable");
      }),
    );
    return Result.ok(setups);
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
    const before = yield* Result.await(readAccount(deps.env, target));
    if (before.status !== "not_deployed") {
      return Result.ok({ chain: present(target.chain, before.status), transaction: null });
    }
    const deployed = await submit(deps.env, target, "deploy the Receiving Address", {
      chainId: target.chain.chainId,
      ...deploySubmission({
        factory: getAddress(deps.env.FACTORY_ADDRESS),
        signer: target.agent.signer,
        agentNumber: target.agent.agentNumber,
        gas: target.chain.deployGas,
      }),
    });
    const after = yield* Result.await(readAccount(deps.env, target));
    if (deployed.isErr() && after.status === "not_deployed") {
      return Result.err(deployed.error);
    }
    return Result.ok({
      chain: present(target.chain, after.status),
      transaction: deployed.isOk() ? deployed.value : null,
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
    const setup = accountSetup(deps.env, target, state, nowSeconds(deps) + setupLifetimeSeconds);
    return Result.ok({
      chain: present(target.chain, state.status),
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
    if (state.status === "set_up") {
      return Result.ok({ chain: present(target.chain, "set_up"), transactions: [] });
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
    const transactions: Array<Hex> = [];
    for (const submission of setupSubmissions(setup, signed.signatures)) {
      const hash = yield* Result.await(
        submit(
          deps.env,
          target,
          `submit setup step ${submission.step} of 3`,
          { chainId: target.chain.chainId, ...submission },
          setup.account,
        ),
      );
      transactions.push(hash);
    }
    const after = yield* Result.await(readAccount(deps.env, target));
    return Result.ok({ chain: present(target.chain, after.status), transactions });
  });
}

function present(chain: EnabledChain, status: ChainSetup["status"]): ChainSetup {
  return { chainId: chain.chainId, name: chain.name, environment: chain.environment, status };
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

async function submit(
  env: Env,
  { chain, client }: Target,
  action: string,
  transaction: RelayerTransaction,
  account?: Address,
): Promise<Result<Hex, TransactionFailedError>> {
  const sent = await sendAsRelayer(env, transaction);
  if (sent.isErr()) {
    return Result.err(
      new TransactionFailedError({
        chainName: chain.name,
        action,
        failure: "not_sent",
        detail: sent.error.reason,
      }),
    );
  }
  const failure = await confirm(client, sent.value, account);
  return failure === undefined
    ? Result.ok(sent.value)
    : Result.err(
        new TransactionFailedError({ chainName: chain.name, action, failure, detail: sent.value }),
      );
}

async function confirm(
  client: PublicClient,
  hash: Hex,
  account: Address | undefined,
): Promise<TransactionFailure | undefined> {
  const giveUpAt = Date.now() + confirmationTimeoutMs;
  while (Date.now() < giveUpAt) {
    const receipt = await Result.tryPromise(() => client.getTransactionReceipt({ hash }));
    if (receipt.isOk()) {
      if (receipt.value.status !== "success") {
        return "reverted";
      }
      if (account && !setupStepCompleted(receipt.value.logs, account)) {
        return "inner_call_failed";
      }
      return undefined;
    }
    await scheduler.wait(confirmationPollMs);
  }
  return "unconfirmed";
}
