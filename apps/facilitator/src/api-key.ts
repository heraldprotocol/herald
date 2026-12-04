import { hashApiKey } from "@hrld/core/api-keys";
import { apiKeys } from "@hrld/db/schema";
import { Result, TaggedError } from "better-result";
import { eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { database, query } from "./database.ts";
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
        "The API key is not one Herald issued. Use the API key shown once when you signed up.",
    });
  }
}

type ApiKeyError = MissingApiKeyError | InvalidApiKeyError | DatabaseError;

async function providerOfKey(
  db: Database,
  authorization: string | undefined,
): Promise<Result<string, ApiKeyError>> {
  const apiKey = /^Bearer\s+(\S+)$/i.exec(authorization ?? "")?.[1];
  if (!apiKey) {
    return Result.err(new MissingApiKeyError());
  }
  const hash = hashApiKey(apiKey);
  const rows = await query("look up an API key", () =>
    db
      .select({ providerId: apiKeys.providerId })
      .from(apiKeys)
      .where(eq(apiKeys.hash, hash))
      .limit(1),
  );
  return rows.andThen(([row]) =>
    row ? Result.ok(row.providerId) : Result.err(new InvalidApiKeyError()),
  );
}

export const withApiKey = createMiddleware<{
  Bindings: Env;
  Variables: { providerId: string };
}>(async (c, next) => {
  const provider = await providerOfKey(database(c.env.DB), c.req.header("authorization"));
  if (provider.isErr()) {
    const { error } = provider;
    if (error._tag === "DatabaseError") {
      console.error(error.message, error.cause);
      return c.json(
        {
          error: {
            code: "unavailable",
            message: "The Facilitator is unavailable right now. Retry shortly.",
          },
        },
        503,
      );
    }
    const code = error._tag === "MissingApiKeyError" ? "missing_api_key" : "invalid_api_key";
    return c.json({ error: { code, message: error.message } }, 401);
  }
  c.set("providerId", provider.value);
  await next();
});
