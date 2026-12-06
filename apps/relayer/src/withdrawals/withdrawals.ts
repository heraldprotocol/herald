import { enabledChains, findChain } from "@hrld/core/environments";
import type { Token } from "@hrld/core/environments";
import {
  bridgeMinPrice,
  buildWithdrawal,
  pickSources,
  rankSources,
  swapMinimumOutput,
  swapMinPrice,
  TransferKind,
  transferKind,
  transferKindName,
  withdrawalToJson,
  withdrawalTypedData,
} from "@hrld/core/withdrawals";
import type {
  Transfer,
  TransferKindName,
  Withdrawal,
  WithdrawalJson,
} from "@hrld/core/withdrawals";
import { agents, transfers, withdrawals } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { formatUnits, getAddress, isAddressEqual, parseUnits, recoverTypedDataAddress } from "viem";
import type { Address, Hex, PublicClient } from "viem";
import { query } from "../database.ts";
import { chainClient } from "../chains/clients.ts";
import type { EnabledChain } from "../chains/clients.ts";
import type { Database, DatabaseError } from "../database.ts";
import { readLimits } from "../limits.ts";
import type { Limits } from "../limits.ts";
import { ChainUnavailableError } from "../receiving-addresses/errors.ts";
import type { AgentNotFoundError, ChainNotFoundError } from "../receiving-addresses/errors.ts";
import { ownedAgent, readAccount, resolveTarget } from "../receiving-addresses/setup.ts";
import type { SetupDeps, Target } from "../receiving-addresses/setup.ts";
import type { Provider } from "../session/sessions.ts";
import { readBalance } from "./balances.ts";
import { quoteBridge } from "./bridges.ts";
import type { BridgeQuoteError } from "./bridges.ts";
import { quoteSwap, readToken } from "./swaps.ts";
import type { SwapRequest } from "./swaps.ts";
import type { SwapQuoteError } from "./trading-api.ts";
import { wakeWithdrawalRun } from "./wake.ts";
import type { UnknownTokenError } from "./errors.ts";
import {
  AlreadyApprovedError,
  ApprovalTooLateError,
  AmountTooLargeError,
  NotSetUpError,
  QuoteRateLimitedError,
  QuoteRateLimiterUnavailableError,
  SwapUnavailableError,
  TransferBelowMinimumError,
  WithdrawalExpiredError,
  WithdrawalLimitReachedError,
  WithdrawalNotFoundError,
  WrongApprovalSignerError,
} from "./errors.ts";

export type WithdrawalStatus = (typeof withdrawals.$inferSelect)["status"];

export type TransferStatus = (typeof transfers.$inferSelect)["status"];

export type WithdrawalView = {
  id: string;
  agentId: string;
  status: WithdrawalStatus;
  transfersEnded: number;
  transfersDelivered: number;
  operator: Address;
  message: WithdrawalJson;
  destination: { chainId: number; token: Token | { address: string } };
  createdAt: string;
  approvedAt: string | null;
  endedAt: string | null;
  transfers: Array<TransferView>;
};

export type TransferView = {
  index: number;
  chainId: number;
  chainName: string | null;
  explorer: string | null;
  kind: TransferKindName;
  token: Token | { address: string };
  maxAmount: string;
  quotedOutput: string | null;
  minimumOutput: string | null;
  status: TransferStatus;
  attempts: number;
  amount: string | null;
  transactionHash: string | null;
  error: string | null;
};

export type BuildError =
  | AgentNotFoundError
  | ChainNotFoundError
  | ChainUnavailableError
  | SwapUnavailableError
  | UnknownTokenError
  | SwapQuoteError
  | BridgeQuoteError
  | NotSetUpError
  | TransferBelowMinimumError
  | AmountTooLargeError
  | WithdrawalLimitReachedError
  | DatabaseError;

export type ApproveError =
  | WithdrawalNotFoundError
  | WithdrawalExpiredError
  | AlreadyApprovedError
  | ApprovalTooLateError
  | WrongApprovalSignerError
  | DatabaseError;

export type WithdrawalRow = typeof withdrawals.$inferSelect;

export type TransferRow = typeof transfers.$inferSelect;

const dayMs = 24 * 60 * 60 * 1000;

export const finalMarginSeconds = 180;

const listLength = 20;

type TransferTerms = {
  kind: TransferKind;
  destination: Token;
  minPrice: bigint;
  quotedOutput: bigint | null;
};

type Source = { chain: EnabledChain; client: PublicClient; balance: bigint };

type Part = { chain: EnabledChain; amount: bigint };

type PlannedTransfer = { transfer: Transfer; token: Token; quotedOutput: bigint | null };

const scale = 18;

export type QuoteView = {
  destination: { chainId: number; token: Token };
  transfers: Array<{
    index: number;
    chainId: number;
    kind: TransferKindName;
    token: Token;
    maxAmount: string;
    quotedOutput: string | null;
    minimumOutput: string | null;
  }>;
};

type PlanError = Exclude<BuildError, NotSetUpError | WithdrawalLimitReachedError>;

export type QuoteError = PlanError | QuoteRateLimitedError | QuoteRateLimiterUnavailableError;

type WithdrawalRequest = { chainId: number; token: Address; recipient: Address; amount?: string };

type WithdrawalPlan = {
  target: Target;
  recipient: Address;
  destination: Token;
  planned: Array<PlannedTransfer>;
  limits: Limits;
};

type SetUpCheck<E> = (targets: Array<Target>) => Promise<Result<void, E>>;

export async function quoteAgentWithdrawal(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
  request: WithdrawalRequest,
): Promise<Result<QuoteView, QuoteError>> {
  return Result.gen(async function* () {
    yield* Result.await(withinQuoteBurstLimit(deps.env, provider));
    const { target, destination, planned } = yield* Result.await(
      planWithdrawal(deps, provider, agentId, request, async () => Result.ok(undefined)),
    );
    return Result.ok({
      destination: { chainId: target.chain.chainId, token: destination },
      transfers: planned.map(({ transfer, token, quotedOutput }, index) => ({
        index,
        chainId: Number(transfer.chainId),
        kind: transferKindName(transfer.kind),
        token,
        maxAmount: transfer.maxAmount.toString(),
        quotedOutput: quotedOutput?.toString() ?? null,
        minimumOutput:
          transfer.kind === TransferKind.TRANSFER
            ? null
            : minimumOutputOf(transfer.maxAmount, transfer.minPrice, token.decimals),
      })),
    });
  });
}

async function withinQuoteBurstLimit(
  env: Env,
  provider: Provider,
): Promise<Result<void, QuoteRateLimitedError | QuoteRateLimiterUnavailableError>> {
  const outcome = await Result.tryPromise({
    try: () => env.WITHDRAWAL_QUOTE_SIGNER_LIMITER.limit({ key: provider.signer }),
    catch: (cause) => new QuoteRateLimiterUnavailableError({ cause }),
  });
  return outcome.andThen(({ success }) =>
    success ? Result.ok(undefined) : Result.err(new QuoteRateLimitedError()),
  );
}

export async function buildAgentWithdrawal(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
  request: WithdrawalRequest,
): Promise<Result<WithdrawalView, BuildError>> {
  return Result.gen(async function* () {
    const { target, recipient, destination, planned, limits } = yield* Result.await(
      planWithdrawal(deps, provider, agentId, request, (targets) => setUpOn(deps.env, targets)),
    );
    const { chain, agent } = target;
    const id = crypto.randomUUID();
    const now = deps.now();
    const withdrawal = buildWithdrawal({
      account: agent.account,
      nonce: BigInt(`0x${id.replaceAll("-", "")}`),
      builtAt: now,
      destinationChainId: BigInt(chain.chainId),
      destinationToken: destination.address,
      recipient,
      transfers: planned.map(({ transfer }) => transfer),
    });
    const operator = getAddress(deps.env.OPERATOR_ADDRESS);
    const quotedOutputs = planned.map(({ quotedOutput }) => quotedOutput);
    yield* Result.await(
      storeWithdrawal(deps.db, {
        id,
        agentId,
        operator,
        withdrawal,
        destination,
        quotedOutputs,
        now,
        limit: limits.withdrawals_per_agent_per_day,
      }),
    );
    await wakeRun(deps.env, id, Number(withdrawal.deadline) * 1000);
    const row: WithdrawalRow = {
      id,
      agentId,
      status: "awaiting_approval",
      operator,
      account: withdrawal.account,
      nonce: withdrawal.nonce.toString(),
      deadline: Number(withdrawal.deadline),
      destinationChainId: Number(withdrawal.destinationChainId),
      destinationToken: withdrawal.destinationToken,
      destinationSymbol: destination.symbol,
      destinationDecimals: destination.decimals,
      recipient: withdrawal.recipient,
      signature: null,
      createdAt: now,
      approvedAt: null,
      endedAt: null,
      transfersDelivered: null,
    };
    const transferRows = withdrawal.transfers.map((transfer, index): TransferRow => ({
      withdrawalId: id,
      index,
      chainId: Number(transfer.chainId),
      kind: transfer.kind,
      token: transfer.token,
      maxAmount: transfer.maxAmount.toString(),
      minPrice: transfer.minPrice.toString(),
      quotedOutput: quotedOutputs[index]?.toString() ?? null,
      status: "pending",
      attempts: 0,
      transactionHash: null,
      submittedAt: null,
      amount: null,
      lastError: null,
    }));
    return Result.ok(present(row, transferRows, now));
  });
}

async function planWithdrawal<E>(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
  request: WithdrawalRequest,
  checkSetUp: SetUpCheck<E>,
): Promise<Result<WithdrawalPlan, PlanError | E>> {
  return Result.gen(async function* () {
    const target = yield* Result.await(
      resolveTarget(deps, provider, agentId, String(request.chainId)),
    );
    const { chain, client, agent } = target;
    const swapping = !isAddressEqual(request.token, chain.token.address);
    if (swapping && chain.universalRouter === undefined) {
      return Result.err(
        new SwapUnavailableError({ chainName: chain.name, stablecoin: chain.token.symbol }),
      );
    }
    yield* Result.await(checkSetUp([target]));
    const limits = yield* Result.await(readLimits(deps.db));
    const balance = yield* Result.await(readBalance(client, chain, agent.account));
    const { others, unread } = await otherSources(deps.env, chain, agent.account);
    const picked = pickParts({
      destination: { chain, client, balance },
      others,
      amount: request.amount,
      minimumCents: limits.transfer_minimum_cents,
    });
    const [unreadChain] = unread;
    if (picked.isErr() && unreadChain) {
      return Result.err(
        new ChainUnavailableError({ chainName: unreadChain.name, cause: picked.error }),
      );
    }
    const parts = yield* picked;
    const sourceTargets = others
      .filter((source) => parts.some((part) => part.chain.chainId === source.chain.chainId))
      .filter((source) => source.chain.chainId !== chain.chainId)
      .map((source): Target => ({ agent, chain: source.chain, client: source.client }));
    yield* Result.await(checkSetUp(sourceTargets));
    const recipient = getAddress(request.recipient);
    const bridges: Array<PlannedTransfer> = [];
    for (const part of parts.filter((each) => each.chain.chainId !== chain.chainId)) {
      bridges.push(yield* Result.await(bridgeTerms(deps.env, agent.account, part, chain)));
    }
    const direct = parts.find((each) => each.chain.chainId === chain.chainId)?.amount ?? 0n;
    const arriving = bridges.reduce((total, bridge) => total + (bridge.quotedOutput ?? 0n), 0n);
    const amount = direct + arriving;
    const terms: TransferTerms = swapping
      ? yield* Result.await(
          swapTerms(deps.env, chain, client, {
            account: agent.account,
            recipient,
            tokenOut: getAddress(request.token),
            amount,
          }),
        )
      : { kind: TransferKind.TRANSFER, destination: chain.token, minPrice: 0n, quotedOutput: null };
    const planned: Array<PlannedTransfer> = [
      ...bridges,
      {
        transfer: {
          chainId: BigInt(chain.chainId),
          kind: terms.kind,
          token: chain.token.address,
          maxAmount: amount,
          minPrice: terms.minPrice,
        },
        token: chain.token,
        quotedOutput: terms.quotedOutput,
      },
    ];
    return Result.ok({ target, recipient, destination: terms.destination, planned, limits });
  });
}

async function setUpOn(
  env: Env,
  targets: Array<Target>,
): Promise<Result<void, NotSetUpError | ChainUnavailableError>> {
  const states = await Promise.all(targets.map((target) => readAccount(env, target)));
  const missing: Array<EnabledChain> = [];
  for (const [index, state] of states.entries()) {
    const target = targets[index];
    if (state.isErr()) {
      return Result.err(state.error);
    }
    if (target && state.value.status !== "set_up") {
      missing.push(target.chain);
    }
  }
  return missing.length === 0
    ? Result.ok(undefined)
    : Result.err(new NotSetUpError({ chainName: chainNames(missing) }));
}

async function otherSources(
  env: Env,
  destination: EnabledChain,
  account: Address,
): Promise<{ others: Array<Source>; unread: Array<EnabledChain> }> {
  if (destination.spokePool === undefined) {
    return { others: [], unread: [] };
  }
  const candidates = enabledChains(env.MAINNET_ENABLED).filter(
    (chain) =>
      chain.environment === destination.environment &&
      chain.chainId !== destination.chainId &&
      chain.spokePool !== undefined,
  );
  const read = await Promise.all(
    candidates.map(async (chain): Promise<Source | undefined> => {
      const client = chainClient(env, chain);
      if (!client) {
        return undefined;
      }
      const balance = await readBalance(client, chain, account);
      return balance.isOk() ? { chain, client, balance: balance.value } : undefined;
    }),
  );
  return {
    others: read.filter((source) => source !== undefined),
    unread: candidates.filter(
      (chain, index) => read[index] === undefined && chainClient(env, chain),
    ),
  };
}

function pickParts({
  destination,
  others,
  amount,
  minimumCents,
}: {
  destination: Source;
  others: Array<Source>;
  amount: string | undefined;
  minimumCents: number;
}): Result<Array<Part>, TransferBelowMinimumError | AmountTooLargeError> {
  const { chain } = destination;
  const sources = [destination, ...others];
  const scaled = (source: Source) => toScaled(source.balance, source.chain.token.decimals);
  const minimum = BigInt(minimumCents) * 10n ** BigInt(scale - 2);
  const units = (value: bigint) =>
    `${formatUnits(value, chain.token.decimals)} ${chain.token.symbol}`;
  const movable = sources.filter((source) => scaled(source) >= minimum);
  if (amount === undefined) {
    if (movable.length === 0) {
      return Result.err(
        new TransferBelowMinimumError({
          chainName: chain.name,
          minimumCents,
          balance: units(destination.balance),
        }),
      );
    }
    return Result.ok(
      rankSources(
        movable.map((source) => ({ chainId: source.chain.chainId, value: scaled(source), source })),
        chain.chainId,
      ).map(({ source }) => ({ chain: source.chain, amount: source.balance })),
    );
  }
  const requested = parseUnits(amount, scale);
  if (requested < minimum) {
    return Result.err(
      new TransferBelowMinimumError({
        chainName: chain.name,
        minimumCents,
        amount: units(parseUnits(amount, chain.token.decimals)),
      }),
    );
  }
  const total = movable.reduce((sum, source) => sum + scaled(source), 0n);
  const takes = pickSources({
    holdings: movable.map((source) => ({ chainId: source.chain.chainId, value: scaled(source) })),
    destinationChainId: chain.chainId,
    requested,
    minimum,
  });
  const picked = takes.reduce((sum, { take }) => sum + take, 0n);
  const names = chainNames(sources.map((source) => source.chain));
  if (requested > total) {
    return Result.err(
      others.length === 0
        ? new AmountTooLargeError({
            chainName: chain.name,
            holds: "on_chain",
            balance: units(destination.balance),
            amount: units(parseUnits(amount, chain.token.decimals)),
          })
        : new AmountTooLargeError({
            chainName: names,
            holds: "in_parts",
            balance: `$${formatUnits(total, scale)}`,
            amount: `$${amount}`,
          }),
    );
  }
  if (picked < requested) {
    return Result.err(
      new AmountTooLargeError({
        chainName: names,
        holds: "unsplittable",
        nearest: `$${formatUnits(picked, scale)}`,
        amount: `$${amount}`,
      }),
    );
  }
  return Result.ok(
    takes.flatMap(({ chainId, take }) => {
      const source = movable.find((candidate) => candidate.chain.chainId === chainId);
      return source
        ? [{ chain: source.chain, amount: fromScaled(take, source.chain.token.decimals) }]
        : [];
    }),
  );
}

async function bridgeTerms(
  env: Env,
  account: Address,
  part: Part,
  destination: EnabledChain,
): Promise<Result<PlannedTransfer, BridgeQuoteError>> {
  const quote = await quoteBridge(env, "human_mediated", {
    account,
    source: part.chain,
    destination,
    amount: part.amount,
  });
  return quote.map((found) => ({
    transfer: {
      chainId: BigInt(part.chain.chainId),
      kind: TransferKind.BRIDGE,
      token: part.chain.token.address,
      maxAmount: part.amount,
      minPrice: bridgeMinPrice({
        amountIn: part.amount,
        minimumOutput: found.output.minimumAmount,
        decimalsIn: part.chain.token.decimals,
      }),
    },
    token: part.chain.token,
    quotedOutput: found.output.amount,
  }));
}

function chainNames(list: ReadonlyArray<EnabledChain>): string {
  const names = list.map((chain) => chain.name);
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

function toScaled(amount: bigint, decimals: number): bigint {
  return amount * 10n ** BigInt(scale - decimals);
}

function fromScaled(value: bigint, decimals: number): bigint {
  return value / 10n ** BigInt(scale - decimals);
}

async function swapTerms(
  env: Env,
  chain: EnabledChain,
  client: PublicClient,
  request: SwapRequest,
): Promise<Result<TransferTerms, UnknownTokenError | ChainUnavailableError | SwapQuoteError>> {
  return Result.gen(async function* () {
    const destination = yield* Result.await(readToken(chain, client, request.tokenOut));
    const quote = yield* Result.await(
      quoteSwap(env, "human_mediated", chain, { ...request, tokenOut: destination.address }),
    );
    return Result.ok({
      kind: TransferKind.SWAP,
      destination,
      minPrice: swapMinPrice({
        amountIn: quote.input.amount,
        minimumOutput: quote.output.minimumAmount,
        decimalsIn: chain.token.decimals,
      }),
      quotedOutput: quote.output.amount,
    });
  });
}

export async function listWithdrawals(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
): Promise<Result<Array<WithdrawalView>, AgentNotFoundError | DatabaseError>> {
  return Result.gen(async function* () {
    yield* Result.await(ownedAgent(deps.db, provider, agentId));
    const rows = yield* Result.await(
      query("list an Agent's Withdrawals", () =>
        deps.db
          .select()
          .from(withdrawals)
          .where(eq(withdrawals.agentId, agentId))
          .orderBy(desc(withdrawals.createdAt))
          .limit(listLength),
      ),
    );
    const transferRows = yield* Result.await(
      readTransfers(
        deps.db,
        rows.map((row) => row.id),
      ),
    );
    return Result.ok(
      rows.map((row) =>
        present(
          row,
          transferRows.filter((transfer) => transfer.withdrawalId === row.id),
          deps.now(),
        ),
      ),
    );
  });
}

export async function loadWithdrawal(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
  withdrawalId: string,
): Promise<Result<WithdrawalView, WithdrawalNotFoundError | DatabaseError>> {
  return Result.gen(async function* () {
    const row = yield* Result.await(ownedWithdrawal(deps.db, provider, agentId, withdrawalId));
    const transferRows = yield* Result.await(readTransfers(deps.db, [row.id]));
    return Result.ok(present(row, transferRows, deps.now()));
  });
}

export async function approveWithdrawal(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
  withdrawalId: string,
  signature: Hex,
): Promise<Result<WithdrawalView, ApproveError>> {
  return Result.gen(async function* () {
    const row = yield* Result.await(ownedWithdrawal(deps.db, provider, agentId, withdrawalId));
    const now = deps.now();
    if (row.status === "expired" || pastDeadline(row, now)) {
      return Result.err(new WithdrawalExpiredError({ withdrawalId: row.id }));
    }
    if (row.status !== "awaiting_approval") {
      return Result.err(new AlreadyApprovedError({ withdrawalId: row.id }));
    }
    const transferRows = yield* Result.await(readTransfers(deps.db, [row.id]));
    const bridging = transferRows.some((transfer) => transfer.kind === TransferKind.BRIDGE);
    if (bridging && Math.floor(now.getTime() / 1000) >= row.deadline - finalMarginSeconds) {
      return Result.err(
        new ApprovalTooLateError({ withdrawalId: row.id, marginMinutes: finalMarginSeconds / 60 }),
      );
    }
    const signer = getAddress(provider.signer);
    const recovered = await Result.tryPromise(() =>
      recoverTypedDataAddress({
        ...withdrawalTypedData(withdrawalOf(row, transferRows), getAddress(row.operator)),
        signature,
      }),
    );
    if (recovered.isErr() || !isAddressEqual(recovered.value, signer)) {
      return Result.err(new WrongApprovalSignerError({ signer }));
    }
    const approved = yield* Result.await(
      query("store a Withdrawal's Approval", () =>
        deps.db
          .update(withdrawals)
          .set({ status: "processing", signature, approvedAt: now })
          .where(and(eq(withdrawals.id, row.id), eq(withdrawals.status, "awaiting_approval")))
          .returning({ id: withdrawals.id }),
      ),
    );
    if (approved.length === 0) {
      return Result.err(new AlreadyApprovedError({ withdrawalId: row.id }));
    }
    const view = yield* Result.await(loadWithdrawal(deps, provider, agentId, withdrawalId));
    await wakeRun(deps.env, row.id, now.getTime());
    return Result.ok(view);
  });
}

export function pastDeadline(row: WithdrawalRow, now: Date): boolean {
  return row.status === "awaiting_approval" && Math.floor(now.getTime() / 1000) > row.deadline;
}

export function withdrawalOf(row: WithdrawalRow, transferRows: Array<TransferRow>): Withdrawal {
  return {
    account: getAddress(row.account),
    nonce: BigInt(row.nonce),
    deadline: BigInt(row.deadline),
    destinationChainId: BigInt(row.destinationChainId),
    destinationToken: getAddress(row.destinationToken),
    recipient: getAddress(row.recipient),
    transfers: transferRows.map((transfer) => ({
      chainId: BigInt(transfer.chainId),
      kind: kindOf(transfer.kind),
      token: getAddress(transfer.token),
      maxAmount: BigInt(transfer.maxAmount),
      minPrice: BigInt(transfer.minPrice),
    })),
  };
}

export async function readTransfers(
  db: Database,
  withdrawalIds: Array<string>,
): Promise<Result<Array<TransferRow>, DatabaseError>> {
  if (withdrawalIds.length === 0) {
    return Result.ok([]);
  }
  return query("read a Withdrawal's Transfers", () =>
    db
      .select()
      .from(transfers)
      .where(inArray(transfers.withdrawalId, withdrawalIds))
      .orderBy(asc(transfers.index)),
  );
}

async function wakeRun(env: Env, withdrawalId: string, at: number): Promise<void> {
  const woken = await wakeWithdrawalRun(env, withdrawalId, at);
  if (woken.isErr()) {
    console.error(woken.error.message, woken.error.cause);
  }
}

function kindOf(value: number): TransferKind {
  const known = transferKind(value);
  if (known === undefined) {
    throw new Error(`Transfer kind ${value} in D1 isn't a known kind.`);
  }
  return known;
}

async function ownedWithdrawal(
  db: Database,
  provider: Provider,
  agentId: string,
  withdrawalId: string,
): Promise<Result<WithdrawalRow, WithdrawalNotFoundError | DatabaseError>> {
  const rows = await query("look up one of a Provider's Withdrawals", () =>
    db
      .select({ withdrawal: withdrawals })
      .from(withdrawals)
      .innerJoin(agents, eq(agents.id, withdrawals.agentId))
      .where(
        and(
          eq(withdrawals.id, withdrawalId),
          eq(withdrawals.agentId, agentId),
          eq(agents.providerId, provider.id),
        ),
      )
      .limit(1),
  );
  return rows.andThen(([row]) =>
    row ? Result.ok(row.withdrawal) : Result.err(new WithdrawalNotFoundError({ withdrawalId })),
  );
}

async function storeWithdrawal(
  db: Database,
  {
    id,
    agentId,
    operator,
    withdrawal,
    destination,
    quotedOutputs,
    now,
    limit,
  }: {
    id: string;
    agentId: string;
    operator: Address;
    withdrawal: Withdrawal;
    destination: Token;
    quotedOutputs: Array<bigint | null>;
    now: Date;
    limit: number;
  },
): Promise<Result<void, WithdrawalLimitReachedError | DatabaseError>> {
  const d1 = db.$client;
  const nowMs = now.getTime();
  const stored = await query("store a Withdrawal and its Transfers", () =>
    d1.batch([
      d1
        .prepare(
          `INSERT INTO withdrawals (id, agent_id, status, operator, account, nonce, deadline,
            destination_chain_id, destination_token, recipient, created_at, destination_symbol,
            destination_decimals)
          SELECT ?1, ?2, 'awaiting_approval', ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?14, ?15
          WHERE (
            SELECT count(*) FROM withdrawals
            WHERE agent_id = ?2 AND created_at > ?11 AND status != 'expired'
              AND NOT (status = 'awaiting_approval' AND deadline < ?12)
          ) < ?13`,
        )
        .bind(
          id,
          agentId,
          operator,
          withdrawal.account,
          withdrawal.nonce.toString(),
          Number(withdrawal.deadline),
          Number(withdrawal.destinationChainId),
          withdrawal.destinationToken,
          withdrawal.recipient,
          nowMs,
          nowMs - dayMs,
          Math.floor(nowMs / 1000),
          limit,
          destination.symbol,
          destination.decimals,
        ),
      ...withdrawal.transfers.map((transfer, index) =>
        d1
          .prepare(
            `INSERT INTO transfers (withdrawal_id, "index", chain_id, kind, token, max_amount,
              min_price, quoted_output, status, attempts)
            SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'pending', 0
            WHERE EXISTS (SELECT 1 FROM withdrawals WHERE id = ?1)`,
          )
          .bind(
            id,
            index,
            Number(transfer.chainId),
            transfer.kind,
            transfer.token,
            transfer.maxAmount.toString(),
            transfer.minPrice.toString(),
            quotedOutputs[index]?.toString() ?? null,
          ),
      ),
    ]),
  );
  return stored.andThen(([inserted]) =>
    inserted?.meta.changes === 1
      ? Result.ok(undefined)
      : Result.err(new WithdrawalLimitReachedError({ limit })),
  );
}

function present(row: WithdrawalRow, transferRows: Array<TransferRow>, now: Date): WithdrawalView {
  const status = pastDeadline(row, now) ? "expired" : row.status;
  const ended = status === "completed" || status === "failed";
  const delivered = transferRows.filter((transfer) => transfer.status === "delivered").length;
  return {
    id: row.id,
    agentId: row.agentId,
    status,
    transfersEnded: transferRows.filter(
      (transfer) =>
        transfer.status === "delivered" ||
        transfer.status === "refunded" ||
        (ended && transfer.status === "failed"),
    ).length,
    transfersDelivered: row.transfersDelivered ?? delivered,
    operator: getAddress(row.operator),
    message: withdrawalToJson(withdrawalOf(row, transferRows)),
    destination: {
      chainId: row.destinationChainId,
      token:
        row.destinationSymbol !== null && row.destinationDecimals !== null
          ? {
              address: getAddress(row.destinationToken),
              symbol: row.destinationSymbol,
              decimals: row.destinationDecimals,
            }
          : knownToken(row.destinationChainId, row.destinationToken),
    },
    createdAt: row.createdAt.toISOString(),
    approvedAt: row.approvedAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    transfers: transferRows.map((transfer) => presentTransfer(transfer)),
  };
}

function knownToken(chainId: number, address: string): Token | { address: string } {
  const found = findChain({ chainId });
  return found && isAddressEqual(found.chain.token.address, getAddress(address))
    ? found.chain.token
    : { address };
}

function presentTransfer(transfer: TransferRow): TransferView {
  const found = findChain({ chainId: transfer.chainId });
  const token = knownToken(transfer.chainId, transfer.token);
  const priced =
    (transfer.kind === TransferKind.SWAP || transfer.kind === TransferKind.BRIDGE) &&
    "decimals" in token;
  return {
    index: transfer.index,
    chainId: transfer.chainId,
    chainName: found?.chain.name ?? null,
    explorer: found?.chain.explorer ?? null,
    kind: transferKindName(kindOf(transfer.kind)),
    token,
    maxAmount: transfer.maxAmount,
    quotedOutput: transfer.quotedOutput,
    minimumOutput: priced
      ? minimumOutputOf(BigInt(transfer.maxAmount), BigInt(transfer.minPrice), token.decimals)
      : null,
    status: transfer.status,
    attempts: transfer.attempts,
    amount: transfer.amount,
    transactionHash: transfer.transactionHash,
    error: transfer.lastError,
  };
}

function minimumOutputOf(amountIn: bigint, minPrice: bigint, decimalsIn: number): string {
  return swapMinimumOutput({ amountIn, minPrice, decimalsIn }).toString();
}
