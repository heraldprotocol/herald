import { operatorAbi, runCalldata, TransferKind, transferRanAmount } from "@hrld/core/withdrawals";
import type { Withdrawal } from "@hrld/core/withdrawals";
import { transfers, withdrawals } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, eq } from "drizzle-orm";
import {
  BaseError,
  decodeErrorResult,
  getAddress,
  isHex,
  TransactionReceiptNotFoundError,
} from "viem";
import type { Address, Hex, PublicClient } from "viem";
import {
  chainClient,
  findEnabledChain,
  relayerAccount,
  unavailableReason,
} from "../chains/clients.ts";
import type { EnabledChain } from "../chains/clients.ts";
import { sendAsRelayer } from "../chains/relayer-chain.ts";
import { database, query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";
import type { ChainUnavailableError } from "../receiving-addresses/errors.ts";
import { readBalance } from "./balances.ts";
import { RunNotSentError, RunRefusedError } from "./errors.ts";
import type { SwapValueError } from "./errors.ts";
import { depositStatus } from "./across.ts";
import { bridgeRouteNow } from "./bridges.ts";
import type { BridgeQuoteError } from "./bridges.ts";
import { swapRouteNow } from "./swaps.ts";
import type { SwapQuoteError } from "./trading-api.ts";
import { finalMarginSeconds, pastDeadline, readTransfers, withdrawalOf } from "./withdrawals.ts";
import type { TransferRow, WithdrawalRow } from "./withdrawals.ts";

const receiptPollMs = 2000;

const firstRetryMs = 2000;

const longestRetryMs = 60_000;

const confirmationMarginSeconds = 120;

const bridgePollMs = 5000;

const lateBridgePollMs = 60_000;

const unreadableChainPollMs = 60_000;

const lateBridgeFollowSeconds = 8 * 60 * 60;

const notStartedBridge = "The final Transfer ran before this bridge started.";

type TransferProgress = { next: number | undefined; ended: boolean; delivered: boolean };

type TransferContext = {
  row: WithdrawalRow;
  withdrawal: Withdrawal;
  signature: Hex;
  transfer: TransferRow;
  now: Date;
};

export async function advanceWithdrawal(
  env: Env,
  withdrawalId: string,
  now: Date,
): Promise<Result<number | undefined, DatabaseError>> {
  const db = database(env.DB);
  return Result.gen(async function* () {
    const [row] = yield* Result.await(
      query("read a Withdrawal to advance it", () =>
        db.select().from(withdrawals).where(eq(withdrawals.id, withdrawalId)).limit(1),
      ),
    );
    if (!row) {
      return Result.ok(undefined);
    }
    if (pastDeadline(row, now)) {
      yield* Result.await(endWithdrawal(db, row.id, "awaiting_approval", "expired", now, null));
      return Result.ok(undefined);
    }
    if (row.status === "awaiting_approval") {
      return Result.ok((row.deadline + 1) * 1000);
    }
    if (row.signature === null || !isHex(row.signature)) {
      return Result.ok(undefined);
    }
    const signature = row.signature;
    const transferRows = yield* Result.await(readTransfers(db, [row.id]));
    const withdrawal = withdrawalOf(row, transferRows);
    const context = (transfer: TransferRow): TransferContext => ({
      row,
      withdrawal,
      signature,
      transfer,
      now,
    });
    const bridgeRows = transferRows.filter((transfer) => transfer.kind === TransferKind.BRIDGE);
    if (row.status === "completed" || row.status === "failed") {
      return followLateBridges(env, db, bridgeRows.map(context), now);
    }
    if (row.status !== "processing") {
      return Result.ok(undefined);
    }
    const finalRow = transferRows.findLast((transfer) => transfer.kind !== TransferKind.BRIDGE);
    if (!finalRow) {
      return Result.ok(undefined);
    }
    const nowSeconds = Math.floor(now.getTime() / 1000);
    const finalAt = row.deadline - finalMarginSeconds;
    const finalDue = finalRow.attempts > 0 || nowSeconds >= finalAt;
    const bridgeProgress = yield* Result.await(
      all(
        bridgeRows.map((transfer) =>
          finalDue && !startedBridge(transfer)
            ? endUnstarted(db, transfer)
            : advanceTransfer(env, db, context(transfer)),
        ),
      ),
    );
    const ready = finalDue || bridgeProgress.every((progress) => progress.ended);
    const finalProgress = ready
      ? yield* Result.await(advanceTransfer(env, db, context(finalRow)))
      : { next: (finalAt + 1) * 1000, ended: false, delivered: false };
    if (finalProgress.ended) {
      const delivered =
        bridgeProgress.filter((progress) => progress.delivered).length +
        (finalProgress.delivered ? 1 : 0);
      yield* Result.await(
        endWithdrawal(
          db,
          row.id,
          "processing",
          finalProgress.delivered ? "completed" : "failed",
          now,
          delivered,
        ),
      );
      const following = bridgeProgress.some((progress) => !progress.ended);
      return Result.ok(following ? now.getTime() + bridgePollMs : undefined);
    }
    const wakes = [...bridgeProgress, finalProgress].flatMap((progress) =>
      progress.next === undefined ? [] : [progress.next],
    );
    return Result.ok(wakes.length === 0 ? undefined : Math.min(...wakes));
  });
}

function notMined(error: unknown): boolean {
  const cause = error instanceof Error && "cause" in error ? error.cause : error;
  return (
    cause instanceof BaseError &&
    cause.walk((inner) => inner instanceof TransactionReceiptNotFoundError) !== null
  );
}

function startedBridge(transfer: TransferRow): boolean {
  return transfer.status !== "pending" && transfer.status !== "failed";
}

async function all(
  advancing: Array<Promise<Result<TransferProgress, DatabaseError>>>,
): Promise<Result<Array<TransferProgress>, DatabaseError>> {
  const results = await Promise.all(advancing);
  const progress: Array<TransferProgress> = [];
  for (const result of results) {
    if (result.isErr()) {
      return Result.err(result.error);
    }
    progress.push(result.value);
  }
  return Result.ok(progress);
}

async function endUnstarted(
  db: Database,
  transfer: TransferRow,
): Promise<Result<TransferProgress, DatabaseError>> {
  if (transfer.status === "failed" && transfer.lastError === notStartedBridge) {
    return Result.ok({ next: undefined, ended: true, delivered: false });
  }
  return (
    await updateTransfer(db, transfer, { status: "failed", lastError: notStartedBridge })
  ).map(() => ({ next: undefined, ended: true, delivered: false }));
}

async function followLateBridges(
  env: Env,
  db: Database,
  bridges: Array<TransferContext>,
  now: Date,
): Promise<Result<number | undefined, DatabaseError>> {
  const open = bridges.filter(
    ({ transfer, row }) =>
      (transfer.status === "bridging" || transfer.status === "submitted") &&
      Math.floor(now.getTime() / 1000) <= row.deadline + lateBridgeFollowSeconds,
  );
  const progress = await all(open.map((bridge) => advanceTransfer(env, db, bridge)));
  return progress.map((list) =>
    list.some((each) => !each.ended) ? now.getTime() + lateBridgePollMs : undefined,
  );
}

async function advanceTransfer(
  env: Env,
  db: Database,
  { row, withdrawal, signature, transfer, now }: TransferContext,
): Promise<Result<TransferProgress, DatabaseError>> {
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const nowMs = now.getTime();
  const operator = getAddress(row.operator);
  const bridge = transfer.kind === TransferKind.BRIDGE;
  if (transfer.status === "delivered") {
    return Result.ok({ next: undefined, ended: true, delivered: true });
  }
  if (transfer.status === "refunded") {
    return Result.ok({ next: undefined, ended: true, delivered: false });
  }
  const hash = transfer.transactionHash;
  if (transfer.status === "bridging" && isHex(hash)) {
    return followBridge(db, transfer, hash, nowMs);
  }
  const chain = findEnabledChain(env, transfer.chainId);
  const client = chain && chainClient(env, chain);
  if (transfer.status === "submitted" && !client && isHex(hash)) {
    return Result.ok({ next: nowMs + unreadableChainPollMs, ended: false, delivered: false });
  }
  if (transfer.status === "submitted" && client && isHex(hash)) {
    const receipt = await Result.tryPromise(() => client.getTransactionReceipt({ hash }));
    if (receipt.isOk() && receipt.value.status === "success") {
      const amount = transferRanAmount(receipt.value.logs, {
        withdrawal,
        index: BigInt(transfer.index),
        operator,
      });
      return (
        await updateTransfer(db, transfer, {
          status: bridge ? "bridging" : "delivered",
          amount: amount?.toString() ?? null,
          lastError: null,
        })
      ).map(() =>
        bridge
          ? { next: nowMs + bridgePollMs, ended: false, delivered: false }
          : { next: undefined, ended: true, delivered: true },
      );
    }
    if (receipt.isOk()) {
      return (
        await updateTransfer(db, transfer, {
          status: "failed",
          lastError: "The transaction reverted onchain.",
        })
      ).map(() => ({
        next: retryAt(nowMs, transfer.attempts, row.deadline),
        ended: false,
        delivered: false,
      }));
    }
    if (nowSeconds <= row.deadline + confirmationMarginSeconds) {
      return Result.ok({ next: nowMs + receiptPollMs, ended: false, delivered: false });
    }
    if (bridge && !notMined(receipt.error)) {
      return Result.ok({ next: nowMs + lateBridgePollMs, ended: false, delivered: false });
    }
    return (
      await updateTransfer(db, transfer, {
        status: "failed",
        lastError: "The transaction never confirmed before the deadline.",
      })
    ).map(() => ({ next: undefined, ended: true, delivered: false }));
  }
  if (nowSeconds > row.deadline) {
    return (
      await updateTransfer(db, transfer, {
        status: "failed",
        lastError: transfer.lastError ?? "The deadline passed before the Transfer ran.",
      })
    ).map(() => ({ next: undefined, ended: true, delivered: false }));
  }
  const attempts = transfer.attempts + 1;
  const route =
    chain && client
      ? await routeFor(env, chain, client, withdrawal, transfer)
      : Result.ok<Hex, RouteError>("0x");
  if (route.isErr()) {
    return (
      await updateTransfer(db, transfer, {
        status: "failed",
        attempts,
        lastError: route.error.message,
      })
    ).map(() => ({ next: retryAt(nowMs, attempts, row.deadline), ended: false, delivered: false }));
  }
  const sent = await submitRun(env, {
    chainId: transfer.chainId,
    operator,
    data: runCalldata({ withdrawal, index: BigInt(transfer.index), route: route.value, signature }),
  });
  if (sent.isErr()) {
    return (
      await updateTransfer(db, transfer, {
        status: "failed",
        attempts,
        lastError: sent.error.message,
      })
    ).map(() => ({ next: retryAt(nowMs, attempts, row.deadline), ended: false, delivered: false }));
  }
  return (
    await updateTransfer(db, transfer, {
      status: "submitted",
      attempts,
      transactionHash: sent.value,
      submittedAt: now,
      lastError: null,
    })
  ).map(() => ({ next: nowMs + receiptPollMs, ended: false, delivered: false }));
}

async function followBridge(
  db: Database,
  transfer: TransferRow,
  hash: Hex,
  nowMs: number,
): Promise<Result<TransferProgress, DatabaseError>> {
  const status = await depositStatus(transfer.chainId, hash);
  if (status.isErr()) {
    console.error(status.error.message, status.error.cause);
    return Result.ok({ next: nowMs + bridgePollMs, ended: false, delivered: false });
  }
  if (status.value === "pending") {
    return Result.ok({ next: nowMs + bridgePollMs, ended: false, delivered: false });
  }
  const delivered = status.value === "filled";
  return (await updateTransfer(db, transfer, { status: delivered ? "delivered" : "refunded" })).map(
    () => ({ next: undefined, ended: true, delivered }),
  );
}

type RouteError = SwapQuoteError | BridgeQuoteError | SwapValueError | ChainUnavailableError;

async function routeFor(
  env: Env,
  chain: EnabledChain,
  client: PublicClient,
  withdrawal: Withdrawal,
  transfer: TransferRow,
): Promise<Result<Hex, RouteError>> {
  if (transfer.kind === TransferKind.SWAP) {
    return swapRouteFor(env, chain, client, withdrawal, transfer);
  }
  if (transfer.kind !== TransferKind.BRIDGE) {
    return Result.ok("0x");
  }
  const destination = findEnabledChain(env, Number(withdrawal.destinationChainId));
  if (!destination) {
    return Result.ok("0x");
  }
  return Result.gen(async function* () {
    const balance = yield* Result.await(readBalance(client, chain, withdrawal.account));
    const maxAmount = BigInt(transfer.maxAmount);
    const amount = balance < maxAmount ? balance : maxAmount;
    if (amount === 0n) {
      return Result.ok<Hex>("0x");
    }
    return bridgeRouteNow(env, { account: withdrawal.account, source: chain, destination, amount });
  });
}

async function swapRouteFor(
  env: Env,
  chain: EnabledChain,
  client: PublicClient,
  withdrawal: Withdrawal,
  transfer: TransferRow,
): Promise<Result<Hex, SwapQuoteError | SwapValueError | ChainUnavailableError>> {
  return Result.gen(async function* () {
    const balance = yield* Result.await(readBalance(client, chain, withdrawal.account));
    const maxAmount = BigInt(transfer.maxAmount);
    const amount = balance < maxAmount ? balance : maxAmount;
    if (amount === 0n) {
      return Result.ok<Hex>("0x");
    }
    return swapRouteNow(env, chain, {
      account: withdrawal.account,
      recipient: withdrawal.recipient,
      tokenOut: withdrawal.destinationToken,
      amount,
    });
  });
}

async function submitRun(
  env: Env,
  { chainId, operator, data }: { chainId: number; operator: Address; data: Hex },
): Promise<Result<Hex, RunNotSentError | RunRefusedError>> {
  const chain = findEnabledChain(env, chainId);
  const client = chain && chainClient(env, chain);
  if (!client) {
    return Result.err(new RunNotSentError({ chainId, reason: unavailableReason(env, chainId) }));
  }
  const estimate = await Result.tryPromise(() =>
    client.estimateGas({ account: relayerAccount(env).address, to: operator, data }),
  );
  if (estimate.isErr()) {
    return Result.err(new RunRefusedError({ chainId, reason: reason(estimate.error) }));
  }
  const sent = await sendAsRelayer(env, {
    chainId,
    to: operator,
    data,
    gas: (estimate.value * 5n) / 4n,
  });
  return sent.mapError((error) => new RunNotSentError({ chainId, reason: error.reason }));
}

function reason(error: unknown): string {
  const operatorError = decodeOperatorError(error);
  if (operatorError !== undefined) {
    return operatorError;
  }
  const cause = error instanceof Error && "cause" in error ? error.cause : error;
  if (cause instanceof BaseError) {
    return cause.shortMessage;
  }
  return error instanceof BaseError ? error.shortMessage : String(error);
}

function decodeOperatorError(error: unknown): string | undefined {
  if (!(error instanceof BaseError)) {
    return undefined;
  }
  const withData = error.walk((inner) => {
    const data: unknown =
      inner !== null && typeof inner === "object" && "data" in inner ? inner.data : undefined;
    return typeof data === "string" && isHex(data) && data.length >= 10;
  });
  const data: unknown =
    withData !== null && typeof withData === "object" && "data" in withData
      ? withData.data
      : undefined;
  if (typeof data !== "string" || !isHex(data)) {
    return undefined;
  }
  return Result.try(() => decodeErrorResult({ abi: operatorAbi, data }))
    .map((decoded) => `${decoded.errorName}(${(decoded.args ?? []).map(String).join(", ")})`)
    .unwrapOr(undefined);
}

function retryAt(nowMs: number, attempts: number, deadline: number): number {
  const delay = Math.min(firstRetryMs * 2 ** Math.max(attempts - 1, 0), longestRetryMs);
  return Math.min(nowMs + delay, (deadline + 1) * 1000);
}

async function updateTransfer(
  db: Database,
  transfer: TransferRow,
  changes: Partial<Omit<TransferRow, "withdrawalId" | "index">>,
): Promise<Result<void, DatabaseError>> {
  const updated = await query("update a Transfer's status", () =>
    db
      .update(transfers)
      .set(changes)
      .where(
        and(eq(transfers.withdrawalId, transfer.withdrawalId), eq(transfers.index, transfer.index)),
      ),
  );
  return updated.map(() => undefined);
}

async function endWithdrawal(
  db: Database,
  withdrawalId: string,
  from: WithdrawalRow["status"],
  to: WithdrawalRow["status"],
  now: Date,
  transfersDelivered: number | null,
): Promise<Result<void, DatabaseError>> {
  const ended = await query("end a Withdrawal", () =>
    db
      .update(withdrawals)
      .set({ status: to, endedAt: now, transfersDelivered })
      .where(and(eq(withdrawals.id, withdrawalId), eq(withdrawals.status, from))),
  );
  return ended.map(() => undefined);
}
