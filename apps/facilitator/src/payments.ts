import { agents, payments } from "@hrld/db/schema";
import type { PaymentPayload, PaymentRequirements, SettleResponse } from "@x402/core/types";
import { Result, TaggedError } from "better-result";
import { and, eq } from "drizzle-orm";
import { getAddress, isAddress } from "viem";
import { paymentChain } from "./chains.ts";
import type { PaymentChain } from "./chains.ts";
import { query } from "./database.ts";
import type { Database, DatabaseError } from "./database.ts";

export class UnsupportedNetworkError extends TaggedError("UnsupportedNetworkError")<{
  network: string;
  message: string;
}> {
  constructor(args: { network: string }) {
    super({
      ...args,
      message: `The Facilitator doesn't settle Payments on ${args.network}. GET /supported lists the networks it settles on now.`,
    });
  }
}

export class NotYourReceivingAddressError extends TaggedError("NotYourReceivingAddressError")<{
  payTo: string;
  message: string;
}> {
  constructor(args: { payTo: string }) {
    super({
      ...args,
      message: `${args.payTo} is not the Receiving Address of one of your Agents. The Facilitator only settles Payments to the Agents of the Provider that owns the API key.`,
    });
  }
}

export type PaymentCheckError = UnsupportedNetworkError | NotYourReceivingAddressError;

export type CheckedPayment = PaymentChain & { agentId: string };

export async function checkPayment(
  deps: { db: Database; env: Env },
  input: { providerId: string; requirements: PaymentRequirements },
): Promise<Result<CheckedPayment, PaymentCheckError | DatabaseError>> {
  const { network, payTo } = input.requirements;
  const chain = paymentChain(deps.env, network);
  if (!chain) {
    return Result.err(new UnsupportedNetworkError({ network }));
  }
  if (!isAddress(payTo, { strict: false })) {
    return Result.err(new NotYourReceivingAddressError({ payTo }));
  }
  const rows = await query("look up the Agent a Payment pays", () =>
    deps.db
      .select({ id: agents.id })
      .from(agents)
      .where(
        and(
          eq(agents.providerId, input.providerId),
          eq(agents.receivingAddress, getAddress(payTo)),
        ),
      )
      .limit(1),
  );
  return rows.andThen(([agent]) =>
    agent
      ? Result.ok({ ...chain, agentId: agent.id })
      : Result.err(new NotYourReceivingAddressError({ payTo })),
  );
}

export async function recordPayment(
  db: Database,
  input: {
    payment: CheckedPayment;
    paymentPayload: PaymentPayload;
    requirements: PaymentRequirements;
    settled: SettleResponse;
    now: Date;
  },
): Promise<Result<void, DatabaseError>> {
  const { payment, requirements, settled } = input;
  const buyer = settled.payer ?? payerOf(input.paymentPayload) ?? "";
  const stored = await query("record a settled Payment", () =>
    db
      .insert(payments)
      .values({
        id: crypto.randomUUID(),
        agentId: payment.agentId,
        chainId: payment.chain.chainId,
        scheme: requirements.scheme,
        buyer: isAddress(buyer, { strict: false }) ? getAddress(buyer) : buyer,
        asset: getAddress(requirements.asset),
        amount: settled.amount ?? requirements.amount,
        transactionHash: settled.transaction,
        settledAt: input.now,
      })
      .onConflictDoNothing(),
  );
  return stored.map(() => undefined);
}

export function payerOf(paymentPayload: PaymentPayload): string | undefined {
  for (const field of ["authorization", "permit2Authorization"]) {
    const signed = paymentPayload.payload[field];
    if (typeof signed === "object" && signed !== null && "from" in signed) {
      return String(signed.from);
    }
  }
  return undefined;
}
