import { hashApiKey } from "@hrld/core/api-keys";
import { apiKeys } from "@hrld/db/schema";
import { Result } from "better-result";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";
import { readLimits } from "../limits.ts";
import { randomToken } from "../session/secrets.ts";
import { ApiKeyAlreadyRevokedError, ApiKeyCapReachedError, ApiKeyNotFoundError } from "./errors.ts";

export type ApiKey = {
  id: string;
  name: string;
  prefix: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

export type NewApiKey = { id: string; name: string; prefix: string; hash: string; secret: string };

export const defaultApiKeyName = "Default";

export function newApiKey(name: string): NewApiKey {
  const secret = `hrld_${randomToken(32)}`;
  return {
    id: crypto.randomUUID(),
    name,
    prefix: secret.slice(0, "hrld_".length + 4),
    hash: hashApiKey(secret),
    secret,
  };
}

const columns = {
  id: apiKeys.id,
  name: apiKeys.name,
  prefix: apiKeys.prefix,
  createdAt: apiKeys.createdAt,
  lastUsedAt: apiKeys.lastUsedAt,
  revokedAt: apiKeys.revokedAt,
};

type Row = {
  id: string;
  name: string;
  prefix: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
};

function present(row: Row): ApiKey {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
  };
}

export async function listApiKeys(
  db: Database,
  providerId: string,
): Promise<Result<Array<ApiKey>, DatabaseError>> {
  const rows = await query("list a Provider's API keys", () =>
    db
      .select(columns)
      .from(apiKeys)
      .where(and(eq(apiKeys.providerId, providerId), isNull(apiKeys.revokedAt)))
      .orderBy(desc(apiKeys.createdAt), desc(sql`rowid`)),
  );
  return rows.map((list) => list.map(present));
}

export type CreateApiKeyError = ApiKeyCapReachedError | DatabaseError;

export async function createApiKey(
  db: Database,
  input: { providerId: string; name: string; now: Date },
): Promise<Result<{ apiKey: ApiKey; secret: string }, CreateApiKeyError>> {
  const { providerId, now } = input;
  return Result.gen(async function* () {
    const limits = yield* Result.await(readLimits(db));
    const limit = limits.active_api_keys_per_provider;
    const key = newApiKey(input.name);
    const d1 = db.$client;
    const inserted = yield* Result.await(
      query("store an API key", () =>
        d1
          .prepare(
            `INSERT INTO api_keys (id, provider_id, name, prefix, hash, created_at)
            SELECT ?1, ?2, ?3, ?4, ?5, ?6
            WHERE (
              SELECT count(*) FROM api_keys WHERE provider_id = ?2 AND revoked_at IS NULL
            ) < ?7`,
          )
          .bind(key.id, providerId, key.name, key.prefix, key.hash, now.getTime(), limit)
          .run(),
      ),
    );
    if (inserted.meta.changes !== 1) {
      return Result.err(new ApiKeyCapReachedError({ limit }));
    }
    const apiKey = present({
      id: key.id,
      name: key.name,
      prefix: key.prefix,
      createdAt: now,
      lastUsedAt: null,
      revokedAt: null,
    });
    return Result.ok({ apiKey, secret: key.secret });
  });
}

export type RevokeApiKeyError = ApiKeyNotFoundError | ApiKeyAlreadyRevokedError | DatabaseError;

export async function revokeApiKey(
  db: Database,
  input: { providerId: string; apiKeyId: string; now: Date },
): Promise<Result<ApiKey, RevokeApiKeyError>> {
  const { providerId, apiKeyId, now } = input;
  return Result.gen(async function* () {
    const [revoked] = yield* Result.await(
      query("revoke an API key", () =>
        db
          .update(apiKeys)
          .set({ revokedAt: now })
          .where(
            and(
              eq(apiKeys.id, apiKeyId),
              eq(apiKeys.providerId, providerId),
              isNull(apiKeys.revokedAt),
            ),
          )
          .returning(columns),
      ),
    );
    if (revoked) {
      return Result.ok(present(revoked));
    }
    const [existing] = yield* Result.await(
      query("look up an API key", () =>
        db
          .select({ id: apiKeys.id })
          .from(apiKeys)
          .where(and(eq(apiKeys.id, apiKeyId), eq(apiKeys.providerId, providerId)))
          .limit(1),
      ),
    );
    return existing
      ? Result.err(new ApiKeyAlreadyRevokedError({ apiKeyId }))
      : Result.err(new ApiKeyNotFoundError({ apiKeyId }));
  });
}
