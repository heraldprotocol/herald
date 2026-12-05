import type { Token } from "@hrld/core/environments";
import type { ClassicQuote, DecisionOrigin } from "@hrld/core/trading-api";
import { swapRoute } from "@hrld/core/withdrawals";
import { Result } from "better-result";
import {
  BaseError,
  ContractFunctionRevertedError,
  ContractFunctionZeroDataError,
  erc20Abi,
  isAddressEqual,
  zeroAddress,
} from "viem";
import type { Address, Hex, PublicClient } from "viem";
import type { EnabledChain } from "../chains/clients.ts";
import { ChainUnavailableError } from "../receiving-addresses/errors.ts";
import { NotClassicRouteError, SwapValueError, UnknownTokenError } from "./errors.ts";
import { tradingApi } from "./trading-api.ts";
import type { SwapQuoteError } from "./trading-api.ts";

const slippageTolerance = 0.5;

export type SwapRequest = {
  account: Address;
  recipient: Address;
  tokenOut: Address;
  amount: bigint;
};

export async function quoteSwap(
  env: Env,
  decisionOrigin: DecisionOrigin,
  chain: EnabledChain,
  request: SwapRequest,
): Promise<Result<ClassicQuote, SwapQuoteError>> {
  const quote = await tradingApi(env, decisionOrigin).quote({
    tokenInChainId: chain.chainId,
    tokenOutChainId: chain.chainId,
    tokenIn: chain.token.address,
    tokenOut: request.tokenOut,
    amount: request.amount,
    swapper: request.account,
    recipient: request.recipient,
    slippageTolerance,
    swapSource: "UNIVERSAL_ROUTER",
  });
  return quote.andThen((found) =>
    found.routing === "CLASSIC"
      ? Result.ok(found)
      : Result.err(new NotClassicRouteError({ routing: found.routing })),
  );
}

export async function swapRouteNow(
  env: Env,
  chain: EnabledChain,
  request: SwapRequest,
): Promise<Result<Hex, SwapQuoteError | SwapValueError>> {
  return Result.gen(async function* () {
    const quote = yield* Result.await(quoteSwap(env, "autonomous", chain, request));
    const transaction = yield* Result.await(tradingApi(env, "autonomous").swap(quote));
    if (transaction.value !== 0n) {
      return Result.err(new SwapValueError({ value: transaction.value }));
    }
    return Result.ok(swapRoute({ to: transaction.to, data: transaction.data }));
  });
}

export async function readToken(
  chain: EnabledChain,
  client: PublicClient,
  token: Address,
): Promise<Result<Token, UnknownTokenError | ChainUnavailableError>> {
  if (isAddressEqual(token, zeroAddress)) {
    return Result.ok(chain.native);
  }
  const read = await Result.tryPromise({
    try: () =>
      Promise.all([
        client.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
        client.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }),
      ]),
    catch: (cause) =>
      cause instanceof BaseError &&
      cause.walk(
        (error) =>
          error instanceof ContractFunctionZeroDataError ||
          error instanceof ContractFunctionRevertedError,
      )
        ? new UnknownTokenError({ chainName: chain.name, token })
        : new ChainUnavailableError({ chainName: chain.name, cause }),
  });
  return read.map(([decimals, symbol]) => ({ address: token, symbol, decimals }));
}
