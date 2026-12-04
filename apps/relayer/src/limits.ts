import { limitSettings } from "@hrld/db/schema";
import type { Result } from "better-result";
import { query } from "./database.ts";
import type { Database, DatabaseError } from "./database.ts";

const defaults = {
  agents_per_provider: 3,
  agent_creations_per_ip_per_day: 10,
};

export type Limits = typeof defaults;

export async function readLimits(db: Database): Promise<Result<Limits, DatabaseError>> {
  const rows = await query("read the limit settings", () => db.select().from(limitSettings));
  return rows.map((settings) => {
    const limits = { ...defaults };
    for (const { name, value } of settings) {
      if (name === "agents_per_provider" || name === "agent_creations_per_ip_per_day") {
        limits[name] = value;
      }
    }
    return limits;
  });
}
