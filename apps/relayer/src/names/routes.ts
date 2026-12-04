import { chains } from "@hrld/core/environments";
import type { Environment, Network } from "@hrld/core/environments";
import { agents } from "@hrld/db/schema";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { getAddress } from "viem";
import { database, query } from "../database.ts";

function labelOf(name: string, parent: string): string | undefined {
  const suffix = `.${parent}`;
  if (!name.endsWith(suffix)) {
    return undefined;
  }
  const label = name.slice(0, -suffix.length);
  return label === "" || label.includes(".") ? undefined : label;
}

function networks(environment: Environment): Array<Network> {
  return chains[environment].map((chain) => chain.network);
}

export const nameRoutes = new Hono<{ Bindings: Env }>()
  .use(cors({ origin: "*", allowMethods: ["GET"] }))
  .get("/:name", async (c) => {
    const name = c.req.param("name");
    const notFound = () =>
      c.json(
        {
          error: {
            code: "agent_not_found",
            message: `No Agent is named ${name}. Check the Agent name on the Herald dashboard, for example agent001.${c.env.ENS_PARENT}.`,
          },
        },
        404,
      );
    const label = labelOf(name, c.env.ENS_PARENT);
    if (label === undefined) {
      return notFound();
    }
    const rows = await query("look up an Agent by name", () =>
      database(c.env.DB)
        .select({ receivingAddress: agents.receivingAddress })
        .from(agents)
        .where(eq(agents.name, label))
        .limit(1),
    );
    if (rows.isErr()) {
      console.error(rows.error.message, rows.error.cause);
      return c.json(
        {
          error: {
            code: "unavailable",
            message: "The Relayer can't read Agent names right now. Retry shortly.",
          },
        },
        503,
      );
    }
    const [agent] = rows.value;
    if (!agent) {
      return notFound();
    }
    return c.json(
      {
        name,
        receivingAddress: getAddress(agent.receivingAddress),
        networks: { mainnet: networks("mainnet"), testnet: networks("testnet") },
      },
      200,
    );
  });
