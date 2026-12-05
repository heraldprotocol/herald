import { hashApiKey } from "@hrld/core/api-keys";
import { providers, sessions, signInNonces } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, eq, gt, lte } from "drizzle-orm";
import type { Hex } from "viem";
import { query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";
import { dailyCount, readLimits } from "../limits.ts";
import type { DailyCounter } from "../limits.ts";
import {
  NotSignedInError,
  SignInNonceRefusedError,
  SignUpDailyLimitReachedError,
  SignUpRateLimitedError,
  SignUpRateLimiterUnavailableError,
} from "./errors.ts";
import type { SignInMessageError } from "./errors.ts";
import { randomNonce, randomToken, sha256Hex } from "./secrets.ts";
import { checkSignInMessage } from "./siwe.ts";

const nonceLifetimeMs = 10 * 60_000;

export const sessionLifetimeMs = 30 * 24 * 60 * 60_000;

export type Provider = { id: string; signer: string };

export type SignedIn = {
  provider: Provider;
  apiKey: string | undefined;
  sessionToken: string;
};

export type SignInError =
  | SignInMessageError
  | SignInNonceRefusedError
  | SignUpRateLimitedError
  | SignUpRateLimiterUnavailableError
  | SignUpDailyLimitReachedError
  | DatabaseError;

type SignUpAllowance = { counter: DailyCounter; limit: number };

export async function issueNonce(db: Database, now: Date): Promise<Result<string, DatabaseError>> {
  const nonce = randomNonce();
  const issued = await query("store a sign-in nonce", () =>
    db.batch([
      db.delete(signInNonces).where(lte(signInNonces.expiresAt, now)),
      db
        .insert(signInNonces)
        .values({ nonce, expiresAt: new Date(now.getTime() + nonceLifetimeMs) }),
    ]),
  );
  return issued.map(() => nonce);
}

export async function signIn(
  deps: { db: Database; signUpLimiter: RateLimit },
  input: {
    message: string;
    signature: Hex;
    domain: string;
    remoteIp: string | undefined;
    now: Date;
  },
): Promise<Result<SignedIn, SignInError>> {
  const { db } = deps;
  const { now } = input;
  const remoteIp = input.remoteIp ?? "unknown";
  return Result.gen(async function* () {
    const checked = yield* Result.await(
      checkSignInMessage({
        message: input.message,
        signature: input.signature,
        domain: input.domain,
        now,
      }),
    );
    const existing = yield* Result.await(findProvider(db, checked.signer));
    if (existing) {
      yield* Result.await(consumeNonce(db, checked.nonce, now));
      const sessionToken = yield* Result.await(startSession(db, existing.id, now));
      return Result.ok({ provider: existing, apiKey: undefined, sessionToken });
    }
    yield* Result.await(withinSignUpBurstLimit(deps.signUpLimiter, remoteIp));
    const allowance = yield* Result.await(signUpAllowance(db, remoteIp, now));
    yield* Result.await(consumeNonce(db, checked.nonce, now));
    const { provider, apiKey } = yield* Result.await(
      createProvider(db, checked.signer, now, allowance),
    );
    const sessionToken = yield* Result.await(startSession(db, provider.id, now));
    return Result.ok({ provider, apiKey, sessionToken });
  });
}

export async function currentProvider(
  db: Database,
  sessionToken: string | undefined,
  now: Date,
): Promise<Result<Provider, NotSignedInError | DatabaseError>> {
  if (!sessionToken) {
    return Result.err(new NotSignedInError());
  }
  const tokenHash = await sha256Hex(sessionToken);
  const rows = await query("look up a session", () =>
    db
      .select({ id: providers.id, signer: providers.signer })
      .from(sessions)
      .innerJoin(providers, eq(sessions.providerId, providers.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1),
  );
  return rows.andThen(([provider]) =>
    provider ? Result.ok(provider) : Result.err(new NotSignedInError()),
  );
}

export async function endSession(
  db: Database,
  sessionToken: string | undefined,
): Promise<Result<void, DatabaseError>> {
  if (!sessionToken) {
    return Result.ok(undefined);
  }
  const tokenHash = await sha256Hex(sessionToken);
  const deleted = await query("end a session", () =>
    db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)),
  );
  return deleted.map(() => undefined);
}

async function findProvider(
  db: Database,
  signer: string,
): Promise<Result<Provider | undefined, DatabaseError>> {
  const rows = await query("look up a Provider by Signer", () =>
    db
      .select({ id: providers.id, signer: providers.signer })
      .from(providers)
      .where(eq(providers.signer, signer))
      .limit(1),
  );
  return rows.map(([provider]) => provider);
}

async function consumeNonce(
  db: Database,
  nonce: string,
  now: Date,
): Promise<Result<void, SignInNonceRefusedError | DatabaseError>> {
  const consumed = await query("consume a sign-in nonce", () =>
    db
      .delete(signInNonces)
      .where(and(eq(signInNonces.nonce, nonce), gt(signInNonces.expiresAt, now)))
      .returning({ nonce: signInNonces.nonce }),
  );
  return consumed.andThen((rows) =>
    rows.length === 1 ? Result.ok(undefined) : Result.err(new SignInNonceRefusedError()),
  );
}

async function withinSignUpBurstLimit(
  limiter: RateLimit,
  remoteIp: string,
): Promise<Result<void, SignUpRateLimitedError | SignUpRateLimiterUnavailableError>> {
  const outcome = await Result.tryPromise({
    try: () => limiter.limit({ key: remoteIp }),
    catch: (cause) => new SignUpRateLimiterUnavailableError({ cause }),
  });
  return outcome.andThen(({ success }) =>
    success ? Result.ok(undefined) : Result.err(new SignUpRateLimitedError()),
  );
}

async function signUpAllowance(
  db: Database,
  remoteIp: string,
  now: Date,
): Promise<Result<SignUpAllowance, SignUpDailyLimitReachedError | DatabaseError>> {
  return Result.gen(async function* () {
    const limits = yield* Result.await(readLimits(db));
    const limit = limits.sign_ups_per_ip_per_day;
    const counter = {
      counter: "sign_ups_per_ip",
      key: await sha256Hex(remoteIp),
      day: now.toISOString().slice(0, "yyyy-mm-dd".length),
    };
    const signedUpToday = yield* Result.await(dailyCount(db, counter));
    return signedUpToday < limit
      ? Result.ok({ counter, limit })
      : Result.err(new SignUpDailyLimitReachedError({ limit }));
  });
}

async function createProvider(
  db: Database,
  signer: string,
  now: Date,
  allowance: SignUpAllowance,
): Promise<
  Result<
    { provider: Provider; apiKey: string | undefined },
    SignUpDailyLimitReachedError | DatabaseError
  >
> {
  const provider = { id: crypto.randomUUID(), signer };
  const apiKey = `hrld_${randomToken(32)}`;
  const hash = hashApiKey(apiKey);
  const { counter, limit } = allowance;
  const d1 = db.$client;
  const created = await query("create a Provider and its API key and count the sign-up", () =>
    d1.batch([
      d1
        .prepare(
          `INSERT INTO providers (id, signer, created_at)
          SELECT ?1, ?2, ?3
          WHERE coalesce(
            (SELECT count FROM daily_counters WHERE counter = ?4 AND key = ?5 AND day = ?6),
            0
          ) < ?7`,
        )
        .bind(
          provider.id,
          provider.signer,
          now.getTime(),
          counter.counter,
          counter.key,
          counter.day,
          limit,
        ),
      d1
        .prepare(
          `INSERT INTO api_keys (id, provider_id, hash, created_at)
          SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM providers WHERE id = ?2)`,
        )
        .bind(crypto.randomUUID(), provider.id, hash, now.getTime()),
      d1
        .prepare(
          `INSERT INTO daily_counters (counter, key, day, count)
          SELECT ?1, ?2, ?3, 1 WHERE EXISTS (SELECT 1 FROM providers WHERE id = ?4)
          ON CONFLICT (counter, key, day) DO UPDATE SET count = count + 1`,
        )
        .bind(counter.counter, counter.key, counter.day, provider.id),
      d1
        .prepare("DELETE FROM daily_counters WHERE counter = ?1 AND day < ?2")
        .bind(counter.counter, counter.day),
    ]),
  );
  if (created.isOk() && created.value[0]?.meta.changes === 1) {
    return Result.ok({ provider, apiKey });
  }
  const raced = await findProvider(db, signer);
  return raced.andThen((existing) => {
    if (existing) {
      return Result.ok({ provider: existing, apiKey: undefined });
    }
    return created.isErr()
      ? Result.err(created.error)
      : Result.err(new SignUpDailyLimitReachedError({ limit }));
  });
}

async function startSession(
  db: Database,
  providerId: string,
  now: Date,
): Promise<Result<string, DatabaseError>> {
  const sessionToken = randomToken(32);
  const tokenHash = await sha256Hex(sessionToken);
  const started = await query("start a session", () =>
    db.batch([
      db
        .delete(sessions)
        .where(and(eq(sessions.providerId, providerId), lte(sessions.expiresAt, now))),
      db.insert(sessions).values({
        tokenHash,
        providerId,
        expiresAt: new Date(now.getTime() + sessionLifetimeMs),
        createdAt: now,
      }),
    ]),
  );
  return started.map(() => sessionToken);
}
