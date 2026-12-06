import type { BridgeQuote, DecisionOrigin } from "@hrld/core/trading-api";
import { swapRoute } from "@hrld/core/withdrawals";
import { Result } from "better-result";
import type { Address, Hex } from "viem";
import type { EnabledChain } from "../chains/clients.ts";
import { NotBridgeRouteError, SwapValueError } from "./errors.ts";
import { tradingApi } from "./trading-api.ts";
import type { SwapQuoteError } from "./trading-api.ts";

const slippageTolerance = 0.5;

export type BridgeRequest = {
  account: Address;
  source: EnabledChain;
  destination: EnabledChain;
  amount: bigint;
};

export type BridgeQuoteError = SwapQuoteError | NotBridgeRouteError;

export async function quoteBridge(
  env: Env,
  decisionOrigin: DecisionOrigin,
  { account, source, destination, amount }: BridgeRequest,
): Promise<Result<BridgeQuote, BridgeQuoteError>> {
  const quote = await tradingApi(env, decisionOrigin).quote({
    tokenInChainId: source.chainId,
    tokenOutChainId: destination.chainId,
    tokenIn: source.token.address,
    tokenOut: destination.token.address,
    amount,
    swapper: account,
    recipient: account,
    slippageTolerance,
  });
  return quote.andThen((found) =>
    found.routing === "BRIDGE"
      ? Result.ok(found)
      : Result.err(new NotBridgeRouteError({ routing: found.routing })),
  );
}

export async function bridgeRouteNow(
  env: Env,
  request: BridgeRequest,
): Promise<Result<Hex, BridgeQuoteError | SwapValueError>> {
  return Result.gen(async function* () {
    const quote = yield* Result.await(quoteBridge(env, "autonomous", request));
    const transaction = yield* Result.await(tradingApi(env, "autonomous").swap(quote));
    if (transaction.value !== 0n) {
      return Result.err(new SwapValueError({ value: transaction.value }));
    }
    return Result.ok(swapRoute({ to: transaction.to, data: transaction.data }));
  });
}
