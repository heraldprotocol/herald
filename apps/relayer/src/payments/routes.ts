import { Hono } from "hono";
import type { Context } from "hono";
import { validator } from "hono/validator";
import type { Environment } from "@hrld/core/environments";
import { z } from "zod";
import type { AgentNotFoundError } from "../agents/errors.ts";
import { database } from "../database.ts";
import type { DatabaseError } from "../database.ts";
import { signedIn } from "../session/signed-in.ts";
import { decodeCursor, listPayments, paymentTotals, periods } from "./history.ts";

const filterQuery = z.object({
  agent: z.string().optional(),
  environment: z.enum(["mainnet", "testnet"]).optional(),
});

const listQuery = filterQuery.extend({
  cursor: z
    .string()
    .transform((text, context) => {
      const cursor = decodeCursor(text);
      if (cursor === undefined) {
        context.addIssue({ code: "custom", message: "The cursor is not one this list returned." });
        return z.NEVER;
      }
      return cursor;
    })
    .optional(),
});

const totalsQuery = filterQuery.extend({
  days: z.coerce.number().pipe(z.union(periods.map((period) => z.literal(period)))),
});

const unavailable = {
  error: { code: "unavailable", message: "The Relayer is unavailable right now. Retry shortly." },
};

function fail(c: Context, error: AgentNotFoundError | DatabaseError) {
  if (error._tag === "AgentNotFoundError") {
    return c.json({ error: { code: "agent_not_found", message: error.message } }, 404);
  }
  console.error(error.message, error.cause);
  return c.json(unavailable, 503);
}

function queryOf<T>(schema: z.ZodType<T>) {
  return validator("query", (value, c) => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      return c.json(
        { error: { code: "invalid_request", message: z.prettifyError(parsed.error) } },
        400,
      );
    }
    return parsed.data;
  });
}

function filterOf(query: { agent?: string | undefined; environment?: Environment | undefined }) {
  return { agentId: query.agent, environment: query.environment };
}

export const paymentRoutes = new Hono<{ Bindings: Env }>()
  .use(signedIn)
  .get("/", queryOf(listQuery), async (c) => {
    const query = c.req.valid("query");
    const page = await listPayments(database(c.env.DB), c.var.provider, {
      ...filterOf(query),
      cursor: query.cursor,
    });
    if (page.isErr()) {
      return fail(c, page.error);
    }
    return c.json(page.value, 200);
  })
  .get("/totals", queryOf(totalsQuery), async (c) => {
    const query = c.req.valid("query");
    const totals = await paymentTotals(database(c.env.DB), c.var.provider, {
      ...filterOf(query),
      days: query.days,
      now: new Date(),
    });
    if (totals.isErr()) {
      return fail(c, totals.error);
    }
    return c.json(totals.value, 200);
  });
