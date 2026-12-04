import { createTurnstile } from "@hrld/core/turnstile";
import { matchError } from "better-result";
import { Hono } from "hono";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { validator } from "hono/validator";
import { getAddress } from "viem";
import { z } from "zod";
import { database } from "../database.ts";
import type { DatabaseError } from "../database.ts";
import { receivingAddressRoutes } from "../receiving-addresses/routes.ts";
import { signedIn } from "../session/signed-in.ts";
import { withdrawalRoutes } from "../withdrawals/routes.ts";
import { checkName, createAgent, listAgents } from "./agents.ts";
import type { CreateAgentError } from "./agents.ts";
import { paymentLog } from "./payments.ts";

const createBody = z.object({
  label: z.string().max(256),
  turnstileToken: z.string().max(4096).optional(),
});

type Failure = { status: ContentfulStatusCode; code: string; message: string };

function present(error: CreateAgentError | DatabaseError): Failure {
  return matchError(error, {
    AgentNameLengthError: (e): Failure => ({
      status: 400,
      code: "invalid_name",
      message: e.message,
    }),
    AgentNameNotNormalizableError: (e): Failure => ({
      status: 400,
      code: "invalid_name",
      message: e.message,
    }),
    AgentNameNotNormalizedError: (e): Failure => ({
      status: 400,
      code: "invalid_name",
      message: e.message,
    }),
    AgentNameCharactersError: (e): Failure => ({
      status: 400,
      code: "invalid_name",
      message: e.message,
    }),
    AgentNameHyphenError: (e): Failure => ({
      status: 400,
      code: "invalid_name",
      message: e.message,
    }),
    AgentNameLooksLikeAddressError: (e): Failure => ({
      status: 400,
      code: "invalid_name",
      message: e.message,
    }),
    AgentNameReservedError: (e): Failure => ({
      status: 400,
      code: "reserved_name",
      message: e.message,
    }),
    AgentNameTakenError: (e): Failure => ({ status: 409, code: "name_taken", message: e.message }),
    AgentLimitReachedError: (e): Failure => ({
      status: 403,
      code: "agent_limit_reached",
      message: e.message,
    }),
    AgentCreationConflictError: (e): Failure => ({
      status: 409,
      code: "agent_creation_conflict",
      message: e.message,
    }),
    DailyLimitReachedError: (e): Failure => ({
      status: 429,
      code: "daily_limit_reached",
      message: e.message,
    }),
    RateLimitedError: (e): Failure => ({ status: 429, code: "rate_limited", message: e.message }),
    RateLimiterUnavailableError: (): Failure => ({
      status: 503,
      code: "unavailable",
      message: "The Relayer is unavailable right now. Retry shortly.",
    }),
    TurnstileFailedError: (e): Failure => ({
      status: 403,
      code: "turnstile_failed",
      message: `The bot check failed (${e.errorCodes.join(", ") || "no error code"}). Complete it again and retry.`,
    }),
    TurnstileUnavailableError: (): Failure => ({
      status: 503,
      code: "turnstile_unavailable",
      message: "The bot check is unavailable right now. Retry shortly.",
    }),
    DatabaseError: (): Failure => ({
      status: 503,
      code: "unavailable",
      message: "The Relayer is unavailable right now. Retry shortly.",
    }),
  });
}

function fail(c: Context, error: CreateAgentError | DatabaseError) {
  if (
    error._tag === "DatabaseError" ||
    error._tag === "TurnstileUnavailableError" ||
    error._tag === "RateLimiterUnavailableError"
  ) {
    console.error(error.message, error.cause);
  }
  if (error._tag === "RateLimitedError") {
    c.header("retry-after", "60");
  }
  const { status, code, message } = present(error);
  return c.json({ error: { code, message } }, status);
}

function deps(env: Env) {
  return {
    db: database(env.DB),
    factory: getAddress(env.FACTORY_ADDRESS),
    ensParent: env.ENS_PARENT,
  };
}

export const agentRoutes = new Hono<{ Bindings: Env }>()
  .use(signedIn)
  .get("/", async (c) => {
    const list = await listAgents(deps(c.env), c.var.provider);
    if (list.isErr()) {
      return fail(c, list.error);
    }
    return c.json({ agents: list.value }, 200);
  })
  .get("/:id/payments", async (c) => {
    const log = await paymentLog(database(c.env.DB), c.var.provider, c.req.param("id"));
    if (log.isErr()) {
      if (log.error._tag === "DatabaseError") {
        return fail(c, log.error);
      }
      return c.json({ error: { code: "agent_not_found", message: log.error.message } }, 404);
    }
    return c.json({ payments: log.value }, 200);
  })
  .get("/names/:label", async (c) => {
    const candidate = c.req.param("label");
    const checked = await checkName(deps(c.env), candidate);
    if (checked.isOk()) {
      return c.json({ ...checked.value, available: true }, 200);
    }
    if (checked.error._tag === "DatabaseError") {
      return fail(c, checked.error);
    }
    const { code, message } = present(checked.error);
    return c.json({ label: candidate, available: false, error: { code, message } }, 200);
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
      const body = c.req.valid("json");
      const turnstile = createTurnstile({
        secretKey: c.env.TURNSTILE_SECRET_KEY,
        http: (url, init) => fetch(url, init),
      });
      const created = await createAgent(
        {
          ...deps(c.env),
          turnstile,
          burstLimits: {
            ip: c.env.AGENT_CREATION_IP_LIMITER,
            signer: c.env.AGENT_CREATION_SIGNER_LIMITER,
          },
        },
        {
          provider: c.var.provider,
          label: body.label,
          turnstileToken: body.turnstileToken,
          remoteIp: c.req.header("cf-connecting-ip"),
          now: new Date(),
        },
      );
      if (created.isErr()) {
        return fail(c, created.error);
      }
      return c.json({ agent: created.value }, 201);
    },
  )
  .route("/", receivingAddressRoutes)
  .route("/", withdrawalRoutes);
