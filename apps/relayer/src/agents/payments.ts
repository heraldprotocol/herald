import { agents, payments } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, desc, eq } from "drizzle-orm";
import { query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";
import { presentPayment } from "../payments/present.ts";
import type { LoggedPayment } from "../payments/present.ts";
import type { Provider } from "../session/sessions.ts";
import { AgentNotFoundError } from "./errors.ts";

const logLength = 100;

export async function paymentLog(
  db: Database,
  provider: Provider,
  agentId: string,
): Promise<Result<Array<LoggedPayment>, AgentNotFoundError | DatabaseError>> {
  return Result.gen(async function* () {
    const [agent] = yield* Result.await(
      query("look up a Provider's Agent", () =>
        db
          .select({ id: agents.id })
          .from(agents)
          .where(and(eq(agents.id, agentId), eq(agents.providerId, provider.id)))
          .limit(1),
      ),
    );
    if (!agent) {
      return Result.err(new AgentNotFoundError({ agentId }));
    }
    const rows = yield* Result.await(
      query("read an Agent's payment log", () =>
        db
          .select()
          .from(payments)
          .where(eq(payments.agentId, agent.id))
          .orderBy(desc(payments.settledAt))
          .limit(logLength),
      ),
    );
    return Result.ok(rows.map(presentPayment));
  });
}
