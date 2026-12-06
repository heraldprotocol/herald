import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const baseUrl = "https://trade-api.gateway.uniswap.org/v1";
const fixtures = join(import.meta.dirname, "../../packages/core/tests/fixtures/trading-api");
const apiKey = process.env.UNISWAP_API_KEY;
if (!apiKey) {
  console.error("Set UNISWAP_API_KEY to record Trading API fixtures.");
  process.exit(1);
}

const only = process.argv[2];

const swapper = "0x1111111111111111111111111111111111111111";
const recipient = "0x2222222222222222222222222222222222222222";
const fundedArbitrumSwapper = "0xB38e8c17e38363aF6EbdCb3dAE12e0243582891D";
const native = "0x0000000000000000000000000000000000000000";
const usdc = {
  base: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  arbitrum: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  baseSepolia: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
};
const usdgRobinhood = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";

const baseHeaders = {
  "content-type": "application/json",
  "x-universal-router-version": "2.1.2",
  "x-agent-info": JSON.stringify({
    integration_name: "swap-integration",
    decision_origin: "human_mediated",
    version: "1.6.0",
  }),
};
const chainedHeaders = { ...baseHeaders, "x-chained-actions-enabled": "true" };

type Json = string | number | boolean | null | Array<Json> | { [key: string]: Json };

type JsonObject = { [key: string]: Json };

type Recorded = { status: number; body: JsonObject };

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function call(
  name: string,
  path: "/quote" | "/swap" | "/plan",
  headers: Record<string, string>,
  body: Json,
  key = apiKey!,
): Promise<Recorded> {
  if (only !== undefined && !name.includes(only)) {
    return { status: 0, body: {} };
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { ...headers, "x-api-key": key },
    body: JSON.stringify(body),
  });
  const answer: unknown = JSON.parse(await response.text());
  if (!isJsonObject(answer)) {
    throw new Error(`${path} answered with a non-object body.`);
  }
  const recorded: Recorded = { status: response.status, body: answer };
  const fixture = JSON.stringify(
    { path, request: { headers, body }, response: recorded },
    undefined,
    2,
  );
  if (fixture.includes(apiKey!)) {
    throw new Error(`The ${name} fixture contains the API key.`);
  }
  await writeFile(join(fixtures, `${name}.json`), `${fixture}\n`);
  process.stdout.write(
    `${name}: ${response.status} ${String(recorded.body.routing ?? recorded.body.errorCode ?? "")}\n`,
  );
  await sleep(400);
  return recorded;
}

function quoteRequest(fields: JsonObject) {
  return { type: "EXACT_INPUT", routingPreference: "BEST_PRICE", ...fields };
}

await mkdir(fixtures, { recursive: true });

const classic = await call(
  "quote-classic-base-usdc-eth",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "1000000",
    tokenInChainId: 8453,
    tokenOutChainId: 8453,
    tokenIn: usdc.base,
    tokenOut: native,
    swapper,
    slippageTolerance: 0.5,
    swapSource: "UNIVERSAL_ROUTER",
  }),
);
await call("swap-classic-base-usdc-eth", "/swap", baseHeaders, {
  quote: classic.body.quote ?? null,
  swapSource: "UNIVERSAL_ROUTER",
});

const bridge = await call(
  "quote-bridge-arbitrum-base-usdc",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "5000000",
    tokenInChainId: 42_161,
    tokenOutChainId: 8453,
    tokenIn: usdc.arbitrum,
    tokenOut: usdc.base,
    swapper,
    recipient,
    slippageTolerance: 0.5,
  }),
);
await call("swap-bridge-arbitrum-base-usdc", "/swap", baseHeaders, {
  quote: bridge.body.quote ?? null,
});

const bridgeToSelf = await call(
  "quote-bridge-base-arbitrum-usdc",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "1000000",
    tokenInChainId: 8453,
    tokenOutChainId: 42_161,
    tokenIn: usdc.base,
    tokenOut: usdc.arbitrum,
    swapper,
    recipient: swapper,
    slippageTolerance: 0.5,
  }),
);
await call("swap-bridge-base-arbitrum-usdc", "/swap", baseHeaders, {
  quote: bridgeToSelf.body.quote ?? null,
});

const robinhood = await call(
  "quote-bridge-robinhood-usdg-base-usdc",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "5000000",
    tokenInChainId: 4663,
    tokenOutChainId: 8453,
    tokenIn: usdgRobinhood,
    tokenOut: usdc.base,
    swapper,
    recipient,
    slippageTolerance: 0.5,
  }),
);
await call("swap-bridge-robinhood-usdg-base-usdc", "/swap", baseHeaders, {
  quote: robinhood.body.quote ?? null,
});

const chained = await call(
  "quote-chained-arbitrum-usdc-base-eth",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "5000000",
    tokenInChainId: 42_161,
    tokenOutChainId: 8453,
    tokenIn: usdc.arbitrum,
    tokenOut: native,
    swapper: fundedArbitrumSwapper,
    recipient,
    slippageTolerance: 0.5,
  }),
);
await call("plan-chained-arbitrum-usdc-base-eth", "/plan", chainedHeaders, {
  routing: "CHAINED",
  quote: chained.body.quote ?? null,
});

await call(
  "quote-base-sepolia-usdc-eth",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "1000000",
    tokenInChainId: 84_532,
    tokenOutChainId: 84_532,
    tokenIn: usdc.baseSepolia,
    tokenOut: native,
    swapper,
    slippageTolerance: 5,
    swapSource: "UNIVERSAL_ROUTER",
  }),
);

await call(
  "quote-base-sepolia-usdc-eth-wallet",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "1000000",
    tokenInChainId: 84_532,
    tokenOutChainId: 84_532,
    tokenIn: usdc.baseSepolia,
    tokenOut: native,
    swapper,
    slippageTolerance: 5,
  }),
);

await call(
  "quote-amount-too-small",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "1",
    tokenInChainId: 42_161,
    tokenOutChainId: 8453,
    tokenIn: usdc.arbitrum,
    tokenOut: usdc.base,
    swapper,
    slippageTolerance: 0.5,
  }),
);

await call(
  "quote-no-route",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "1000000",
    tokenInChainId: 8453,
    tokenOutChainId: 8453,
    tokenIn: usdc.base,
    tokenOut: "0x3333333333333333333333333333333333333333",
    swapper,
    slippageTolerance: 0.5,
  }),
);

await call(
  "quote-invalid-request",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "1.5",
    tokenInChainId: 8453,
    tokenOutChainId: 8453,
    tokenIn: usdc.base,
    tokenOut: native,
    swapper,
    slippageTolerance: 0.5,
  }),
);

await call(
  "quote-unauthorized",
  "/quote",
  chainedHeaders,
  quoteRequest({
    amount: "1000000",
    tokenInChainId: 8453,
    tokenOutChainId: 8453,
    tokenIn: usdc.base,
    tokenOut: native,
    swapper,
    slippageTolerance: 0.5,
    swapSource: "UNIVERSAL_ROUTER",
  }),
  "not-a-key",
);
