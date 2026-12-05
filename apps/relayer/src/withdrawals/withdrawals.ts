import { findChain } from "@hrld/core/environments";
import type { Token } from "@hrld/core/environments";
import { NoRouteError } from "@hrld/core/trading-api";
import type {
  AmountTooSmallError,
  TradingApiError,
  TradingApiRateLimitedError,
} from "@hrld/core/trading-api";
import {
  buildWithdrawal,
  swapMinimumOutput,
  swapMinPrice,
  TransferKind,
  transferKind,
  transferKindName,
  withdrawalToJson,
  withdrawalTypedData,
} from "@hrld/core/withdrawals";
import type { TransferKindName, Withdrawal, WithdrawalJson } from "@hrld/core/withdrawals";
import { agents, transfers, withdrawals } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  BaseError,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  erc20Abi,
  formatUnits,
  getAddress,
  isAddressEqual,
  recoverTypedDataAddress,
  zeroAddress,
} from "viem";
import type { Address, Hex, PublicClient } from "viem";
import { query } from "../database.ts";
import type { EnabledChain } from "../chains/clients.ts";
import type { Database, DatabaseError } from "../database.ts";
import { readLimits } from "../limits.ts";
import { ChainUnavailableError } from "../receiving-addresses/errors.ts";
import type { AgentNotFoundError, ChainNotFoundError } from "../receiving-addresses/errors.ts";
import { ownedAgent, readAccount, resolveTarget } from "../receiving-addresses/setup.ts";
import type { SetupDeps } from "../receiving-addresses/setup.ts";
import type { Provider } from "../session/sessions.ts";
import { readBalance } from "./balances.ts";
import { tradingApi } from "./trading-api.ts";
import { wakeWithdrawalRun } from "./wake.ts";
import {
  AlreadyApprovedError,
  NotSetUpError,
  SwapUnavailableError,
  TransferBelowMinimumError,
  UnknownTokenError,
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
  | QuoteError
  | NotSetUpError
  | TransferBelowMinimumError
  | WithdrawalLimitReachedError
  | DatabaseError;

export type ApproveError =
  | WithdrawalNotFoundError
  | WithdrawalExpiredError
  | AlreadyApprovedError
  | WrongApprovalSignerError
  | DatabaseError;

export type QuoteError =
  | NoRouteError
  | AmountTooSmallError
  | TradingApiRateLimitedError
  | TradingApiError;

export type WithdrawalRow = typeof withdrawals.$inferSelect;

export type TransferRow = typeof transfers.$inferSelect;

const dayMs = 24 * 60 * 60 * 1000;

const listLength = 20;

const slippageTolerance = 0.5;

type Plan = {
  kind: TransferKind;
  destination: Token;
  minPrice: bigint;
  quotedOutput: bigint | null;
};

export async function buildSameChainWithdrawal(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
  request: { chainId: number; token: Address; recipient: Address },
): Promise<Result<WithdrawalView, BuildError>> {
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
    const state = yield* Result.await(readAccount(deps.env, target));
    if (state.status !== "set_up") {
      return Result.err(new NotSetUpError({ chainName: chain.name }));
    }
    const limits = yield* Result.await(readLimits(deps.db));
    const balance = yield* Result.await(readBalance(client, chain, agent.account));
    if (
      balance * 100n <
      BigInt(limits.transfer_minimum_cents) * 10n ** BigInt(chain.token.decimals)
    ) {
      return Result.err(
        new TransferBelowMinimumError({
          chainName: chain.name,
          minimumCents: limits.transfer_minimum_cents,
          balance: `${formatUnits(balance, chain.token.decimals)} ${chain.token.symbol}`,
        }),
      );
    }
    const recipient = getAddress(request.recipient);
    const plan: Plan = swapping
      ? yield* Result.await(
          planSwap(deps.env, chain, client, {
            account: agent.account,
            token: getAddress(request.token),
            amount: balance,
            recipient,
          }),
        )
      : { kind: TransferKind.TRANSFER, destination: chain.token, minPrice: 0n, quotedOutput: null };
    const id = crypto.randomUUID();
    const now = deps.now();
    const withdrawal = buildWithdrawal({
      account: agent.account,
      nonce: BigInt(`0x${id.replaceAll("-", "")}`),
      builtAt: now,
      destinationChainId: BigInt(chain.chainId),
      destinationToken: plan.destination.address,
      recipient,
      transfers: [
        {
          chainId: BigInt(chain.chainId),
          kind: plan.kind,
          token: chain.token.address,
          maxAmount: balance,
          minPrice: plan.minPrice,
        },
      ],
    });
    const operator = getAddress(deps.env.OPERATOR_ADDRESS);
    yield* Result.await(
      storeWithdrawal(deps.db, {
        id,
        agentId,
        operator,
        withdrawal,
        destination: plan.destination,
        quotedOutput: plan.quotedOutput,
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
      destinationSymbol: plan.destination.symbol,
      destinationDecimals: plan.destination.decimals,
      recipient: withdrawal.recipient,
      signature: null,
      createdAt: now,
      approvedAt: null,
      endedAt: null,
    };
    const transferRows = withdrawal.transfers.map((transfer, index): TransferRow => ({
      withdrawalId: id,
      index,
      chainId: Number(transfer.chainId),
      kind: transfer.kind,
      token: transfer.token,
      maxAmount: transfer.maxAmount.toString(),
      minPrice: transfer.minPrice.toString(),
      quotedOutput: plan.quotedOutput?.toString() ?? null,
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

async function planSwap(
  env: Env,
  chain: EnabledChain,
  client: PublicClient,
  request: { account: Address; token: Address; amount: bigint; recipient: Address },
): Promise<Result<Plan, UnknownTokenError | ChainUnavailableError | QuoteError>> {
  return Result.gen(async function* () {
    const destination = yield* Result.await(readToken(chain, client, request.token));
    const quote = yield* Result.await(
      tradingApi(env, "human_mediated").quote({
        tokenInChainId: chain.chainId,
        tokenOutChainId: chain.chainId,
        tokenIn: chain.token.address,
        tokenOut: destination.address,
        amount: request.amount,
        swapper: request.account,
        recipient: request.recipient,
        slippageTolerance,
        swapSource: "UNIVERSAL_ROUTER",
      }),
    );
    if (quote.routing !== "CLASSIC") {
      return Result.err(notClassic(quote.routing));
    }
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

export function notClassic(routing: string): NoRouteError {
  return new NoRouteError({
    endpoint: "/quote",
    status: 200,
    errorCode: undefined,
    detail: `the Trading API offered a ${routing} route, and a same-chain swap needs CLASSIC`,
    requestId: undefined,
  });
}

async function readToken(
  chain: EnabledChain,
  client: PublicClient,
  token: Address,
): Promise<Result<Token, UnknownTokenError | ChainUnavailableError>> {
  if (isAddressEqual(token, zeroAddress)) {
    return Result.ok(chain.native);
  }
  const read = await Result.tryPromise({
    try: () =>
      Promise.all([
        client.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
        client.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }),
      ]),
    catch: (cause) =>
      cause instanceof BaseError &&
      cause.walk(
        (error) =>
          error instanceof ContractFunctionZeroDataError ||
          error instanceof ContractFunctionRevertedError,
      )
        ? new UnknownTokenError({ chainName: chain.name, token })
        : new ChainUnavailableError({ chainName: chain.name, cause }),
  });
  return read.map(([decimals, symbol]) => ({ address: token, symbol, decimals }));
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
    quotedOutput,
    now,
    limit,
  }: {
    id: string;
    agentId: string;
    operator: Address;
    withdrawal: Withdrawal;
    destination: Token;
    quotedOutput: bigint | null;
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
            quotedOutput?.toString() ?? null,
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
  return {
    id: row.id,
    agentId: row.agentId,
    status,
    transfersEnded: transferRows.filter(
      (transfer) => transfer.status === "delivered" || (ended && transfer.status === "failed"),
    ).length,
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
  const token = knownToken(transfer.chainId, transfer.token);
  const found = findChain({ chainId: transfer.chainId });
  const swap = transfer.kind === TransferKind.SWAP && "decimals" in token;
  return {
    index: transfer.index,
    chainId: transfer.chainId,
    chainName: found?.chain.name ?? null,
    explorer: found?.chain.explorer ?? null,
    kind: transferKindName(kindOf(transfer.kind)),
    token,
    maxAmount: transfer.maxAmount,
    quotedOutput: transfer.quotedOutput,
    minimumOutput: swap
      ? swapMinimumOutput({
          amountIn: BigInt(transfer.maxAmount),
          minPrice: BigInt(transfer.minPrice),
          decimalsIn: token.decimals,
        }).toString()
      : null,
    status: transfer.status,
    attempts: transfer.attempts,
    amount: transfer.amount,
    transactionHash: transfer.transactionHash,
    error: transfer.lastError,
  };
}
