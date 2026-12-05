import { limitSettings } from "@hrld/db/schema";
import type { Result } from "better-result";
import { query } from "./database.ts";
import type { Database, DatabaseError } from "./database.ts";

const defaults = {
  agents_per_provider: 3,
  agent_creations_per_ip_per_day: 10,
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
