import { Result } from "better-result";
import type { z } from "zod";
import {
  AmountTooSmallError,
  NoRouteError,
  TradingApiError,
  TradingApiRateLimitedError,
} from "./errors.ts";
import type { CallError, Endpoint, QuoteError } from "./errors.ts";
import {
  errorResponse,
  json,
  planResponse,
  quoteResponse,
  rawQuoteResponse,
  swapResponse,
} from "./schemas.ts";
import type { Address, Json, JsonObject } from "./schemas.ts";

export type Http = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: string },
) => Promise<{ status: number; text(): Promise<string> }>;

export type DecisionOrigin = "human_mediated" | "autonomous";

export type TradingApiConfig = { apiKey: string; http: Http; decisionOrigin: DecisionOrigin };

export type QuoteRequest = {
  tokenInChainId: number;
  tokenOutChainId: number;
  tokenIn: Address;
  tokenOut: Address;
  amount: bigint;
  swapper: Address;
  recipient?: Address;
  slippageTolerance: number;
  swapSource?: "UNIVERSAL_ROUTER";
};

export type TokenAmount = { token: Address; amount: bigint };

export type QuotedOutput = TokenAmount & { minimumAmount: bigint; recipient: Address };

export type ClassicQuote = {
  routing: "CLASSIC";
  swapSource: "UNIVERSAL_ROUTER" | "WALLET";
  chainId: number;
  swapper: Address;
  input: TokenAmount;
  output: QuotedOutput;
  raw: JsonObject;
};

export type BridgeQuote = {
  routing: "BRIDGE";
  chainId: number;
  destinationChainId: number;
  swapper: Address;
  bridge: string;
  spender: Address;
  fillDeadline: number;
  estimatedFillTimeMs: number;
  input: TokenAmount;
  output: QuotedOutput;
  raw: JsonObject;
};

export type ChainedQuote = {
  routing: "CHAINED";
  tokenInChainId: number;
  tokenOutChainId: number;
  swapper: Address;
  timeEstimateMs: number;
  input: TokenAmount;
  output: QuotedOutput;
  steps: Array<string>;
  raw: JsonObject;
};

export type Quote = ClassicQuote | BridgeQuote | ChainedQuote;

export type Transaction = {
  to: Address;
  data: `0x${string}`;
  value: bigint;
  chainId: number;
  gasLimit?: bigint;
};

export type PlanStep = {
  index: number;
  stepType: string;
  status: string;
  action:
    | { kind: "transaction"; transaction: Transaction }
    | { kind: "typedData"; typedData: JsonObject };
};

export type Plan = {
  planId: string;
  status: string;
  recipient: Address;
  currentStepIndex: number;
  expectedOutput: bigint;
  steps: Array<PlanStep>;
};

const baseUrl = "https://trade-api.gateway.uniswap.org/v1";

const universalRouterVersion = "2.1.2";

type Reply = { status: number; body: Json | undefined };

export function createTradingApi({ apiKey, http, decisionOrigin }: TradingApiConfig) {
  const agentInfo = JSON.stringify({
    integration_name: "swap-integration",
    decision_origin: decisionOrigin,
    version: "1.6.0",
  });

  async function post(
    endpoint: Endpoint,
    body: JsonObject,
    extraHeaders: Record<string, string>,
  ): Promise<Result<Reply, TradingApiError>> {
    return Result.tryPromise({
      try: async () => {
        const response = await http(`${baseUrl}${endpoint}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": apiKey,
            "x-universal-router-version": universalRouterVersion,
            "x-agent-info": agentInfo,
            ...extraHeaders,
          },
          body: JSON.stringify(body),
        });
        return { status: response.status, text: await response.text() };
      },
      catch: (cause) => new TradingApiError({ endpoint, cause }),
    }).then((reply) =>
      reply.map(({ status, text }) => ({
        status,
        body: parseJson(text),
      })),
    );
  }

  return {
    async quote(request: QuoteRequest): Promise<Result<Quote, QuoteError>> {
      const reply = await post(
        "/quote",
        {
          type: "EXACT_INPUT",
          routingPreference: "BEST_PRICE",
          ...request,
          amount: request.amount.toString(),
        },
        { "x-chained-actions-enabled": "true" },
      );
      return reply.andThen(({ status, body }): Result<Quote, QuoteError> => {
        if (status !== 200) {
          return Result.err(quoteFailure(status, body, request.swapSource));
        }
        const parsed = quoteResponse.safeParse(body);
        const raw = rawQuoteResponse.safeParse(body);
        if (!parsed.success || !raw.success) {
          return Result.err(
            new TradingApiError({ endpoint: "/quote", status, cause: parsed.error ?? raw.error }),
          );
        }
        return Result.ok(toQuote(parsed.data, raw.data.quote, request.swapSource ?? "WALLET"));
      });
    },

    async swap(quote: ClassicQuote | BridgeQuote): Promise<Result<Transaction, CallError>> {
      const body: JsonObject =
        quote.routing === "CLASSIC" && quote.swapSource === "UNIVERSAL_ROUTER"
          ? { quote: quote.raw, swapSource: "UNIVERSAL_ROUTER" }
          : { quote: quote.raw };
      const reply = await post("/swap", body, {});
      return reply.andThen(({ status, body: answer }): Result<Transaction, CallError> => {
        if (status !== 200) {
          return Result.err(callFailure("/swap", status, answer));
        }
        const parsed = swapResponse.safeParse(answer);
        if (!parsed.success) {
          return Result.err(
            new TradingApiError({ endpoint: "/swap", status, cause: parsed.error }),
          );
        }
        return Result.ok(parsed.data.swap);
      });
    },

    async plan(quote: ChainedQuote): Promise<Result<Plan, CallError>> {
      const reply = await post(
        "/plan",
        { routing: "CHAINED", quote: quote.raw },
        { "x-chained-actions-enabled": "true" },
      );
      return reply.andThen(({ status, body }): Result<Plan, CallError> => {
        if (status !== 200) {
          return Result.err(callFailure("/plan", status, body));
        }
        const parsed = planResponse.safeParse(body);
        if (!parsed.success) {
          return Result.err(
            new TradingApiError({ endpoint: "/plan", status, cause: parsed.error }),
          );
        }
        const { steps, ...plan } = parsed.data;
        return Result.ok({
          ...plan,
          steps: steps.map((step) => ({
            index: step.stepIndex,
            stepType: step.stepType,
            status: step.status,
            action:
              step.payloadType === "TX"
                ? { kind: "transaction", transaction: step.payload }
                : { kind: "typedData", typedData: step.payload },
          })),
        });
      });
    },
  };
}

function parseJson(text: string): Json | undefined {
  return Result.try(() => {
    const value: unknown = JSON.parse(text);
    return json.parse(value);
  }).unwrapOr(undefined);
}

function upstream(endpoint: Endpoint, status: number, body: unknown) {
  const parsed = errorResponse.safeParse(body);
  const fields = parsed.success ? parsed.data : {};
  return {
    endpoint,
    status,
    errorCode: fields.errorCode,
    detail: fields.detail,
    requestId: fields.requestId,
  };
}

function callFailure(endpoint: Endpoint, status: number, body: unknown) {
  const details = upstream(endpoint, status, body);
  return status === 429 ? new TradingApiRateLimitedError(details) : new TradingApiError(details);
}

function quoteFailure(
  status: number,
  body: unknown,
  swapSource: QuoteRequest["swapSource"],
): QuoteError {
  const details = upstream("/quote", status, body);
  if (status === 404 && details.errorCode === "QuoteAmountTooLowError") {
    return new AmountTooSmallError(details);
  }
  const noRoute = status === 404 && details.errorCode === "NoRouteFoundError";
  const noUniversalRouterRoute = status === 422 && swapSource === "UNIVERSAL_ROUTER";
  if (noRoute || noUniversalRouterRoute) {
    return new NoRouteError(details);
  }
  return callFailure("/quote", status, body);
}

function toQuote(
  parsed: z.infer<typeof quoteResponse>,
  raw: JsonObject,
  swapSource: ClassicQuote["swapSource"],
): Quote {
  switch (parsed.routing) {
    case "CLASSIC": {
      return { routing: "CLASSIC", swapSource, ...parsed.quote, raw };
    }
    case "BRIDGE": {
      const { approvalSpender, provider, ...quote } = parsed.quote;
      return { routing: "BRIDGE", ...quote, bridge: provider, spender: approvalSpender, raw };
    }
    case "CHAINED": {
      const { steps, ...quote } = parsed.quote;
      return { routing: "CHAINED", ...quote, steps: steps.map((step) => step.stepType), raw };
    }
  }
}

export type TradingApi = ReturnType<typeof createTradingApi>;
