import { dailyCounters, limitSettings } from "@hrld/db/schema";
import type { Result } from "better-result";
import { and, eq } from "drizzle-orm";
import { query } from "./database.ts";
import type { Database, DatabaseError } from "./database.ts";

const defaults = {
  agents_per_provider: 3,
  agent_creations_per_ip_per_day: 10,
  sign_ups_per_ip_per_day: 5,
  withdrawals_per_agent_per_day: 10,
  transfer_minimum_cents: 100,
};

export type Limits = typeof defaults;

function isLimitName(name: string): name is keyof Limits {
  return Object.hasOwn(defaults, name);
}

export async function readLimits(db: Database): Promise<Result<Limits, DatabaseError>> {
  const rows = await query("read the limit settings", () => db.select().from(limitSettings));
  return rows.map((settings) => {
    const limits = { ...defaults };
    for (const { name, value } of settings) {
      if (isLimitName(name)) {
        limits[name] = value;
      }
    }
    return limits;
  });
}

export type DailyCounter = { counter: string; key: string; day: string };

export async function dailyCount(
  db: Database,
  counter: DailyCounter,
): Promise<Result<number, DatabaseError>> {
  const rows = await query("read a daily counter", () =>
    db
      .select({ count: dailyCounters.count })
      .from(dailyCounters)
      .where(
        and(
          eq(dailyCounters.counter, counter.counter),
          eq(dailyCounters.key, counter.key),
          eq(dailyCounters.day, counter.day),
        ),
      )
      .limit(1),
  );
  return rows.map(([row]) => row?.count ?? 0);
}
