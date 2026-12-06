import { matchError } from "better-result";
import { Hono } from "hono";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { validator } from "hono/validator";
import { getAddress, isAddress, isHex, zeroAddress } from "viem";
import type { Address, Hex } from "viem";
import { z } from "zod";
import { database } from "../database.ts";
import type { SetupDeps } from "../receiving-addresses/setup.ts";
import type { Provider } from "../session/sessions.ts";
import { listBalances } from "./balances.ts";
import {
  approveWithdrawal,
  buildAgentWithdrawal,
  listWithdrawals,
  loadWithdrawal,
  quoteAgentWithdrawal,
} from "./withdrawals.ts";
import type { ApproveError, BuildError, QuoteError } from "./withdrawals.ts";

const address = z
  .string()
  .refine((value) => isAddress(value, { strict: false }), "Expected an address")
  .transform((value): Address => getAddress(value));

const buildBody = z.object({
  chainId: z.number().int().positive(),
  token: address,
  recipient: address.refine((value) => value !== zeroAddress, "The recipient can't be 0x0"),
  amount: z
    .string()
    .regex(/^\d+(\.\d{1,6})?$/, "Expected an amount like 2.50, with at most 6 decimals")
    .optional(),
});

const approvalBody = z.object({
  signature: z.custom<Hex>(
    (value) => typeof value === "string" && isHex(value, { strict: true }) && value.length === 132,
    { message: "a signature is 65 bytes of hex" },
  ),
});

type Failure = { status: ContentfulStatusCode; code: string; message: string };

const unavailable = "The Relayer is unavailable right now. Retry shortly.";

type WithdrawalError = BuildError | QuoteError | ApproveError;

function present(error: WithdrawalError): Failure {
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
    SwapUnavailableError: (e): Failure => ({
      status: 400,
      code: "swap_unavailable",
      message: e.message,
    }),
    UnknownTokenError: (e): Failure => ({
      status: 422,
      code: "unknown_token",
      message: e.message,
    }),
    NoRouteError: (e): Failure => ({ status: 422, code: "no_route", message: e.message }),
    NotClassicRouteError: (e): Failure => ({ status: 422, code: "no_route", message: e.message }),
    NotBridgeRouteError: (e): Failure => ({ status: 422, code: "no_route", message: e.message }),
    AmountTooSmallError: (e): Failure => ({
      status: 422,
      code: "amount_too_small",
      message: e.message,
    }),
    TradingApiRateLimitedError: (): Failure => ({
      status: 503,
      code: "quote_rate_limited",
      message: "Uniswap is rate-limiting quotes right now. Nothing was built. Retry in a moment.",
    }),
    TradingApiError: (): Failure => ({
      status: 502,
      code: "quote_failed",
      message:
        "Uniswap couldn't quote this Withdrawal right now. Nothing was built. Retry shortly.",
    }),
    NotSetUpError: (e): Failure => ({ status: 409, code: "not_set_up", message: e.message }),
    TransferBelowMinimumError: (e): Failure => ({
      status: 422,
      code: "below_minimum",
      message: e.message,
    }),
    AmountTooLargeError: (e): Failure => ({
      status: 422,
      code: "amount_too_large",
      message: e.message,
    }),
    WithdrawalLimitReachedError: (e): Failure => ({
      status: 429,
      code: "withdrawal_limit_reached",
      message: e.message,
    }),
    WithdrawalNotFoundError: (e): Failure => ({
      status: 404,
      code: "withdrawal_not_found",
      message: e.message,
    }),
    WithdrawalExpiredError: (e): Failure => ({
      status: 410,
      code: "withdrawal_expired",
      message: e.message,
    }),
    ApprovalTooLateError: (e): Failure => ({
      status: 410,
      code: "approval_too_late",
      message: e.message,
    }),
    AlreadyApprovedError: (e): Failure => ({
      status: 409,
      code: "already_approved",
      message: e.message,
    }),
    WrongApprovalSignerError: (e): Failure => ({
      status: 403,
      code: "wrong_signer",
      message: e.message,
    }),
    QuoteRateLimitedError: (e): Failure => ({
      status: 429,
      code: "rate_limited",
      message: e.message,
    }),
    QuoteRateLimiterUnavailableError: (): Failure => ({
      status: 503,
      code: "unavailable",
      message: unavailable,
    }),
    DatabaseError: (): Failure => ({ status: 503, code: "unavailable", message: unavailable }),
  });
}

function fail(c: Context, error: WithdrawalError) {
  if (
    error._tag === "DatabaseError" ||
    error._tag === "ChainUnavailableError" ||
    error._tag === "TradingApiError" ||
    error._tag === "QuoteRateLimiterUnavailableError"
  ) {
    console.error(error.message, error.cause);
  }
  if (error._tag === "QuoteRateLimitedError") {
    c.header("retry-after", "60");
  }
  const { status, code, message } = present(error);
  return c.json({ error: { code, message } }, status);
}

function invalid(c: Context, error: z.ZodError) {
  return c.json({ error: { code: "invalid_request", message: z.prettifyError(error) } }, 400);
}

function deps(env: Env): SetupDeps {
  return { db: database(env.DB), env, now: () => new Date() };
}

export const withdrawalRoutes = new Hono<{
  Bindings: Env;
  Variables: { provider: Provider };
}>()
  .get("/:agentId/balances", async (c) => {
    const list = await listBalances(deps(c.env), c.var.provider, c.req.param("agentId"));
    if (list.isErr()) {
      return fail(c, list.error);
    }
    return c.json({ balances: list.value }, 200);
  })
  .get("/:agentId/withdrawals", async (c) => {
    const list = await listWithdrawals(deps(c.env), c.var.provider, c.req.param("agentId"));
    if (list.isErr()) {
      return fail(c, list.error);
    }
    return c.json({ withdrawals: list.value }, 200);
  })
  .post(
    "/:agentId/withdrawals",
    validator("json", (value, c) => {
      const parsed = buildBody.safeParse(value);
      return parsed.success ? parsed.data : invalid(c, parsed.error);
    }),
    async (c) => {
      const built = await buildAgentWithdrawal(
        deps(c.env),
        c.var.provider,
        c.req.param("agentId"),
        c.req.valid("json"),
      );
      if (built.isErr()) {
        return fail(c, built.error);
      }
      return c.json({ withdrawal: built.value }, 201);
    },
  )
  .post(
    "/:agentId/withdrawals/quote",
    validator("json", (value, c) => {
      const parsed = buildBody.safeParse(value);
      return parsed.success ? parsed.data : invalid(c, parsed.error);
    }),
    async (c) => {
      const quoted = await quoteAgentWithdrawal(
        deps(c.env),
        c.var.provider,
        c.req.param("agentId"),
        c.req.valid("json"),
      );
      if (quoted.isErr()) {
        return fail(c, quoted.error);
      }
      return c.json({ quote: quoted.value }, 200);
    },
  )
  .get("/:agentId/withdrawals/:withdrawalId", async (c) => {
    const found = await loadWithdrawal(
      deps(c.env),
      c.var.provider,
      c.req.param("agentId"),
      c.req.param("withdrawalId"),
    );
    if (found.isErr()) {
      return fail(c, found.error);
    }
    return c.json({ withdrawal: found.value }, 200);
  })
  .post(
    "/:agentId/withdrawals/:withdrawalId/approval",
    validator("json", (value, c) => {
      const parsed = approvalBody.safeParse(value);
      return parsed.success ? parsed.data : invalid(c, parsed.error);
    }),
    async (c) => {
      const approved = await approveWithdrawal(
        deps(c.env),
        c.var.provider,
        c.req.param("agentId"),
        c.req.param("withdrawalId"),
        c.req.valid("json").signature,
      );
      if (approved.isErr()) {
        return fail(c, approved.error);
      }
      return c.json({ withdrawal: approved.value }, 202);
    },
  );
