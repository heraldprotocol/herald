import { matchError } from "better-result";
import { Hono } from "hono";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { validator } from "hono/validator";
import { isHex } from "viem";
import type { Hex } from "viem";
import { z } from "zod";
import { database } from "../database.ts";
import type { Provider } from "../session/sessions.ts";
import { deployAccount, listChainSetups, requestSetup, submitSetup } from "./setup.ts";
import type { SetupDeps, SetupError } from "./setup.ts";

const uint = z
  .string()
  .regex(/^\d{1,78}$/)
  .transform(BigInt);

const submitBody = z.object({
  nonce: uint,
  deadline: uint,
  signatures: z
    .array(
      z.custom<Hex>(
        (value) =>
          typeof value === "string" && isHex(value, { strict: true }) && value.length === 132,
        { message: "a signature is 65 bytes of hex" },
      ),
    )
    .max(3),
});

type Failure = { status: ContentfulStatusCode; code: string; message: string };

const unavailable = "The Relayer is unavailable right now. Retry shortly.";

function present(error: SetupError): Failure {
  return matchError(error, {
    AgentNotFoundError: (e): Failure => ({
      status: 404,
      code: "agent_not_found",
      message: e.message,
    }),
    ChainNotFoundError: (e): Failure => ({
      status: 404,
      code: "chain_not_found",
      message: e.message,
    }),
    ChainUnavailableError: (e): Failure => ({
      status: 503,
      code: "chain_unavailable",
      message: e.message,
    }),
    NotDeployedError: (e): Failure => ({ status: 409, code: "not_deployed", message: e.message }),
    SetupChangedError: (e): Failure => ({ status: 409, code: "setup_changed", message: e.message }),
    SetupDeadlineError: (e): Failure => ({
      status: 400,
      code: "setup_expired",
      message: e.message,
    }),
    SetupSignatureCountError: (e): Failure => ({
      status: 400,
      code: "invalid_request",
      message: e.message,
    }),
    WrongSetupSignerError: (e): Failure => ({
      status: 403,
      code: "wrong_signer",
      message: e.message,
    }),
    TransactionFailedError: (e): Failure => ({
      status: 502,
      code: "transaction_failed",
      message: e.message,
    }),
    DatabaseError: (): Failure => ({ status: 503, code: "unavailable", message: unavailable }),
  });
}

function fail(c: Context, error: SetupError) {
  if (
    error._tag === "DatabaseError" ||
    error._tag === "ChainUnavailableError" ||
    error._tag === "TransactionFailedError"
  ) {
    console.error(
      error.message,
      "failure" in error ? `${error.failure}: ${error.detail}` : error.cause,
    );
  }
  const { status, code, message } = present(error);
  return c.json({ error: { code, message } }, status);
}

function deps(env: Env): SetupDeps {
  return { db: database(env.DB), env, now: () => new Date() };
}

export const receivingAddressRoutes = new Hono<{
  Bindings: Env;
  Variables: { provider: Provider };
}>()
  .get("/:agentId/chains", async (c) => {
    const list = await listChainSetups(deps(c.env), c.var.provider, c.req.param("agentId"));
    if (list.isErr()) {
      return fail(c, list.error);
    }
    return c.json({ chains: list.value }, 200);
  })
  .post("/:agentId/chains/:chainId/deploy", async (c) => {
    const deployed = await deployAccount(
      deps(c.env),
      c.var.provider,
      c.req.param("agentId"),
      c.req.param("chainId"),
    );
    if (deployed.isErr()) {
      return fail(c, deployed.error);
    }
    return c.json(deployed.value, deployed.value.chain.inFlight ? 202 : 200);
  })
  .get("/:agentId/chains/:chainId/setup", async (c) => {
    const requested = await requestSetup(
      deps(c.env),
      c.var.provider,
      c.req.param("agentId"),
      c.req.param("chainId"),
    );
    if (requested.isErr()) {
      return fail(c, requested.error);
    }
    return c.json(requested.value, 200);
  })
  .post(
    "/:agentId/chains/:chainId/setup",
    validator("json", (value, c) => {
      const parsed = submitBody.safeParse(value);
      if (!parsed.success) {
        return c.json(
          { error: { code: "invalid_request", message: z.prettifyError(parsed.error) } },
          400,
        );
      }
      return parsed.data;
    }),
    async (c) => {
      const submitted = await submitSetup(
        deps(c.env),
        c.var.provider,
        c.req.param("agentId"),
        c.req.param("chainId"),
        c.req.valid("json"),
      );
      if (submitted.isErr()) {
        return fail(c, submitted.error);
      }
      return c.json(submitted.value, submitted.value.chain.inFlight ? 202 : 200);
    },
  );
