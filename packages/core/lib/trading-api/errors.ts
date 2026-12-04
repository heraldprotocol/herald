import { TaggedError } from "better-result";

export type Endpoint = "/quote" | "/swap" | "/plan";

type Upstream = {
  endpoint: Endpoint;
  status: number;
  errorCode: string | undefined;
  detail: string | undefined;
  requestId: string | undefined;
};

export class NoRouteError extends TaggedError("NoRouteError")<Upstream & { message: string }> {
  constructor(args: Upstream) {
    super({
      ...args,
      message: `The Trading API found no route (${args.status} ${args.errorCode ?? "no code"}: ${args.detail ?? "no detail"}). Nothing was sent onchain. Try another token, chain or amount, or show the route as unavailable.`,
    });
  }
}

export class AmountTooSmallError extends TaggedError("AmountTooSmallError")<
  Upstream & { message: string }
> {
  constructor(args: Upstream) {
    super({
      ...args,
      message: `The Trading API refused to quote an amount this small (${args.detail ?? "no detail"}). Nothing was sent onchain. Quote a larger amount.`,
    });
  }
}

export class TradingApiRateLimitedError extends TaggedError("TradingApiRateLimitedError")<
  Upstream & { message: string }
> {
  constructor(args: Upstream) {
    super({
      ...args,
      message: `The Trading API rate-limited ${args.endpoint}. Nothing was sent onchain. Retry after a short wait.`,
    });
  }
}

export class TradingApiError extends TaggedError("TradingApiError")<{
  endpoint: Endpoint;
  status: number | undefined;
  errorCode: string | undefined;
  detail: string | undefined;
  requestId: string | undefined;
  cause: unknown;
  message: string;
}> {
  constructor(args: {
    endpoint: Endpoint;
    status?: number;
    errorCode?: string;
    detail?: string;
    requestId?: string;
    cause?: unknown;
  }) {
    const reason =
      args.status === undefined
        ? "the request did not complete"
        : `it answered ${args.status} ${args.errorCode ?? "with no error code"}: ${args.detail ?? "no detail"}`;
    super({
      endpoint: args.endpoint,
      status: args.status,
      errorCode: args.errorCode,
      detail: args.detail,
      requestId: args.requestId,
      cause: args.cause,
      message: `The Trading API call to ${args.endpoint} failed because ${reason}. Nothing was sent onchain. Retry, or inspect the request ID and cause.`,
    });
  }
}

export type QuoteError =
  | NoRouteError
  | AmountTooSmallError
  | TradingApiRateLimitedError
  | TradingApiError;

export type CallError = TradingApiRateLimitedError | TradingApiError;
