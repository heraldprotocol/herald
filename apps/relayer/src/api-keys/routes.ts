import { matchError } from "better-result";
import { Hono } from "hono";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { validator } from "hono/validator";
import { z } from "zod";
import { database } from "../database.ts";
import type { DatabaseError } from "../database.ts";
import { signedIn } from "../session/signed-in.ts";
import { createApiKey, listApiKeys, revokeApiKey } from "./api-keys.ts";
import type { CreateApiKeyError, RevokeApiKeyError } from "./api-keys.ts";

const createBody = z.object({ name: z.string().trim().min(1).max(48) });

type Failure = { status: ContentfulStatusCode; code: string; message: string };

function present(error: CreateApiKeyError | RevokeApiKeyError | DatabaseError): Failure {
  return matchError(error, {
    ApiKeyCapReachedError: (e): Failure => ({
      status: 409,
      code: "api_key_cap_reached",
      message: e.message,
    }),
    ApiKeyNotFoundError: (e): Failure => ({
      status: 404,
      code: "api_key_not_found",
      message: e.message,
    }),
    ApiKeyAlreadyRevokedError: (e): Failure => ({
      status: 409,
      code: "api_key_already_revoked",
      message: e.message,
    }),
    DatabaseError: (): Failure => ({
      status: 503,
      code: "unavailable",
      message: "The Relayer is unavailable right now. Retry shortly.",
    }),
  });
}

function fail(c: Context, error: CreateApiKeyError | RevokeApiKeyError | DatabaseError) {
  if (error._tag === "DatabaseError") {
    console.error(error.message, error.cause);
  }
  const { status, code, message } = present(error);
  return c.json({ error: { code, message } }, status);
}

export const apiKeyRoutes = new Hono<{ Bindings: Env }>()
  .use(signedIn)
  .get("/", async (c) => {
    const list = await listApiKeys(database(c.env.DB), c.var.provider.id);
    if (list.isErr()) {
      return fail(c, list.error);
    }
    return c.json({ apiKeys: list.value }, 200);
  })
  .post(
    "/",
    validator("json", (value, c) => {
      const parsed = createBody.safeParse(value);
      if (!parsed.success) {
        return c.json(
          { error: { code: "invalid_request", message: z.prettifyError(parsed.error) } },
          400,
        );
      }
      return parsed.data;
    }),
    async (c) => {
      const created = await createApiKey(database(c.env.DB), {
        providerId: c.var.provider.id,
        name: c.req.valid("json").name,
        now: new Date(),
      });
      if (created.isErr()) {
        return fail(c, created.error);
      }
      return c.json(created.value, 201);
    },
  )
  .delete("/:id", async (c) => {
    const revoked = await revokeApiKey(database(c.env.DB), {
      providerId: c.var.provider.id,
      apiKeyId: c.req.param("id"),
      now: new Date(),
    });
    if (revoked.isErr()) {
      return fail(c, revoked.error);
    }
    return c.json({ apiKey: revoked.value }, 200);
  });
