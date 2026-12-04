import { agents } from "@hrld/db/schema";
import type { Result } from "better-result";
import { eq } from "drizzle-orm";
import { getAddress } from "viem";
import type { Address } from "viem";
import { query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";

export async function receivingAddressOf(
  db: Database,
  label: string,
): Promise<Result<Address | undefined, DatabaseError>> {
  const rows = await query("look up an Agent by name", () =>
    db
      .select({ receivingAddress: agents.receivingAddress })
      .from(agents)
      .where(eq(agents.name, label))
      .limit(1),
  );
  return rows.map(([agent]) => (agent ? getAddress(agent.receivingAddress) : undefined));
}
