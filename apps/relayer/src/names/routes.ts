import { chains } from "@hrld/core/environments";
import type { Environment, Network } from "@hrld/core/environments";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { receivingAddressOf } from "../agents/receiving-addresses.ts";
import { database } from "../database.ts";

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
    const found = await receivingAddressOf(database(c.env.DB), label);
    if (found.isErr()) {
      console.error(found.error.message, found.error.cause);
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
    const receivingAddress = found.value;
    if (receivingAddress === undefined) {
      return notFound();
    }
    return c.json(
      {
        name,
        receivingAddress,
        networks: { mainnet: networks("mainnet"), testnet: networks("testnet") },
      },
      200,
    );
  });
