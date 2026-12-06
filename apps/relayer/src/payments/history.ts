import { chains } from "@hrld/core/environments";
import type { Environment } from "@hrld/core/environments";
import { agents, payments } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, desc, eq, gte, inArray, lt, lte, or, sql } from "drizzle-orm";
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

export type Range = { from: Date; to: Date };

export type Cursor = { range: Range; settledAt: Date; id: string };

export type PaymentsPage = {
  payments: Array<LoggedPayment & { agentId: string }>;
  nextCursor: string | null;
};

export type TokenTotal = { token: PaymentToken; amount: string; count: number };

export type DayTotals = { day: string; totals: Array<TokenTotal> };

export const maxRangeDays = 30;

const lowAmountDigits = 9;

export function isTimeZone(name: string): boolean {
  return Result.try(() => new Intl.DateTimeFormat("en-US", { timeZone: name })).isOk();
}

function zoned(at: Date, timeZone: string): Temporal.ZonedDateTime {
  return Temporal.Instant.fromEpochMilliseconds(at.getTime()).toZonedDateTimeISO(timeZone);
}

export function rangeOf(
  bounds: { from?: Date | undefined; to?: Date | undefined },
  timeZone: string,
  now: Date,
): Result<Range, string> {
  const to =
    bounds.to ?? new Date(zoned(now, timeZone).startOfDay().add({ days: 1 }).epochMilliseconds);
  const from =
    bounds.from ?? new Date(zoned(to, timeZone).subtract({ days: maxRangeDays }).epochMilliseconds);
  if (to < from) {
    return Result.err("`to` is before `from`.");
  }
  if (to.getTime() > zoned(from, timeZone).add({ days: maxRangeDays }).epochMilliseconds) {
    return Result.err(`The range is longer than ${maxRangeDays} days in ${timeZone}.`);
  }
  return Result.ok({ from, to });
}

export function issuedFor(cursor: Cursor, range: Range): boolean {
  return (
    cursor.range.from.getTime() === range.from.getTime() &&
    cursor.range.to.getTime() === range.to.getTime() &&
    cursor.settledAt >= range.from &&
    cursor.settledAt < range.to
  );
}

export function encodeCursor(cursor: Cursor): string {
  const parts = [cursor.range.from, cursor.range.to, cursor.settledAt].map((at) => at.getTime());
  return btoa([...parts, cursor.id].join("."))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function decodeCursor(text: string): Cursor | undefined {
  const decoded = Result.try(() => atob(text.replaceAll("-", "+").replaceAll("_", "/")));
  if (decoded.isErr()) {
    return undefined;
  }
  const match = /^(-?\d{1,15})\.(-?\d{1,15})\.(-?\d{1,15})\.([\w-]{1,64})$/.exec(decoded.value);
  if (!match?.[1] || !match[2] || !match[3] || !match[4]) {
    return undefined;
  }
  return {
    range: { from: new Date(Number(match[1])), to: new Date(Number(match[2])) },
    settledAt: new Date(Number(match[3])),
    id: match[4],
  };
}

export async function listPayments(
  db: Database,
  provider: Provider,
  options: PaymentFilter & { range: Range; cursor: Cursor | undefined },
): Promise<Result<PaymentsPage, AgentNotFoundError | DatabaseError>> {
  return Result.gen(async function* () {
    const agentIds = yield* Result.await(ownedAgentIds(db, provider, options.agentId));
    const { range, cursor } = options;
    const [first, ...rest] = agentIds.map((agentId) =>
      db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.agentId, agentId),
            gte(payments.settledAt, range.from),
            cursor === undefined
              ? lt(payments.settledAt, range.to)
              : and(
                  lte(payments.settledAt, cursor.settledAt),
                  or(lt(payments.settledAt, cursor.settledAt), lt(payments.id, cursor.id)),
                ),
            onChainsOf(options.environment),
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
          ? encodeCursor({ range, settledAt: last.settledAt, id: last.id })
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
  options: PaymentFilter & { range: Range; timeZone: string },
): Promise<Result<{ days: Array<DayTotals> }, AgentNotFoundError | DatabaseError>> {
  return Result.gen(async function* () {
    const agentIds = yield* Result.await(ownedAgentIds(db, provider, options.agentId));
    const { from, to } = options.range;
    const starts: Array<Temporal.ZonedDateTime> = [];
    for (
      let start = zoned(from, options.timeZone).startOfDay();
      start.epochMilliseconds < to.getTime();
      start = start.add({ days: 1 })
    ) {
      starts.push(start);
    }
    const days = starts.map((start) => ({
      day: start.toPlainDate().toString(),
      totals: new Map<string, { token: PaymentToken; amount: bigint; count: number }>(),
    }));
    const ends = starts.slice(1).map((start) => start.epochMilliseconds);
    const rows =
      agentIds.length === 0
        ? []
        : yield* Result.await(
            query("sum a Provider's Payments per day", () => {
              const day =
                ends.length === 0
                  ? sql<number>`0`
                  : sql<number>`case ${sql.join(
                      ends.map(
                        (end, index) =>
                          sql`when ${payments.settledAt} < ${sql.raw(end.toString())} then ${sql.raw(index.toString())}`,
                      ),
                      sql` `,
                    )} else ${sql.raw(ends.length.toString())} end`;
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
                    gte(payments.settledAt, from),
                    lt(payments.settledAt, to),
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
