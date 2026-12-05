import { chains } from "@hrld/core/environments";
import type { Environment } from "@hrld/core/environments";
import { agents, payments } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import { query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";
import type { Provider } from "../session/sessions.ts";
import { AgentNotFoundError } from "../agents/errors.ts";
import { presentPayment, presentToken } from "./present.ts";
import type { LoggedPayment, PaymentToken } from "./present.ts";

const pageSize = 25;

export type PaymentFilter = {
  agentId: string | undefined;
  environment: Environment | undefined;
};

export type Cursor = { settledAt: Date; id: string };

export type PaymentsPage = {
  payments: Array<LoggedPayment & { agentId: string }>;
  nextCursor: string | null;
};

export const periods = [7, 30, 90] as const;

export type Period = (typeof periods)[number];

export type TokenTotal = { token: PaymentToken; amount: string; count: number };

export type DayTotals = { day: string; totals: Array<TokenTotal> };

const dayMs = 86_400_000;

const lowAmountDigits = 9;

export function encodeCursor(cursor: Cursor): string {
  return btoa(`${cursor.settledAt.getTime()}.${cursor.id}`)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function decodeCursor(text: string): Cursor | undefined {
  const decoded = Result.try(() => atob(text.replaceAll("-", "+").replaceAll("_", "/")));
  if (decoded.isErr()) {
    return undefined;
  }
  const match = /^(\d{1,15})\.([\w-]{1,64})$/.exec(decoded.value);
  if (!match?.[1] || !match[2]) {
    return undefined;
  }
  return { settledAt: new Date(Number(match[1])), id: match[2] };
}

export async function listPayments(
  db: Database,
  provider: Provider,
  options: PaymentFilter & { cursor: Cursor | undefined },
): Promise<Result<PaymentsPage, AgentNotFoundError | DatabaseError>> {
  return Result.gen(async function* () {
    const agentIds = yield* Result.await(ownedAgentIds(db, provider, options.agentId));
    const { cursor } = options;
    const [first, ...rest] = agentIds.map((agentId) =>
      db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.agentId, agentId),
            onChainsOf(options.environment),
            cursor === undefined
              ? undefined
              : or(
                  lt(payments.settledAt, cursor.settledAt),
                  and(eq(payments.settledAt, cursor.settledAt), lt(payments.id, cursor.id)),
                ),
          ),
        )
        .orderBy(desc(payments.settledAt), desc(payments.id))
        .limit(pageSize + 1),
    );
    if (first === undefined) {
      return Result.ok({ payments: [], nextCursor: null });
    }
    const perAgent = yield* Result.await(
      query("read a Provider's Payments", () => db.batch([first, ...rest])),
    );
    const rows = perAgent
      .flat()
      .sort(
        (a, b) =>
          b.settledAt.getTime() - a.settledAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
      )
      .slice(0, pageSize + 1);
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return Result.ok({
      payments: page.map((row) => ({ agentId: row.agentId, ...presentPayment(row) })),
      nextCursor:
        rows.length > pageSize && last
          ? encodeCursor({ settledAt: last.settledAt, id: last.id })
          : null,
    });
  });
}

function onChainsOf(environment: Environment | undefined) {
  return environment === undefined
    ? undefined
    : inArray(
        payments.chainId,
        chains[environment].map((chain) => chain.chainId),
      );
}

async function ownedAgentIds(
  db: Database,
  provider: Provider,
  agentId: string | undefined,
): Promise<Result<Array<string>, AgentNotFoundError | DatabaseError>> {
  const owned = await query("list a Provider's Agents", () =>
    db.select({ id: agents.id }).from(agents).where(eq(agents.providerId, provider.id)),
  );
  return owned.andThen((list) => {
    const ids = list.map((agent) => agent.id);
    if (agentId === undefined) {
      return Result.ok(ids);
    }
    return ids.includes(agentId)
      ? Result.ok([agentId])
      : Result.err(new AgentNotFoundError({ agentId }));
  });
}

export async function paymentTotals(
  db: Database,
  provider: Provider,
  options: PaymentFilter & { days: Period; now: Date },
): Promise<Result<{ days: Array<DayTotals> }, AgentNotFoundError | DatabaseError>> {
  return Result.gen(async function* () {
    const agentIds = yield* Result.await(ownedAgentIds(db, provider, options.agentId));
    const end =
      Date.UTC(options.now.getUTCFullYear(), options.now.getUTCMonth(), options.now.getUTCDate()) +
      dayMs;
    const start = end - options.days * dayMs;
    const days = Array.from({ length: options.days }, (_, index) => ({
      day: new Date(start + index * dayMs).toISOString().slice(0, 10),
      totals: new Map<string, { token: PaymentToken; amount: bigint; count: number }>(),
    }));
    const rows =
      agentIds.length === 0
        ? []
        : yield* Result.await(
            query("sum a Provider's Payments per day", () => {
              const day = sql<number>`cast((${payments.settledAt} - ${start}) / ${dayMs} as integer)`;
              return db
                .select({
                  day,
                  chainId: payments.chainId,
                  asset: payments.asset,
                  count: sql<number>`count(*)`,
                  high: sql<string>`cast(sum(cast(substr(${payments.amount}, 1, length(${payments.amount}) - ${lowAmountDigits}) as integer)) as text)`,
                  low: sql<string>`cast(sum(cast(substr(${payments.amount}, -${lowAmountDigits}) as integer)) as text)`,
                })
                .from(payments)
                .where(
                  and(
                    inArray(payments.agentId, agentIds),
                    onChainsOf(options.environment),
                    gte(payments.settledAt, new Date(start)),
                    lt(payments.settledAt, new Date(end)),
                  ),
                )
                .groupBy(day, payments.chainId, payments.asset);
            }),
          );
    for (const row of rows) {
      const bucket = days[row.day];
      if (bucket === undefined) {
        continue;
      }
      const token = presentToken(row.chainId, row.asset);
      const key = [token.address.toLowerCase(), token.symbol, token.decimals].join(":");
      const amount = BigInt(row.high) * 10n ** BigInt(lowAmountDigits) + BigInt(row.low);
      const total = bucket.totals.get(key);
      bucket.totals.set(key, {
        token,
        amount: (total?.amount ?? 0n) + amount,
        count: (total?.count ?? 0) + row.count,
      });
    }
    return Result.ok({
      days: days.map((bucket) => ({
        day: bucket.day,
        totals: [...bucket.totals.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([, total]) => ({ ...total, amount: total.amount.toString() })),
      })),
    });
  });
}
