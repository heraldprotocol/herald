import type { Environment } from "@hrld/core/environments";
import { withdrawalJson } from "@hrld/core/withdrawals";
import { Result, TaggedError } from "better-result";
import { isAddress } from "viem";
import type { Address, Hex } from "viem";
import { z } from "zod";

const provider = z.object({ id: z.string(), signer: z.string() });

export type Provider = z.infer<typeof provider>;

const sessionResponse = z.object({ provider });

const nonceResponse = z.object({ nonce: z.string() });

const signInResponse = z.object({ provider, apiKey: z.string().optional() });

const errorResponse = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

export class RelayerRefusedError extends TaggedError("RelayerRefusedError")<{
  status: number;
  code: string;
  message: string;
}> {}

export class RelayerUnreachableError extends TaggedError("RelayerUnreachableError")<{
  path: string;
  cause: unknown;
  message: string;
}> {
  constructor(args: { path: string; cause: unknown }) {
    super({
      ...args,
      message: "Herald can't be reached right now. Check your connection and try again.",
    });
  }
}

export type RelayerError = RelayerRefusedError | RelayerUnreachableError;

async function call<T>(
  path: string,
  init: RequestInit,
  schema: z.ZodType<T>,
): Promise<Result<T, RelayerError>> {
  const reply = await Result.tryPromise({
    try: async () => {
      const response = await fetch(`/api${path}`, { ...init, credentials: "same-origin" });
      const text = await response.text();
      const json: unknown = text === "" ? undefined : JSON.parse(text);
      return { status: response.status, json };
    },
    catch: (cause) => new RelayerUnreachableError({ path, cause }),
  });
  return reply.andThen(({ status, json }): Result<T, RelayerError> => {
    if (status < 200 || status >= 300) {
      const failure = errorResponse.safeParse(json);
      return Result.err(
        new RelayerRefusedError({
          status,
          code: failure.success ? failure.data.error.code : "unknown",
          message: failure.success ? failure.data.error.message : `Herald answered ${status}.`,
        }),
      );
    }
    const parsed = schema.safeParse(json);
    return parsed.success
      ? Result.ok(parsed.data)
      : Result.err(new RelayerUnreachableError({ path, cause: parsed.error }));
  });
}

export async function fetchSession(): Promise<Result<Provider | undefined, RelayerError>> {
  const reply = await call("/session", { method: "GET" }, sessionResponse);
  if (reply.isErr() && reply.error._tag === "RelayerRefusedError" && reply.error.status === 401) {
    return Result.ok(undefined);
  }
  return reply.map((body) => body.provider);
}

export async function requestNonce(): Promise<Result<string, RelayerError>> {
  const reply = await call("/session/nonce", { method: "POST" }, nonceResponse);
  return reply.map((body) => body.nonce);
}

export async function signIn(input: {
  message: string;
  signature: string;
}): Promise<Result<z.infer<typeof signInResponse>, RelayerError>> {
  return call(
    "/session",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
    signInResponse,
  );
}

export async function signOut(): Promise<Result<void, RelayerError>> {
  const reply = await call("/session", { method: "DELETE" }, z.unknown());
  return reply.map(() => undefined);
}

const agent = z.object({
  id: z.string(),
  label: z.string(),
  name: z.string(),
  receivingAddress: z.string(),
});

export type Agent = z.infer<typeof agent>;

const agentsResponse = z.object({ agents: z.array(agent) });

const agentResponse = z.object({ agent });

const nameCheckResponse = z.discriminatedUnion("available", [
  z.object({ available: z.literal(true), label: z.string(), name: z.string() }),
  z.object({
    available: z.literal(false),
    label: z.string(),
    error: z.object({ code: z.string(), message: z.string() }),
  }),
]);

export type NameCheck = z.infer<typeof nameCheckResponse>;

export async function fetchAgents(): Promise<Result<Array<Agent>, RelayerError>> {
  const reply = await call("/agents", { method: "GET" }, agentsResponse);
  return reply.map((body) => body.agents);
}

export async function checkAgentName(
  label: string,
  signal: AbortSignal,
): Promise<Result<NameCheck, RelayerError>> {
  return call(
    `/agents/names/${encodeURIComponent(label)}`,
    { method: "GET", signal },
    nameCheckResponse,
  );
}

export async function createAgent(input: { label: string }): Promise<Result<Agent, RelayerError>> {
  const reply = await call(
    "/agents",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
    agentResponse,
  );
  return reply.map((body) => body.agent);
}

const chainStatus = z.enum(["not_deployed", "deployed", "set_up", "unavailable"]);

export type ChainStatus = z.infer<typeof chainStatus>;

const chainSetup = z.object({
  chainId: z.number(),
  name: z.string(),
  environment: z.string(),
  status: chainStatus,
  inFlight: z.enum(["deploy", "setup"]).nullable(),
  error: z.string().nullable(),
});

export type ChainSetup = z.infer<typeof chainSetup>;

const address = z.custom<Address>((value) => typeof value === "string" && isAddress(value));

const setupRequestResponse = z.object({
  chain: chainSetup,
  setup: z.object({
    chainId: z.number(),
    account: address,
    signer: address,
    stablecoin: address,
    operator: address,
    nonce: z.string().regex(/^\d+$/).transform(BigInt),
    deadline: z.string().regex(/^\d+$/).transform(BigInt),
    steps: z.array(z.union([z.literal(1), z.literal(2), z.literal(3)])),
  }),
});

export type SetupRequest = z.infer<typeof setupRequestResponse>;

export async function fetchChainSetups(
  agentId: string,
): Promise<Result<Array<ChainSetup>, RelayerError>> {
  const reply = await call(
    `/agents/${encodeURIComponent(agentId)}/chains`,
    { method: "GET" },
    z.object({ chains: z.array(chainSetup) }),
  );
  return reply.map((body) => body.chains);
}

export async function deployReceivingAddress(
  agentId: string,
  chainId: number,
): Promise<Result<ChainSetup, RelayerError>> {
  const reply = await call(
    `/agents/${encodeURIComponent(agentId)}/chains/${chainId}/deploy`,
    { method: "POST" },
    z.object({ chain: chainSetup }),
  );
  return reply.map((body) => body.chain);
}

export async function requestSetup(
  agentId: string,
  chainId: number,
): Promise<Result<SetupRequest, RelayerError>> {
  return call(
    `/agents/${encodeURIComponent(agentId)}/chains/${chainId}/setup`,
    { method: "GET" },
    setupRequestResponse,
  );
}

export async function submitSetup(
  agentId: string,
  chainId: number,
  signed: { nonce: bigint; deadline: bigint; signatures: Array<Hex> },
): Promise<Result<ChainSetup, RelayerError>> {
  const reply = await call(
    `/agents/${encodeURIComponent(agentId)}/chains/${chainId}/setup`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nonce: signed.nonce.toString(),
        deadline: signed.deadline.toString(),
        signatures: signed.signatures,
      }),
    },
    z.object({ chain: chainSetup }),
  );
  return reply.map((body) => body.chain);
}

const payment = z.object({
  chain: z
    .object({
      chainId: z.number(),
      name: z.string(),
      environment: z.enum(["mainnet", "testnet"]),
      explorer: z.string(),
    })
    .nullable(),
  buyer: z.string(),
  amount: z.string(),
  token: z.object({
    address: z.string(),
    symbol: z.string().optional(),
    decimals: z.number().optional(),
  }),
  transactionHash: z.string(),
  settledAt: z.string(),
});

export type Payment = z.infer<typeof payment>;

const paymentsResponse = z.object({ payments: z.array(payment) });

export async function fetchPayments(
  agentId: string,
): Promise<Result<Array<Payment>, RelayerError>> {
  const reply = await call(
    `/agents/${encodeURIComponent(agentId)}/payments`,
    { method: "GET" },
    paymentsResponse,
  );
  return reply.map((body) => body.payments);
}

const paymentsPageResponse = z.object({
  payments: z.array(payment.extend({ agentId: z.string() })),
  nextCursor: z.string().nullable(),
});

export type PaymentsPage = z.infer<typeof paymentsPageResponse>;

export type PaymentRange = { from: string; to: string; timeZone: string };

export type PaymentScope = { agentId: string | undefined; environment: Environment };

function scopeParams(scope: PaymentScope, range: PaymentRange): URLSearchParams {
  const params = new URLSearchParams({ environment: scope.environment, ...range });
  if (scope.agentId !== undefined) {
    params.set("agent", scope.agentId);
  }
  return params;
}

export async function fetchPaymentsPage(
  scope: PaymentScope,
  range: PaymentRange,
  cursor: string | undefined,
): Promise<Result<PaymentsPage, RelayerError>> {
  const params = scopeParams(scope, range);
  if (cursor !== undefined) {
    params.set("cursor", cursor);
  }
  return call(`/payments?${params.toString()}`, { method: "GET" }, paymentsPageResponse);
}

const paymentTotalsResponse = z.object({
  days: z.array(
    z.object({
      day: z.string(),
      totals: z.array(
        z.object({ token: payment.shape.token, amount: z.string(), count: z.number() }),
      ),
    }),
  ),
});

export type PaymentTotals = z.infer<typeof paymentTotalsResponse>["days"];

export async function fetchPaymentTotals(
  scope: PaymentScope,
  range: PaymentRange,
): Promise<Result<PaymentTotals, RelayerError>> {
  const params = scopeParams(scope, range);
  const reply = await call(
    `/payments/totals?${params.toString()}`,
    { method: "GET" },
    paymentTotalsResponse,
  );
  return reply.map((body) => body.days);
}

const token = z.object({
  address: z.string(),
  symbol: z.string().optional(),
  decimals: z.number().optional(),
});

const balance = z.object({
  chainId: z.number(),
  name: z.string(),
  environment: z.string(),
  token: z.object({ address, symbol: z.string(), decimals: z.number() }),
  amount: z.string().regex(/^\d+$/).transform(BigInt).nullable(),
});

export type Balance = z.infer<typeof balance>;

export async function fetchBalances(
  agentId: string,
): Promise<Result<Array<Balance>, RelayerError>> {
  const reply = await call(
    `/agents/${encodeURIComponent(agentId)}/balances`,
    { method: "GET" },
    z.object({ balances: z.array(balance) }),
  );
  return reply.map((body) => body.balances);
}

const transferStatus = z.enum([
  "pending",
  "submitted",
  "bridging",
  "delivered",
  "refunded",
  "failed",
]);

export type TransferStatus = z.infer<typeof transferStatus>;

const withdrawalStatus = z.enum([
  "awaiting_approval",
  "processing",
  "completed",
  "failed",
  "expired",
]);

export type WithdrawalStatus = z.infer<typeof withdrawalStatus>;

const withdrawal = z.object({
  id: z.string(),
  agentId: z.string(),
  status: withdrawalStatus,
  transfersEnded: z.number(),
  transfersDelivered: z.number(),
  operator: address,
  message: withdrawalJson,
  destination: z.object({ chainId: z.number(), token }),
  createdAt: z.string(),
  approvedAt: z.string().nullable(),
  endedAt: z.string().nullable(),
  transfers: z.array(
    z.object({
      index: z.number(),
      chainId: z.number(),
      chainName: z.string().nullable(),
      explorer: z.string().nullable(),
      kind: z.enum(["BRIDGE", "TRANSFER", "SWAP"]),
      token,
      maxAmount: z.string(),
      quotedOutput: z.string().nullable(),
      minimumOutput: z.string().nullable(),
      status: transferStatus,
      attempts: z.number(),
      amount: z.string().nullable(),
      transactionHash: z.string().nullable(),
      error: z.string().nullable(),
    }),
  ),
});

export type WithdrawalView = z.infer<typeof withdrawal>;

const withdrawalResponse = z.object({ withdrawal });

export async function fetchWithdrawals(
  agentId: string,
): Promise<Result<Array<WithdrawalView>, RelayerError>> {
  const reply = await call(
    `/agents/${encodeURIComponent(agentId)}/withdrawals`,
    { method: "GET" },
    z.object({ withdrawals: z.array(withdrawal) }),
  );
  return reply.map((body) => body.withdrawals);
}

export async function buildWithdrawal(
  agentId: string,
  request: { chainId: number; token: Address; recipient: Address; amount?: string | undefined },
): Promise<Result<WithdrawalView, RelayerError>> {
  const reply = await call(
    `/agents/${encodeURIComponent(agentId)}/withdrawals`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    },
    withdrawalResponse,
  );
  return reply.map((body) => body.withdrawal);
}

export async function approveWithdrawal(
  agentId: string,
  withdrawalId: string,
  signature: Hex,
): Promise<Result<WithdrawalView, RelayerError>> {
  const reply = await call(
    `/agents/${encodeURIComponent(agentId)}/withdrawals/${encodeURIComponent(withdrawalId)}/approval`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ signature }),
    },
    withdrawalResponse,
  );
  return reply.map((body) => body.withdrawal);
}

const apiKey = z.object({
  id: z.string(),
  name: z.string(),
  prefix: z.string().nullable(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
});

export type ApiKey = z.infer<typeof apiKey>;

export async function fetchApiKeys(): Promise<Result<Array<ApiKey>, RelayerError>> {
  const reply = await call("/api-keys", { method: "GET" }, z.object({ apiKeys: z.array(apiKey) }));
  return reply.map((body) => body.apiKeys);
}

export async function createApiKey(
  name: string,
): Promise<Result<{ apiKey: ApiKey; secret: string }, RelayerError>> {
  return call(
    "/api-keys",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    },
    z.object({ apiKey, secret: z.string() }),
  );
}

export async function revokeApiKey(id: string): Promise<Result<ApiKey, RelayerError>> {
  const reply = await call(
    `/api-keys/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    z.object({ apiKey }),
  );
  return reply.map((body) => body.apiKey);
}

export type WithdrawalPlan = {
  amount: string | undefined;
  sources: Array<{ chainId: number; amount: bigint | undefined }>;
  destination: { chainId: number; token: Address };
  recipient: Address;
};

export async function buildPlannedWithdrawal(
  agentId: string,
  plan: WithdrawalPlan,
): Promise<Result<WithdrawalView, RelayerError>> {
  return buildWithdrawal(agentId, {
    chainId: plan.destination.chainId,
    token: plan.destination.token,
    recipient: plan.recipient,
    amount: plan.amount,
  });
}

const withdrawalQuote = z.object({
  destination: z.object({ chainId: z.number(), token }),
  transfers: z.array(
    z.object({
      index: z.number(),
      chainId: z.number(),
      kind: z.enum(["BRIDGE", "TRANSFER", "SWAP"]),
      token,
      maxAmount: z.string(),
      quotedOutput: z.string().nullable(),
      minimumOutput: z.string().nullable(),
    }),
  ),
});

export type WithdrawalQuote = z.infer<typeof withdrawalQuote>;

export async function quotePlannedWithdrawal(
  agentId: string,
  plan: WithdrawalPlan,
  signal: AbortSignal,
): Promise<Result<WithdrawalQuote, RelayerError>> {
  const reply = await call(
    `/agents/${encodeURIComponent(agentId)}/withdrawals/quote`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chainId: plan.destination.chainId,
        token: plan.destination.token,
        recipient: plan.recipient,
        amount: plan.amount,
      }),
      signal,
    },
    z.object({ quote: withdrawalQuote }),
  );
  return reply.map((body) => body.quote);
}
