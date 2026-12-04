import { createEnsGateway } from "@hrld/core/ens-gateway";
import type { EnsGatewayError } from "@hrld/core/ens-gateway";
import { agents } from "@hrld/db/schema";
import { matchError } from "better-result";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { validator } from "hono/validator";
import { getAddress, isAddress, isHex } from "viem";
import type { Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { z } from "zod";
import { database, query } from "../database.ts";
import type { Database, DatabaseError } from "../database.ts";

const lookupParams = z.object({
  environment: z.enum(["mainnet", "testnet"]),
  sender: z.string().refine((value) => isAddress(value, { strict: false })),
  file: z
    .string()
    .regex(/^0x[0-9a-fA-F]*\.json$/)
    .transform((value): Hex => {
      const data = value.slice(0, -".json".length);
      return isHex(data) ? data : "0x";
    }),
});

function signerKey(value: string): Hex {
  if (!isHex(value, { strict: true })) {
    throw new Error("ENS_GATEWAY_SIGNER_KEY is not a hex private key.");
  }
  return value;
}

type Failure = { status: ContentfulStatusCode; message: string };

function present(error: EnsGatewayError | DatabaseError): Failure {
  return matchError(error, {
    EnsRequestMalformedError: (e): Failure => ({ status: 400, message: e.message }),
    EnsUnsupportedRecordError: (e): Failure => ({ status: 404, message: e.message }),
    DatabaseError: (): Failure => ({
      status: 503,
      message: "The gateway can't read Agent names right now. Retry shortly.",
    }),
  });
}

function agentRecords(db: Database) {
  return {
    async receivingAddress(label: string) {
      const rows = await query("look up an Agent by name", () =>
        db
          .select({ receivingAddress: agents.receivingAddress })
          .from(agents)
          .where(eq(agents.name, label))
          .limit(1),
      );
      return rows.map(([agent]): Address | undefined =>
        agent ? getAddress(agent.receivingAddress) : undefined,
      );
    },
  };
}

export const ensRoutes = new Hono<{ Bindings: Env }>()
  .use(cors({ origin: "*", allowMethods: ["GET"] }))
  .get(
    "/:environment/:sender/:file",
    validator("param", (value, c) => {
      const parsed = lookupParams.safeParse(value);
      if (parsed.success) {
        return parsed.data;
      }
      if (parsed.error.issues.some((issue) => issue.path[0] === "environment")) {
        return c.json({ message: "The gateway serves only mainnet and testnet." }, 404);
      }
      return c.json(
        { message: "The lookup URL needs a resolver address and hex callData ending in .json." },
        400,
      );
    }),
    async (c) => {
      const { environment, sender, file: data } = c.req.valid("param");
      const gateway = createEnsGateway({
        parent: c.env.ENS_PARENT,
        records: agentRecords(database(c.env.DB)),
        signer: privateKeyToAccount(signerKey(c.env.ENS_GATEWAY_SIGNER_KEY)),
        now: () => new Date(),
      });
      const answer = await gateway.answer({ environment, sender: getAddress(sender), data });
      if (answer.isErr()) {
        if (answer.error._tag === "DatabaseError") {
          console.error(answer.error.message, answer.error.cause);
        }
        const { status, message } = present(answer.error);
        return c.json({ message }, status);
      }
      return c.json({ data: answer.value }, 200);
    },
  );
