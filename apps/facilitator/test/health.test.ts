import { exports } from "cloudflare:workers";
import { expect, test } from "vite-plus/test";

test("GET /health reports the Facilitator up, serving testnet only while mainnet is off", async () => {
  const response = await exports.default.fetch("https://facilitator.test/health");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", environments: ["testnet"] });
});
