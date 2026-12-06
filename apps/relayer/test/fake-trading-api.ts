import { findChain } from "@hrld/core/environments";
import {
  concat,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  parseAbi,
  zeroAddress,
} from "viem";
import type { Address } from "viem";
import { vi } from "vite-plus/test";
import { z } from "zod";

const quoteBody = z.object({
  tokenInChainId: z.number(),
  tokenOutChainId: z.number(),
  tokenIn: z.string(),
  tokenOut: z.string(),
  amount: z.string(),
  swapper: z.string(),
  recipient: z.string().optional(),
  slippageTolerance: z.number(),
  swapSource: z.string().optional(),
});

const swapBody = z.object({
  quote: z.object({
    chainId: z.number(),
    destinationChainId: z.number().optional(),
    swapper: z.string(),
    input: z.object({ token: z.string(), amount: z.string() }),
    output: z.object({ token: z.string(), amount: z.string(), recipient: z.string() }),
  }),
  swapSource: z.string().optional(),
});

const depositV3Abi = parseAbi([
  "function depositV3(address depositor, address recipient, address inputToken, address outputToken, uint256 inputAmount, uint256 outputAmount, uint256 destinationChainId, address exclusiveRelayer, uint32 quoteTimestamp, uint32 fillDeadline, uint32 exclusivityParameter, bytes message)",
]);

const integratorTag = "0x1dc0de0041940ec621";

export type QuoteCall = z.infer<typeof quoteBody> & { decisionOrigin: string; apiKey: string };

export type Failure = { status: number; errorCode: string; detail: string };

export class FakeTradingApi {
  readonly quotes: Array<QuoteCall> = [];
  readonly swaps: Array<z.infer<typeof swapBody>> = [];
  readonly failures: Array<Failure> = [];
  outputPerWholeInput = 631_502_650_143_765n;
  slippageBips = 50n;
  swapValue = 0n;
  bridgeFeeBips = 50n;
  router: Address | undefined = undefined;

  async handle(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    const failure = this.failures.shift();
    if (failure) {
      return Response.json(
        { errorCode: failure.errorCode, detail: failure.detail, requestId: "fake" },
        { status: failure.status },
      );
    }
    if (path === "/v1/quote") {
      return this.#quote(request);
    }
    if (path === "/v1/swap") {
      return this.#swap(request);
    }
    return Response.json({ errorCode: "NotFound" }, { status: 404 });
  }

  async #quote(request: Request): Promise<Response> {
    const body = quoteBody.parse(await request.json());
    const agentInfo = z
      .object({ decision_origin: z.string() })
      .parse(JSON.parse(request.headers.get("x-agent-info") ?? "{}"));
    this.quotes.push({
      ...body,
      decisionOrigin: agentInfo.decision_origin,
      apiKey: request.headers.get("x-api-key") ?? "",
    });
    const amountIn = BigInt(body.amount);
    if (body.tokenInChainId !== body.tokenOutChainId) {
      return this.#bridgeQuote(body, amountIn);
    }
    const output = (amountIn * this.outputPerWholeInput) / 1_000_000n;
    const minimum = (output * (10_000n - this.slippageBips)) / 10_000n;
    const quote = {
      chainId: body.tokenInChainId,
      swapper: body.swapper,
      input: { token: body.tokenIn, amount: body.amount },
      output: {
        token: body.tokenOut,
        amount: output.toString(),
        minimumAmount: minimum.toString(),
        recipient: body.recipient ?? body.swapper,
      },
    };
    return Response.json({ requestId: "fake", routing: "CLASSIC", quote });
  }

  #bridgeQuote(body: z.infer<typeof quoteBody>, amountIn: bigint): Response {
    const output = amountIn - (amountIn * this.bridgeFeeBips) / 10_000n;
    const quoteTimestamp = Math.floor(Date.now() / 1000);
    const quote = {
      chainId: body.tokenInChainId,
      destinationChainId: body.tokenOutChainId,
      swapper: body.swapper,
      provider: "ACROSS",
      approvalSpender: findChain({ chainId: body.tokenInChainId })?.chain.spokePool,
      quoteTimestamp,
      fillDeadline: quoteTimestamp + 7200,
      estimatedFillTimeMs: 2000,
      input: { token: body.tokenIn, amount: body.amount },
      output: {
        token: body.tokenOut,
        amount: output.toString(),
        minimumAmount: output.toString(),
        recipient: body.recipient ?? body.swapper,
      },
    };
    return Response.json({ requestId: "fake", routing: "BRIDGE", quote });
  }

  async #swap(request: Request): Promise<Response> {
    const body = swapBody.parse(await request.json());
    this.swaps.push(body);
    const { quote } = body;
    if (quote.destinationChainId !== undefined) {
      return Response.json({
        requestId: "fake",
        swap: {
          to: this.router ?? findChain({ chainId: quote.chainId })?.chain.spokePool,
          data: concat([
            encodeFunctionData({
              abi: depositV3Abi,
              functionName: "depositV3",
              args: [
                getAddress(quote.swapper),
                getAddress(quote.output.recipient),
                getAddress(quote.input.token),
                getAddress(quote.output.token),
                BigInt(quote.input.amount),
                BigInt(quote.output.amount),
                BigInt(quote.destinationChainId),
                zeroAddress,
                Math.floor(Date.now() / 1000),
                Math.floor(Date.now() / 1000) + 7200,
                3,
                "0x",
              ],
            }),
            integratorTag,
          ]),
          value: `0x${this.swapValue.toString(16)}`,
          chainId: quote.chainId,
        },
      });
    }
    return Response.json({
      requestId: "fake",
      swap: {
        to: this.router ?? findChain({ chainId: quote.chainId })?.chain.universalRouter,
        data: encodeAbiParameters([{ type: "uint256" }], [BigInt(quote.output.amount)]),
        value: `0x${this.swapValue.toString(16)}`,
        chainId: quote.chainId,
      },
    });
  }
}

export function fakeTradingApi(): FakeTradingApi {
  const api = new FakeTradingApi();
  const previous = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (!request.url.startsWith("https://trade-api.gateway.uniswap.org/v1/")) {
      return previous(input, init);
    }
    return api.handle(request);
  });
  return api;
}
