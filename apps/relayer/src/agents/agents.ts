import { checkAgentLabel } from "@hrld/core/agent-names";
import type { AgentNameError } from "@hrld/core/agent-names";
import { predictReceivingAddress } from "@hrld/core/receiving-addresses";
import type { Turnstile, TurnstileError } from "@hrld/core/turnstile";
import { agents, dailyCounters } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, asc, count, eq } from "drizzle-orm";
import { getAddress } from "viem";
import type { Address } from "viem";
import { query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";
import type { Provider } from "../session/sessions.ts";
import { readLimits } from "../limits.ts";
import type { Limits } from "../limits.ts";
import { sha256Hex } from "../session/secrets.ts";
import {
  AgentCreationConflictError,
  AgentLimitReachedError,
  AgentNameTakenError,
  DailyLimitReachedError,
  RateLimitedError,
  RateLimiterUnavailableError,
} from "./errors.ts";

export type Agent = { id: string; label: string; name: string; receivingAddress: Address };

export type CreateAgentError =
  | AgentNameError
  | AgentNameTakenError
  | AgentLimitReachedError
  | AgentCreationConflictError
  | DailyLimitReachedError
  | RateLimitedError
  | RateLimiterUnavailableError
  | TurnstileError
  | DatabaseError;

type Deps = { db: Database; factory: Address; ensParent: string };

export async function createAgent(
  deps: Deps & { turnstile: Turnstile; burstLimits: { ip: RateLimit; signer: RateLimit } },
  input: {
    provider: Provider;
    label: string;
    turnstileToken: string | undefined;
    remoteIp: string | undefined;
    now: Date;
  },
): Promise<Result<Agent, CreateAgentError>> {
  const { db } = deps;
  const { provider, now } = input;
  const remoteIp = input.remoteIp ?? "unknown";
  return Result.gen(async function* () {
    yield* Result.await(withinBurstLimit(deps.burstLimits.signer, "signer", provider.signer));
    yield* Result.await(withinBurstLimit(deps.burstLimits.ip, "ip", remoteIp));
    const label = yield* checkAgentLabel(input.label);
    const limits = yield* Result.await(readLimits(db));
    const agentNumber = yield* Result.await(agentCount(db, provider.id));
    if (agentNumber >= limits.agents_per_provider) {
      return Result.err(new AgentLimitReachedError({ limit: limits.agents_per_provider }));
    }
    const ipCounter = {
      counter: "agent_creations_per_ip",
      key: await sha256Hex(remoteIp),
      day: now.toISOString().slice(0, "yyyy-mm-dd".length),
    };
    const createdToday = yield* Result.await(dailyCount(db, ipCounter));
    if (createdToday >= limits.agent_creations_per_ip_per_day) {
      return Result.err(
        new DailyLimitReachedError({ limit: limits.agent_creations_per_ip_per_day }),
      );
    }
    yield* Result.await(nameIsFree(db, label));
    yield* Result.await(deps.turnstile.verify(input.turnstileToken ?? "", input.remoteIp));
    const agent: NewAgent = {
      id: crypto.randomUUID(),
      providerId: provider.id,
      agentNumber,
      label,
      receivingAddress: predictReceivingAddress({
        factory: deps.factory,
        signer: getAddress(provider.signer),
        agentNumber,
      }),
      createdAt: now,
    };
    yield* Result.await(storeAgent(db, agent, limits, ipCounter));
    return Result.ok(present(deps.ensParent, { ...agent, name: label }));
  });
}

export type NameCheckError = AgentNameError | AgentNameTakenError | DatabaseError;

export async function checkName(
  deps: Deps,
  candidate: string,
): Promise<Result<{ label: string; name: string }, NameCheckError>> {
  return Result.gen(async function* () {
    const label = yield* checkAgentLabel(candidate);
    yield* Result.await(nameIsFree(deps.db, label));
    return Result.ok({ label, name: agentName(deps.ensParent, label) });
  });
}

export async function listAgents(
  deps: Deps,
  provider: Provider,
): Promise<Result<Array<Agent>, DatabaseError>> {
  const rows = await query("list a Provider's Agents", () =>
    deps.db
      .select({ id: agents.id, name: agents.name, receivingAddress: agents.receivingAddress })
      .from(agents)
      .where(eq(agents.providerId, provider.id))
      .orderBy(asc(agents.number)),
  );
  return rows.map((list) => list.map((agent) => present(deps.ensParent, agent)));
}

async function withinBurstLimit(
  limiter: RateLimit,
  scope: "ip" | "signer",
  key: string,
): Promise<Result<void, RateLimitedError | RateLimiterUnavailableError>> {
  const outcome = await Result.tryPromise({
    try: () => limiter.limit({ key }),
    catch: (cause) => new RateLimiterUnavailableError({ cause }),
  });
  return outcome.andThen(({ success }) =>
    success ? Result.ok(undefined) : Result.err(new RateLimitedError({ scope })),
  );
}

async function nameIsFree(
  db: Database,
  label: string,
): Promise<Result<void, AgentNameTakenError | DatabaseError>> {
  const rows = await query("look up an Agent name", () =>
    db.select({ id: agents.id }).from(agents).where(eq(agents.name, label)).limit(1),
  );
  return rows.andThen(([taken]) =>
    taken ? Result.err(new AgentNameTakenError({ label })) : Result.ok(undefined),
  );
}

type DailyCounter = { counter: string; key: string; day: string };

type NewAgent = {
  id: string;
  providerId: string;
  agentNumber: number;
  label: string;
  receivingAddress: Address;
  createdAt: Date;
};

type StoreAgentError =
  | AgentNameTakenError
  | AgentLimitReachedError
  | AgentCreationConflictError
  | DailyLimitReachedError
  | DatabaseError;

async function dailyCount(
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

async function storeAgent(
  db: Database,
  agent: NewAgent,
  limits: Limits,
  counter: DailyCounter,
): Promise<Result<void, StoreAgentError>> {
  const d1 = db.$client;
  const stored = await query("store an Agent and count its creation", () =>
    d1.batch([
      d1
        .prepare(
          `INSERT INTO agents (id, provider_id, number, name, receiving_address, created_at)
          SELECT ?1, ?2, ?3, ?4, ?5, ?6
          WHERE coalesce(
            (SELECT count FROM daily_counters WHERE counter = ?7 AND key = ?8 AND day = ?9),
            0
          ) < ?10`,
        )
        .bind(
          agent.id,
          agent.providerId,
          agent.agentNumber,
          agent.label,
          agent.receivingAddress,
          agent.createdAt.getTime(),
          counter.counter,
          counter.key,
          counter.day,
          limits.agent_creations_per_ip_per_day,
        ),
      d1
        .prepare(
          `INSERT INTO daily_counters (counter, key, day, count)
          SELECT ?1, ?2, ?3, 1 WHERE EXISTS (SELECT 1 FROM agents WHERE id = ?4)
          ON CONFLICT (counter, key, day) DO UPDATE SET count = count + 1`,
        )
        .bind(counter.counter, counter.key, counter.day, agent.id),
      d1
        .prepare("DELETE FROM daily_counters WHERE counter = ?1 AND day < ?2")
        .bind(counter.counter, counter.day),
    ]),
  );
  if (stored.isOk()) {
    const [inserted] = stored.value;
    return inserted?.meta.changes === 1
      ? Result.ok(undefined)
      : Result.err(new DailyLimitReachedError({ limit: limits.agent_creations_per_ip_per_day }));
  }
  return Result.gen(async function* () {
    yield* Result.await(nameIsFree(db, agent.label));
    const agentCountNow = yield* Result.await(agentCount(db, agent.providerId));
    if (agentCountNow >= limits.agents_per_provider) {
      return Result.err(new AgentLimitReachedError({ limit: limits.agents_per_provider }));
    }
    if (agentCountNow > agent.agentNumber) {
      return Result.err(new AgentCreationConflictError());
    }
    return Result.err(stored.error);
  });
}

async function agentCount(
  db: Database,
  providerId: string,
): Promise<Result<number, DatabaseError>> {
  const rows = await query("count a Provider's Agents", () =>
    db.select({ count: count() }).from(agents).where(eq(agents.providerId, providerId)),
  );
  return rows.map(([row]) => row?.count ?? 0);
}

function present(
  ensParent: string,
  agent: { id: string; name: string; receivingAddress: string },
): Agent {
  return {
    id: agent.id,
    label: agent.name,
    name: agentName(ensParent, agent.name),
    receivingAddress: getAddress(agent.receivingAddress),
  };
}

function agentName(ensParent: string, label: string): string {
  return `${label}.${ensParent}`;
}
