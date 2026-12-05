import { createTradingApi } from "@hrld/core/trading-api";
import type { DecisionOrigin, TradingApi } from "@hrld/core/trading-api";

export function tradingApi(env: Env, decisionOrigin: DecisionOrigin): TradingApi {
  return createTradingApi({
    apiKey: env.UNISWAP_API_KEY,
    decisionOrigin,
    http: (url, init) => fetch(url, init),
  });
}
