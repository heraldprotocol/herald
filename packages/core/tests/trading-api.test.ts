import { describe, expect, it } from "vite-plus/test";
import { createTradingApi } from "../trading-api.ts";
import type {
  BridgeQuote,
  ChainedQuote,
  ClassicQuote,
  Http,
  Quote,
  QuoteRequest,
} from "../trading-api.ts";
import bridgeQuote from "./fixtures/trading-api/quote-bridge-arbitrum-base-usdc.json" with { type: "json" };
import chainedQuote from "./fixtures/trading-api/quote-chained-arbitrum-usdc-base-eth.json" with { type: "json" };
import robinhoodQuote from "./fixtures/trading-api/quote-bridge-robinhood-usdg-base-usdc.json" with { type: "json" };
import amountTooSmall from "./fixtures/trading-api/quote-amount-too-small.json" with { type: "json" };
import baseSepoliaUniversalRouter from "./fixtures/trading-api/quote-base-sepolia-usdc-eth.json" with { type: "json" };
import baseSepoliaWallet from "./fixtures/trading-api/quote-base-sepolia-usdc-eth-wallet.json" with { type: "json" };
import invalidRequest from "./fixtures/trading-api/quote-invalid-request.json" with { type: "json" };
import noRoute from "./fixtures/trading-api/quote-no-route.json" with { type: "json" };
import planChained from "./fixtures/trading-api/plan-chained-arbitrum-usdc-base-eth.json" with { type: "json" };
import swapBridge from "./fixtures/trading-api/swap-bridge-arbitrum-base-usdc.json" with { type: "json" };
import swapRobinhood from "./fixtures/trading-api/swap-bridge-robinhood-usdg-base-usdc.json" with { type: "json" };
import swapClassic from "./fixtures/trading-api/swap-classic-base-usdc-eth.json" with { type: "json" };
import unauthorized from "./fixtures/trading-api/quote-unauthorized.json" with { type: "json" };
import classicQuote from "./fixtures/trading-api/quote-classic-base-usdc-eth.json" with { type: "json" };

type Fixture = { response: { status: number; body: object } };

function fakeHttp(...fixtures: Array<Fixture>) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: object }> = [];
  const http: Http = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const fixture = fixtures.shift();
    if (!fixture) {
      throw new Error(`No fixture left for ${url}`);
    }
    return {
      status: fixture.response.status,
      text: async () => JSON.stringify(fixture.response.body),
    };
  };
  return { http, calls };
}

const swapper = "0x1111111111111111111111111111111111111111";
const native = "0x0000000000000000000000000000000000000000";
const recipient = "0x2222222222222222222222222222222222222222";
const usdcBase = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const usdcArbitrum = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
const usdgRobinhood = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const fundedSwapper = "0xB38e8c17e38363aF6EbdCb3dAE12e0243582891D";

function classic(quote: Quote): ClassicQuote {
  if (quote.routing !== "CLASSIC") {
    throw new Error(`Expected a CLASSIC quote, got ${quote.routing}`);
  }
  return quote;
}

function bridge(quote: Quote): BridgeQuote {
  if (quote.routing !== "BRIDGE") {
    throw new Error(`Expected a BRIDGE quote, got ${quote.routing}`);
  }
  return quote;
}

function chained(quote: Quote): ChainedQuote {
  if (quote.routing !== "CHAINED") {
    throw new Error(`Expected a CHAINED quote, got ${quote.routing}`);
  }
  return quote;
}

const bridgeRequest: QuoteRequest = {
  tokenInChainId: 42_161,
  tokenOutChainId: 8453,
  tokenIn: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  tokenOut: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  amount: 5_000_000n,
  swapper: "0x1111111111111111111111111111111111111111",
  recipient: "0x2222222222222222222222222222222222222222",
  slippageTolerance: 0.5,
};

describe("quote", () => {
  it("returns a typed CLASSIC quote for a same-chain swap", async () => {
    const { http } = fakeHttp(classicQuote);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });

    const result = await api.quote({
      tokenInChainId: 8453,
      tokenOutChainId: 8453,
      tokenIn: usdcBase,
      tokenOut: native,
      amount: 1_000_000n,
      swapper,
      slippageTolerance: 0.5,
      swapSource: "UNIVERSAL_ROUTER",
    });

    expect(result.unwrap()).toMatchObject({
      routing: "CLASSIC",
      chainId: 8453,
      input: { token: usdcBase, amount: 1_000_000n },
      output: {
        token: native,
        amount: 631_502_650_143_765n,
        minimumAmount: 628_345_136_893_046n,
        recipient: swapper,
      },
    });
  });

  it("returns a typed BRIDGE quote for a cross-chain route to another recipient", async () => {
    const { http } = fakeHttp(bridgeQuote);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });

    const result = await api.quote({
      tokenInChainId: 42_161,
      tokenOutChainId: 8453,
      tokenIn: usdcArbitrum,
      tokenOut: usdcBase,
      amount: 5_000_000n,
      swapper,
      recipient,
      slippageTolerance: 0.5,
    });

    expect(result.unwrap()).toMatchObject({
      routing: "BRIDGE",
      chainId: 42_161,
      destinationChainId: 8453,
      swapper,
      bridge: "ACROSS",
      spender: "0xe35e9842fceaCA96570B734083f4a58e8F7C5f2A",
      fillDeadline: 1_796_394_887,
      input: { token: usdcArbitrum, amount: 5_000_000n },
      output: { token: usdcBase, amount: 4_996_746n, minimumAmount: 4_996_746n, recipient },
    });
  });

  it("quotes Robinhood USDG to Base USDC as a single BRIDGE through Robinhood's SpokePool", async () => {
    const { http } = fakeHttp(robinhoodQuote, swapRobinhood);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });

    const result = await api.quote({
      tokenInChainId: 4663,
      tokenOutChainId: 8453,
      tokenIn: usdgRobinhood,
      tokenOut: usdcBase,
      amount: 5_000_000n,
      swapper,
      recipient,
      slippageTolerance: 0.5,
    });

    expect(result.unwrap()).toMatchObject({
      routing: "BRIDGE",
      chainId: 4663,
      destinationChainId: 8453,
      spender: "0xD29C85F15DF544bA632C9E25829fd29d767d7978",
      input: { token: usdgRobinhood, amount: 5_000_000n },
      output: { token: usdcBase, recipient },
    });
    const transaction = await api.swap(bridge(result.unwrap()));
    expect(transaction.unwrap()).toMatchObject({
      to: "0xD29C85F15DF544bA632C9E25829fd29d767d7978",
      value: 0n,
      chainId: 4663,
    });
  });

  it("returns a typed CHAINED quote with its steps for a swap and bridge", async () => {
    const { http } = fakeHttp(chainedQuote);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });

    const result = await api.quote({
      tokenInChainId: 42_161,
      tokenOutChainId: 8453,
      tokenIn: usdcArbitrum,
      tokenOut: native,
      amount: 5_000_000n,
      swapper: fundedSwapper,
      recipient,
      slippageTolerance: 0.5,
    });

    expect(result.unwrap()).toMatchObject({
      routing: "CHAINED",
      tokenInChainId: 42_161,
      tokenOutChainId: 8453,
      swapper: fundedSwapper,
      input: { token: usdcArbitrum, amount: 5_000_000n },
      output: {
        token: native,
        amount: 3_151_846_289_081_285n,
        minimumAmount: 3_136_087_057_635_878n,
        recipient,
      },
      steps: ["APPROVAL_TXN", "APPROVAL_PERMIT", "CLASSIC", "BRIDGE"],
    });
  });

  it("sends the recorded request with the key, router version, chained actions and agent info", async () => {
    const { http, calls } = fakeHttp(classicQuote);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });

    await api.quote({
      tokenInChainId: 8453,
      tokenOutChainId: 8453,
      tokenIn: usdcBase,
      tokenOut: native,
      amount: 1_000_000n,
      swapper,
      slippageTolerance: 0.5,
      swapSource: "UNIVERSAL_ROUTER",
    });

    expect(calls).toEqual([
      {
        url: "https://trade-api.gateway.uniswap.org/v1/quote",
        headers: { ...classicQuote.request.headers, "x-api-key": "test-key" },
        body: classicQuote.request.body,
      },
    ]);
  });
});

describe("quote errors", () => {
  const request: QuoteRequest = {
    tokenInChainId: 84_532,
    tokenOutChainId: 84_532,
    tokenIn: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    tokenOut: native,
    amount: 1_000_000n,
    swapper,
    slippageTolerance: 5,
    swapSource: "UNIVERSAL_ROUTER",
  };

  const rateLimited = {
    response: { status: 429, body: { errorCode: "Ratelimited", detail: "Too many requests" } },
  };

  it.each([
    {
      name: "an amount below the minimum",
      fixture: amountTooSmall,
      tag: "AmountTooSmallError",
      status: 404,
      errorCode: "QuoteAmountTooLowError",
    },
    {
      name: "a pair with no liquid route",
      fixture: noRoute,
      tag: "NoRouteError",
      status: 404,
      errorCode: "NoRouteFoundError",
    },
    {
      name: "no Universal Router route on Base Sepolia",
      fixture: baseSepoliaUniversalRouter,
      tag: "NoRouteError",
      status: 422,
      errorCode: "UnprocessableEntity",
    },
    {
      name: "the rate limit",
      fixture: rateLimited,
      tag: "TradingApiRateLimitedError",
      status: 429,
      errorCode: "Ratelimited",
    },
    {
      name: "an upstream timeout",
      fixture: baseSepoliaWallet,
      tag: "TradingApiError",
      status: 404,
      errorCode: "UpstreamTimeoutError",
    },
    {
      name: "an invalid request",
      fixture: invalidRequest,
      tag: "TradingApiError",
      status: 400,
      errorCode: "RequestValidationError",
    },
    {
      name: "a rejected key",
      fixture: unauthorized,
      tag: "TradingApiError",
      status: 401,
      errorCode: "Unauthorized",
    },
  ])("maps $name to $tag", async ({ fixture, tag, status, errorCode }) => {
    const { http } = fakeHttp(fixture);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });

    const result = await api.quote(request);

    expect(result.isErr()).toBe(true);
    expect(result.isErr() && result.error).toMatchObject({
      _tag: tag,
      endpoint: "/quote",
      status,
      errorCode,
    });
  });

  it("maps a 422 outside Universal Router mode to TradingApiError", async () => {
    const { http } = fakeHttp(baseSepoliaUniversalRouter);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });

    const result = await api.quote({ ...request, swapSource: undefined });

    expect(result.isErr() && result.error).toMatchObject({
      _tag: "TradingApiError",
      status: 422,
    });
  });

  it.each([
    { status: 429, tag: "TradingApiRateLimitedError" },
    { status: 502, tag: "TradingApiError" },
  ])("keeps the status of a $status reply whose body isn't JSON", async ({ status, tag }) => {
    const api = createTradingApi({
      apiKey: "test-key",
      decisionOrigin: "human_mediated",
      http: async () => ({ status, text: async () => "<html>Bad gateway</html>" }),
    });

    const result = await api.quote(request);

    expect(result.isErr() && result.error).toMatchObject({ _tag: tag, endpoint: "/quote", status });
  });

  it("maps a network failure to TradingApiError", async () => {
    const cause = new TypeError("fetch failed");
    const api = createTradingApi({
      apiKey: "test-key",
      decisionOrigin: "human_mediated",
      http: async () => {
        throw cause;
      },
    });

    const result = await api.quote(request);

    expect(result.isErr() && result.error).toMatchObject({
      _tag: "TradingApiError",
      endpoint: "/quote",
      status: undefined,
      cause,
    });
  });

  it("maps a success body it cannot parse to TradingApiError", async () => {
    const { http } = fakeHttp({
      response: { status: 200, body: { routing: "DUTCH_V2", quote: {} } },
    });
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });

    const result = await api.quote(request);

    expect(result.isErr() && result.error).toMatchObject({
      _tag: "TradingApiError",
      endpoint: "/quote",
      status: 200,
    });
  });
});

describe("swap", () => {
  it("returns Universal Router calldata for a CLASSIC quote, sending the recorded request", async () => {
    const { http, calls } = fakeHttp(classicQuote, swapClassic);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });
    const quote = await api.quote({
      tokenInChainId: 8453,
      tokenOutChainId: 8453,
      tokenIn: usdcBase,
      tokenOut: native,
      amount: 1_000_000n,
      swapper,
      slippageTolerance: 0.5,
      swapSource: "UNIVERSAL_ROUTER",
    });

    const result = await api.swap(classic(quote.unwrap()));

    expect(result.unwrap()).toEqual({
      to: "0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40",
      data: swapClassic.response.body.swap.data,
      value: 0n,
      chainId: 8453,
      gasLimit: 205_952n,
    });
    expect(calls[1]).toEqual({
      url: "https://trade-api.gateway.uniswap.org/v1/swap",
      headers: { ...swapClassic.request.headers, "x-api-key": "test-key" },
      body: swapClassic.request.body,
    });
  });

  it("returns Across SpokePool calldata for a BRIDGE quote", async () => {
    const { http, calls } = fakeHttp(bridgeQuote, swapBridge);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });
    const quote = await api.quote({
      tokenInChainId: 42_161,
      tokenOutChainId: 8453,
      tokenIn: usdcArbitrum,
      tokenOut: usdcBase,
      amount: 5_000_000n,
      swapper,
      recipient,
      slippageTolerance: 0.5,
    });

    const result = await api.swap(bridge(quote.unwrap()));

    expect(result.unwrap()).toMatchObject({
      to: "0xe35e9842fceaCA96570B734083f4a58e8F7C5f2A",
      value: 0n,
      chainId: 42_161,
    });
    expect(result.unwrap().data.slice(0, 10)).toBe("0x7b939232");
    expect(calls[1]?.body).toEqual(swapBridge.request.body);
  });
});

describe("plan", () => {
  it("returns the steps of a CHAINED quote, sending the recorded request", async () => {
    const { http, calls } = fakeHttp(chainedQuote, planChained);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });
    const quote = await api.quote({
      tokenInChainId: 42_161,
      tokenOutChainId: 8453,
      tokenIn: usdcArbitrum,
      tokenOut: native,
      amount: 5_000_000n,
      swapper: fundedSwapper,
      recipient,
      slippageTolerance: 0.5,
    });
    const result = await api.plan(chained(quote.unwrap()));

    const plan = result.unwrap();
    expect(plan).toMatchObject({
      planId: "36125b20-a0e3-4a7e-82d6-8887c3c4f513",
      status: "ACTIVE",
      currentStepIndex: 0,
      recipient,
      expectedOutput: 3_154_245_139_832_292n,
    });
    expect(
      plan.steps.map((step) => ({
        index: step.index,
        stepType: step.stepType,
        status: step.status,
        kind: step.action.kind,
      })),
    ).toEqual([
      { index: 0, stepType: "APPROVAL_TXN", status: "AWAITING_ACTION", kind: "transaction" },
      { index: 1, stepType: "APPROVAL_PERMIT", status: "NOT_READY", kind: "typedData" },
      { index: 2, stepType: "CLASSIC", status: "NOT_READY", kind: "transaction" },
      { index: 3, stepType: "BRIDGE", status: "NOT_READY", kind: "transaction" },
    ]);
    expect(plan.steps[3]?.action).toMatchObject({
      kind: "transaction",
      transaction: {
        to: "0xe35e9842fceaca96570b734083f4a58e8f7c5f2a",
        value: 3_159_580_401_464_556n,
        chainId: 42_161,
      },
    });
    expect(calls[1]).toEqual({
      url: "https://trade-api.gateway.uniswap.org/v1/plan",
      headers: { ...planChained.request.headers, "x-api-key": "test-key" },
      body: planChained.request.body,
    });
  });
});

describe("swap and plan errors", () => {
  it("maps a rate-limited swap to TradingApiRateLimitedError", async () => {
    const { http } = fakeHttp(bridgeQuote, {
      response: { status: 429, body: { errorCode: "Ratelimited", detail: "Too many requests" } },
    });
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });
    const quote = await api.quote(bridgeRequest);

    const result = await api.swap(bridge(quote.unwrap()));

    expect(result.isErr() && result.error).toMatchObject({
      _tag: "TradingApiRateLimitedError",
      endpoint: "/swap",
      status: 429,
    });
  });

  it("refuses a swap whose calldata came back empty", async () => {
    const empty = {
      response: {
        status: 200,
        body: { swap: { ...swapBridge.response.body.swap, data: "0x" } },
      },
    };
    const { http } = fakeHttp(bridgeQuote, empty);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });
    const quote = await api.quote(bridgeRequest);

    const result = await api.swap(bridge(quote.unwrap()));

    expect(result.isErr() && result.error).toMatchObject({
      _tag: "TradingApiError",
      endpoint: "/swap",
      status: 200,
    });
  });

  it("maps a rejected plan to TradingApiError", async () => {
    const insufficientBalance = {
      response: {
        status: 400,
        body: { errorCode: "InputValidationError", detail: "Insufficient balance" },
      },
    };
    const { http } = fakeHttp(chainedQuote, insufficientBalance);
    const api = createTradingApi({ apiKey: "test-key", http, decisionOrigin: "human_mediated" });
    const quote = await api.quote({
      tokenInChainId: 42_161,
      tokenOutChainId: 8453,
      tokenIn: usdcArbitrum,
      tokenOut: native,
      amount: 5_000_000n,
      swapper: fundedSwapper,
      recipient,
      slippageTolerance: 0.5,
    });
    const result = await api.plan(chained(quote.unwrap()));

    expect(result.isErr() && result.error).toMatchObject({
      _tag: "TradingApiError",
      endpoint: "/plan",
      status: 400,
      errorCode: "InputValidationError",
      detail: "Insufficient balance",
    });
  });
});
