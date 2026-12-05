import { hashApiKey } from "@hrld/core/api-keys";
import { apiKeys } from "@hrld/db/schema";
import { Result, TaggedError, matchError } from "better-result";
import { and, eq, isNull, lte, or } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { database, query, unavailable } from "./database.ts";
import type { Database, DatabaseError } from "./database.ts";

export class MissingApiKeyError extends TaggedError("MissingApiKeyError")<{ message: string }> {
  constructor() {
    super({
      message:
        "The request has no API key. Send your Herald API key as `Authorization: Bearer <key>`.",
    });
  }
}

export class InvalidApiKeyError extends TaggedError("InvalidApiKeyError")<{ message: string }> {
  constructor() {
    super({
      message:
        "The API key is not one Herald issued, or it was revoked. Use an active key from the API keys page of the dashboard.",
    });
  }
}

type ApiKeyError = MissingApiKeyError | InvalidApiKeyError | DatabaseError;

const lastUseIntervalMs = 60_000;

async function providerOfKey(
  db: Database,
  authorization: string | undefined,
  now: Date,
): Promise<Result<string, ApiKeyError>> {
  const apiKey = /^Bearer\s+(\S+)$/i.exec(authorization ?? "")?.[1];
  if (!apiKey) {
    return Result.err(new MissingApiKeyError());
  }
  const hash = hashApiKey(apiKey);
  const rows = await query("look up an API key", () =>
    db
      .select({ id: apiKeys.id, providerId: apiKeys.providerId, lastUsedAt: apiKeys.lastUsedAt })
      .from(apiKeys)
      .where(and(eq(apiKeys.hash, hash), isNull(apiKeys.revokedAt)))
      .limit(1),
  );
  if (rows.isErr()) {
    return Result.err(rows.error);
  }
  const [row] = rows.value;
  if (!row) {
    return Result.err(new InvalidApiKeyError());
  }
  if (row.lastUsedAt === null || now.getTime() - row.lastUsedAt.getTime() >= lastUseIntervalMs) {
    await recordUse(db, row.id, now);
  }
  return Result.ok(row.providerId);
}

async function recordUse(db: Database, apiKeyId: string, now: Date): Promise<void> {
  const recorded = await query("record the last use of an API key", () =>
    db
      .update(apiKeys)
      .set({ lastUsedAt: now })
      .where(
        and(
          eq(apiKeys.id, apiKeyId),
          or(
            isNull(apiKeys.lastUsedAt),
            lte(apiKeys.lastUsedAt, new Date(now.getTime() - lastUseIntervalMs)),
          ),
        ),
      ),
  );
  if (recorded.isErr()) {
    console.error(recorded.error.message, recorded.error.cause);
  }
}

export const withApiKey = createMiddleware<{
  Bindings: Env;
  Variables: { providerId: string };
}>(async (c, next) => {
  const provider = await providerOfKey(
    database(c.env.DB),
    c.req.header("authorization"),
    new Date(),
  );
  if (provider.isErr()) {
    return matchError(provider.error, {
      DatabaseError: (e) => unavailable(c, e),
      MissingApiKeyError: (e) =>
        c.json({ error: { code: "missing_api_key", message: e.message } }, 401),
      InvalidApiKeyError: (e) =>
        c.json({ error: { code: "invalid_api_key", message: e.message } }, 401),
    });
  }
  c.set("providerId", provider.value);
  await next();
});
