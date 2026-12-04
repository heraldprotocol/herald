import { z } from "zod";

export type Address = `0x${string}`;

export type Json = string | number | boolean | null | Array<Json> | { [key: string]: Json };

export type JsonObject = { [key: string]: Json };

const address = z.custom<Address>(
  (value) => typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value),
  "Expected a 20-byte hex address",
);
const amount = z
  .string()
  .regex(/^[0-9]+$/)
  .transform(BigInt);
export const json = z.json();
const jsonObject = z.record(z.string(), json);

const input = z.object({ token: address, amount });
const output = z.object({ token: address, amount, minimumAmount: amount, recipient: address });

export const classicQuoteResponse = z.object({
  routing: z.literal("CLASSIC"),
  quote: z.object({ chainId: z.number(), swapper: address, input, output }),
});

export const bridgeQuoteResponse = z.object({
  routing: z.literal("BRIDGE"),
  quote: z.object({
    chainId: z.number(),
    destinationChainId: z.number(),
    swapper: address,
    provider: z.string(),
    approvalSpender: address,
    fillDeadline: z.number(),
    estimatedFillTimeMs: z.number(),
    input,
    output,
  }),
});

export const chainedQuoteResponse = z.object({
  routing: z.literal("CHAINED"),
  quote: z.object({
    tokenInChainId: z.number(),
    tokenOutChainId: z.number(),
    swapper: address,
    timeEstimateMs: z.number(),
    input,
    output,
    steps: z.array(z.object({ stepType: z.string() })),
  }),
});

export const quoteResponse = z.discriminatedUnion("routing", [
  classicQuoteResponse,
  bridgeQuoteResponse,
  chainedQuoteResponse,
]);

export const rawQuoteResponse = z.object({ routing: z.string(), quote: jsonObject });

const hex = z.custom<`0x${string}`>(
  (value) => typeof value === "string" && /^0x([0-9a-fA-F]{2})+$/.test(value),
  "Expected non-empty hex calldata",
);
const quantity = z
  .string()
  .regex(/^(0x[0-9a-fA-F]+|[0-9]+)$/)
  .transform(BigInt);

export const transactionRequest = z.object({
  to: address,
  data: hex,
  value: quantity,
  chainId: z.number(),
  gasLimit: quantity.optional(),
});

export const swapResponse = z.object({ swap: transactionRequest });

const planStep = z.discriminatedUnion("payloadType", [
  z.object({
    stepIndex: z.number(),
    stepType: z.string(),
    status: z.string(),
    payloadType: z.literal("TX"),
    payload: transactionRequest,
  }),
  z.object({
    stepIndex: z.number(),
    stepType: z.string(),
    status: z.string(),
    payloadType: z.literal("EIP_712"),
    payload: jsonObject,
  }),
]);

export const planResponse = z.object({
  planId: z.string(),
  status: z.string(),
  recipient: address,
  currentStepIndex: z.number(),
  expectedOutput: amount,
  steps: z.array(planStep),
});

export const errorResponse = z.object({
  errorCode: z.string().optional(),
  detail: z.string().optional(),
  requestId: z.string().optional(),
});
