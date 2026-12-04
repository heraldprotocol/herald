import type { Network, PaymentPayload, PaymentRequirements } from "@x402/core/types";
import { Hono } from "hono";
import type { Context } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";
import { withApiKey } from "./api-key.ts";
import { database } from "./database.ts";
import type { DatabaseError } from "./database.ts";
import { checkPayment, recordPayment } from "./payments.ts";
import type { PaymentCheckError } from "./payments.ts";
import { createFacilitator } from "./x402.ts";

const network = z.custom<Network>(
  (value) => typeof value === "string" && /^[^:]+:[^:]+$/.test(value),
  "Expected a CAIP-2 network such as eip155:84532",
);

const requirements = z.object({
  scheme: z.string(),
  network,
  asset: z.string(),
  amount: z.string(),
  payTo: z.string(),
  maxTimeoutSeconds: z.number(),
  extra: z
    .record(z.string(), z.unknown())
    .nullish()
    .transform((extra) => extra ?? {}),
});

const payload = z.object({
  x402Version: z.literal(2),
  resource: z
    .object({
      url: z.string(),
      description: z.string().optional(),
      mimeType: z.string().optional(),
      serviceName: z.string().optional(),
      tags: z.array(z.string()).optional(),
      iconUrl: z.string().optional(),
    })
    .optional(),
  accepted: requirements,
  payload: z.record(z.string(), z.unknown()),
  extensions: z.record(z.string(), z.unknown()).optional(),
});

const paymentBody = z.object({
  x402Version: z.literal(2),
  paymentPayload: payload,
  paymentRequirements: requirements,
});

const validPayment = validator("json", (value, c) => {
  const parsed = paymentBody.safeParse(value);
  if (!parsed.success) {
    return c.json(
      { error: { code: "invalid_request", message: z.prettifyError(parsed.error) } },
      400,
    );
  }
  return parsed.data;
});

type Refusal = { reason: string; message: string };

function refusal(error: PaymentCheckError): Refusal {
  return {
    reason:
      error._tag === "UnsupportedNetworkError"
        ? "unsupported_network"
        : "pay_to_not_a_receiving_address",
    message: error.message,
  };
}

function unavailable(c: Context, error: DatabaseError) {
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

function payer(paymentPayload: PaymentPayload): string | undefined {
  const inner = paymentPayload.payload;
  const authorization = inner["authorization"];
  if (typeof authorization === "object" && authorization !== null && "from" in authorization) {
    return String(authorization.from);
  }
  const permit = inner["permit2Authorization"];
  if (typeof permit === "object" && permit !== null && "from" in permit) {
    return String(permit.from);
  }
  return undefined;
}

async function check(
  c: Context<{ Bindings: Env; Variables: { providerId: string } }>,
  paymentRequirements: PaymentRequirements,
) {
  return checkPayment(
    { db: database(c.env.DB), env: c.env },
    { providerId: c.var.providerId, requirements: paymentRequirements },
  );
}

export const paymentRoutes = new Hono<{ Bindings: Env; Variables: { providerId: string } }>()
  .get("/supported", withApiKey, (c) => c.json(createFacilitator(c.env).getSupported(), 200))
  .post("/verify", withApiKey, validPayment, async (c) => {
    const { paymentPayload, paymentRequirements } = c.req.valid("json");
    const checked = await check(c, paymentRequirements);
    if (checked.isErr()) {
      if (checked.error._tag === "DatabaseError") {
        return unavailable(c, checked.error);
      }
      const { reason, message } = refusal(checked.error);
      return c.json(
        {
          isValid: false,
          invalidReason: reason,
          invalidMessage: message,
          payer: payer(paymentPayload),
        },
        200,
      );
    }
    const facilitator = createFacilitator(c.env, checked.value.chain);
    return c.json(await facilitator.verify(paymentPayload, paymentRequirements), 200);
  })
  .post("/settle", withApiKey, validPayment, async (c) => {
    const { paymentPayload, paymentRequirements } = c.req.valid("json");
    const checked = await check(c, paymentRequirements);
    if (checked.isErr()) {
      if (checked.error._tag === "DatabaseError") {
        return unavailable(c, checked.error);
      }
      const { reason, message } = refusal(checked.error);
      return c.json(
        {
          success: false,
          errorReason: reason,
          errorMessage: message,
          payer: payer(paymentPayload),
          transaction: "",
          network: paymentRequirements.network,
        },
        200,
      );
    }
    const facilitator = createFacilitator(c.env, checked.value.chain);
    const settled = await facilitator.settle(paymentPayload, paymentRequirements);
    if (settled.success) {
      const recorded = await recordPayment(database(c.env.DB), {
        payment: checked.value,
        requirements: paymentRequirements,
        settled,
        now: new Date(),
      });
      if (recorded.isErr()) {
        console.error(
          `Payment ${settled.transaction} on ${settled.network} settled but was not recorded.`,
          recorded.error.message,
          recorded.error.cause,
        );
      }
    }
    return c.json(settled, 200);
  });
