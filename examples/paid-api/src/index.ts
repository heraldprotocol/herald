import { serve } from "@hono/node-server";
import { accepts, createFacilitator } from "@hrld/x402";
import type { Environment } from "@hrld/x402";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { UptoEvmScheme } from "@x402/evm/upto/server";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { Hono } from "hono";
import { existsSync } from "node:fs";

const envFile = new URL("../.env", import.meta.url);
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

function setting(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Set ${name} before starting the example API. See examples/paid-api/README.md.`,
    );
  }
  return value;
}

function environment(): Environment {
  const value = setting("HERALD_ENV");
  if (value !== "mainnet" && value !== "testnet") {
    throw new Error(`HERALD_ENV must be mainnet or testnet, not ${value}.`);
  }
  return value;
}

function chainFirst<T>(options: Array<T>, first: T): Array<T> {
  return [first, ...options.filter((option) => option !== first)];
}

const facilitator = createFacilitator({ apiKey: setting("HERALD_API_KEY") });

const options = await accepts({
  name: setting("AGENT_NAME"),
  price: "$0.001",
  env: environment(),
  facilitator,
});

const chainRoutes = Object.fromEntries(
  options.map((option) => [
    `GET /weather/${option.network.split(":")[1]}`,
    {
      accepts: chainFirst(options, option),
      description: `Weather, paid first on ${option.network}`,
    },
  ]),
);

const routes = {
  "GET /weather": { accepts: options, description: "Weather for one city" },
  ...chainRoutes,
};

const server = new x402ResourceServer(facilitator)
  .register("eip155:*", new ExactEvmScheme())
  .register("eip155:*", new UptoEvmScheme());

const weather = () => ({ city: "Lisbon", temperatureC: 19, conditions: "clear" });

const app = new Hono()
  .use(paymentMiddleware(routes, server))
  .get("/weather", (c) => c.json(weather()))
  .get("/weather/:chainId", (c) => c.json(weather()));

const port = Number(process.env.PORT ?? 4021);

serve({ fetch: app.fetch, port }, () => {
  console.error(`The example API takes Payments on http://localhost:${port}:`);
  for (const pattern of Object.keys(routes)) {
    console.error(`  ${pattern}`);
  }
});
