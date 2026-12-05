import { hashApiKey } from "@hrld/core/api-keys";
import { agents, apiKeys, payments, providers } from "@hrld/db/schema";
import { x402Client } from "@x402/core/client";
import type { PaymentPayload, PaymentRequirements } from "@x402/core/types";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { env, exports } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { Address } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";
import type { FakeChain } from "./fake-chain.ts";

export const facilitatorUrl = "https://facilitator.test";

export const facilitatorAddress: Address = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

export type TestAgent = { id: string; receivingAddress: Address };

export type TestProvider = { id: string; apiKey: string; agents: Array<TestAgent> };

export function newAddress(): Address {
  return privateKeyToAccount(generatePrivateKey()).address;
}

export async function newProvider(agentCount = 1): Promise<TestProvider> {
  const db = drizzle(env.DB);
  const id = crypto.randomUUID();
  const now = new Date();
  const created: Array<TestAgent> = Array.from({ length: agentCount }, () => ({
    id: crypto.randomUUID(),
    receivingAddress: newAddress(),
  }));
  await db.insert(providers).values({ id, signer: newAddress(), createdAt: now });
  const { apiKey } = await addApiKey(id);
  for (const [number, agent] of created.entries()) {
    await db.insert(agents).values({
      id: agent.id,
      providerId: id,
      number,
      name: `agent-${crypto.randomUUID().slice(0, 8)}`,
      receivingAddress: agent.receivingAddress,
      createdAt: now,
    });
  }
  return { id, apiKey, agents: created };
}

export type TestApiKey = { id: string; apiKey: string };

export async function addApiKey(
  providerId: string,
  fields: { lastUsedAt?: Date; revokedAt?: Date } = {},
): Promise<TestApiKey> {
  const id = crypto.randomUUID();
  const apiKey = `hrld_${crypto.randomUUID()}`;
  await drizzle(env.DB)
    .insert(apiKeys)
    .values({
      id,
      providerId,
      name: "Default",
      prefix: apiKey.slice(0, 9),
      hash: hashApiKey(apiKey),
      createdAt: new Date(),
      ...fields,
    });
  return { id, apiKey };
}

export async function lastUsedAtOf(apiKeyId: string): Promise<Date | null> {
  const [row] = await drizzle(env.DB)
    .select({ lastUsedAt: apiKeys.lastUsedAt })
    .from(apiKeys)
    .where(eq(apiKeys.id, apiKeyId));
  return row?.lastUsedAt ?? null;
}

export async function getSupported(headers: HeadersInit = {}): Promise<Response> {
  return exports.default.fetch(`${facilitatorUrl}/supported`, { headers });
}

export function bearer(apiKey: string) {
  return { authorization: `Bearer ${apiKey}` };
}

export function newBuyer(fake: FakeChain, funds = 1_000_000n): PrivateKeyAccount {
  const buyer = privateKeyToAccount(generatePrivateKey());
  fake.fund(buyer.address, funds);
  return buyer;
}

export function requirementsFor(
  fake: FakeChain,
  payTo: Address,
  amount = "10000",
): PaymentRequirements {
  return {
    scheme: "exact",
    network: fake.chain.network,
    asset: fake.chain.token.address,
    amount,
    payTo,
    maxTimeoutSeconds: 60,
    extra: { ...fake.domain },
  };
}

export async function pay(
  buyer: PrivateKeyAccount,
  requirements: PaymentRequirements,
): Promise<PaymentPayload> {
  const client = new x402Client().register("eip155:*", new ExactEvmScheme(buyer));
  return client.createPaymentPayload({
    x402Version: 2,
    resource: {
      url: "https://api.example/weather",
      description: "Weather",
      mimeType: "text/plain",
    },
    accepts: [requirements],
  });
}

export async function postPayment(
  path: "/verify" | "/settle",
  apiKey: string,
  paymentPayload: PaymentPayload,
  paymentRequirements: PaymentRequirements,
): Promise<Response> {
  return exports.default.fetch(`${facilitatorUrl}${path}`, {
    method: "POST",
    headers: { ...bearer(apiKey), "content-type": "application/json" },
    body: JSON.stringify({ x402Version: 2, paymentPayload, paymentRequirements }),
  });
}

export async function paymentsOf(agentId: string) {
  return drizzle(env.DB).select().from(payments).where(eq(payments.agentId, agentId));
}
