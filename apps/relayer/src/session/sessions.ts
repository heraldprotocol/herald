import { hashApiKey } from "@hrld/core/api-keys";
import { apiKeys, providers, sessions, signInNonces } from "@hrld/db/schema";
import type { Turnstile, TurnstileError } from "@hrld/core/turnstile";
import { Result } from "better-result";
import { and, eq, gt, lte } from "drizzle-orm";
import type { Hex } from "viem";
import { query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";
import { NotSignedInError, SignInNonceRefusedError } from "./errors.ts";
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
  | TurnstileError
  | DatabaseError;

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
  deps: { db: Database; turnstile: Turnstile },
  input: {
    message: string;
    signature: Hex;
    turnstileToken: string | undefined;
    domain: string;
    remoteIp: string | undefined;
    now: Date;
  },
): Promise<Result<SignedIn, SignInError>> {
  const { db, turnstile } = deps;
  const { now } = input;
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
    if (!existing) {
      yield* Result.await(turnstile.verify(input.turnstileToken ?? "", input.remoteIp));
    }
    yield* Result.await(consumeNonce(db, checked.nonce, now));
    const { provider, apiKey } = existing
      ? { provider: existing, apiKey: undefined }
      : yield* Result.await(createProvider(db, checked.signer, now));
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

async function createProvider(
  db: Database,
  signer: string,
  now: Date,
): Promise<Result<{ provider: Provider; apiKey: string | undefined }, DatabaseError>> {
  const provider = { id: crypto.randomUUID(), signer };
  const apiKey = `hrld_${randomToken(32)}`;
  const hash = hashApiKey(apiKey);
  const created = await query("create a Provider and its API key", () =>
    db.batch([
      db.insert(providers).values({ ...provider, createdAt: now }),
      db
        .insert(apiKeys)
        .values({ id: crypto.randomUUID(), providerId: provider.id, hash, createdAt: now }),
    ]),
  );
  if (created.isOk()) {
    return Result.ok({ provider, apiKey });
  }
  const raced = await findProvider(db, signer);
  return raced.andThen((existing) =>
    existing ? Result.ok({ provider: existing, apiKey: undefined }) : Result.err(created.error),
  );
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
