import {
  operatorAbi,
  runCalldata,
  swapRoute,
  TransferKind,
  transferRanAmount,
} from "@hrld/core/withdrawals";
import type { Withdrawal } from "@hrld/core/withdrawals";
import { transfers, withdrawals } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, eq } from "drizzle-orm";
import { BaseError, decodeErrorResult, getAddress, isHex } from "viem";
import type { Address, Hex, PublicClient } from "viem";
import { chainClient, findEnabledChain, relayerAccount } from "../chains/clients.ts";
import type { EnabledChain } from "../chains/clients.ts";
import { sendAsRelayer } from "../chains/relayer-chain.ts";
import { database, query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";
import type { ChainUnavailableError } from "../receiving-addresses/errors.ts";
import { readBalance } from "./balances.ts";
import { RunNotSentError, RunRefusedError } from "./errors.ts";
import { tradingApi } from "./trading-api.ts";
import { notClassic, pastDeadline, readTransfers, withdrawalOf } from "./withdrawals.ts";
import type { QuoteError, TransferRow, WithdrawalRow } from "./withdrawals.ts";

const receiptPollMs = 2000;

const firstRetryMs = 2000;

const longestRetryMs = 60_000;

const confirmationMarginSeconds = 120;

const slippageTolerance = 0.5;

type TransferProgress = { next: number | undefined; ended: boolean; delivered: boolean };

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
      yield* Result.await(endWithdrawal(db, row.id, "awaiting_approval", "expired", now));
      return Result.ok(undefined);
    }
    if (row.status === "awaiting_approval") {
      return Result.ok((row.deadline + 1) * 1000);
    }
    if (row.status !== "processing" || row.signature === null || !isHex(row.signature)) {
      return Result.ok(undefined);
    }
    const transferRows = yield* Result.await(readTransfers(db, [row.id]));
    const withdrawal = withdrawalOf(row, transferRows);
    const progress: Array<TransferProgress> = [];
    for (const transfer of transferRows) {
      progress.push(
        yield* Result.await(
          advanceTransfer(env, db, { row, withdrawal, signature: row.signature, transfer, now }),
        ),
      );
    }
    if (progress.every((transfer) => transfer.ended)) {
      const status = progress.every((transfer) => transfer.delivered) ? "completed" : "failed";
      yield* Result.await(endWithdrawal(db, row.id, "processing", status, now));
      return Result.ok(undefined);
    }
    const wakes = progress.flatMap((transfer) =>
      transfer.next === undefined ? [] : [transfer.next],
    );
    return Result.ok(wakes.length === 0 ? undefined : Math.min(...wakes));
  });
}

async function advanceTransfer(
  env: Env,
  db: Database,
  {
    row,
    withdrawal,
    signature,
    transfer,
    now,
  }: {
    row: WithdrawalRow;
    withdrawal: Withdrawal;
    signature: Hex;
    transfer: TransferRow;
    now: Date;
  },
): Promise<Result<TransferProgress, DatabaseError>> {
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const nowMs = now.getTime();
  const operator = getAddress(row.operator);
  if (transfer.status === "delivered") {
    return Result.ok({ next: undefined, ended: true, delivered: true });
  }
  const chain = findEnabledChain(env, transfer.chainId);
  const client = chain && chainClient(env, chain);
  const hash = transfer.transactionHash;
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
          status: "delivered",
          amount: amount?.toString() ?? null,
          lastError: null,
        })
      ).map(() => ({ next: undefined, ended: true, delivered: true }));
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
    transfer.kind === TransferKind.SWAP && chain && client
      ? await swapRouteFor(env, chain, client, withdrawal, transfer)
      : Result.ok<Hex, QuoteError | ChainUnavailableError>("0x");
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

async function swapRouteFor(
  env: Env,
  chain: EnabledChain,
  client: PublicClient,
  withdrawal: Withdrawal,
  transfer: TransferRow,
): Promise<Result<Hex, QuoteError | ChainUnavailableError>> {
  return Result.gen(async function* () {
    const balance = yield* Result.await(readBalance(client, chain, withdrawal.account));
    const maxAmount = BigInt(transfer.maxAmount);
    const amount = balance < maxAmount ? balance : maxAmount;
    if (amount === 0n) {
      return Result.ok<Hex>("0x");
    }
    const api = tradingApi(env, "autonomous");
    const quote = yield* Result.await(
      api.quote({
        tokenInChainId: chain.chainId,
        tokenOutChainId: chain.chainId,
        tokenIn: chain.token.address,
        tokenOut: withdrawal.destinationToken,
        amount,
        swapper: withdrawal.account,
        recipient: withdrawal.recipient,
        slippageTolerance,
        swapSource: "UNIVERSAL_ROUTER",
      }),
    );
    if (quote.routing !== "CLASSIC") {
      return Result.err(notClassic(quote.routing));
    }
    const transaction = yield* Result.await(api.swap(quote));
    return Result.ok(swapRoute({ to: transaction.to, data: transaction.data }));
  });
}

async function submitRun(
  env: Env,
  { chainId, operator, data }: { chainId: number; operator: Address; data: Hex },
): Promise<Result<Hex, RunNotSentError | RunRefusedError>> {
  const chain = findEnabledChain(env, chainId);
  const client = chain && chainClient(env, chain);
  if (!client) {
    return Result.err(new RunNotSentError({ chainId, reason: "no RPC is configured for it" }));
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
  try {
    const decoded = decodeErrorResult({ abi: operatorAbi, data });
    return `${decoded.errorName}(${(decoded.args ?? []).map(String).join(", ")})`;
  } catch {
    return undefined;
  }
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
): Promise<Result<void, DatabaseError>> {
  const ended = await query("end a Withdrawal", () =>
    db
      .update(withdrawals)
      .set({ status: to, endedAt: now })
      .where(and(eq(withdrawals.id, withdrawalId), eq(withdrawals.status, from))),
  );
  return ended.map(() => undefined);
}
