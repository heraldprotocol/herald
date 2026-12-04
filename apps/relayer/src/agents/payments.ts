import { findChain } from "@hrld/core/environments";
import type { Environment } from "@hrld/core/environments";
import { agents, payments } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, desc, eq } from "drizzle-orm";
import { query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";
import type { Provider } from "../session/sessions.ts";
import { AgentNotFoundError } from "./errors.ts";

const logLength = 100;

export type LoggedPayment = {
  chain: { chainId: number; name: string; environment: Environment; explorer: string } | null;
  buyer: string;
  amount: string;
  token: { address: string; symbol?: string; decimals?: number };
  transactionHash: string;
  settledAt: string;
};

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
    return Result.ok(rows.map(present));
  });
}

function present(row: typeof payments.$inferSelect): LoggedPayment {
  const found = findChain({ chainId: row.chainId });
  const token =
    found?.chain.token.address.toLowerCase() === row.asset.toLowerCase()
      ? found.chain.token
      : { address: row.asset };
  return {
    chain: found
      ? {
          chainId: found.chain.chainId,
          name: found.chain.name,
          environment: found.environment,
          explorer: found.chain.explorer,
        }
      : null,
    buyer: row.buyer,
    amount: row.amount,
    token,
    transactionHash: row.transactionHash,
    settledAt: row.settledAt.toISOString(),
  };
}
