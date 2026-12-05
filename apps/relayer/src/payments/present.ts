import { findChain } from "@hrld/core/environments";
import type { Environment } from "@hrld/core/environments";
import type { payments } from "@hrld/db/schema";

export type PaymentToken = { address: string; symbol?: string; decimals?: number };

export type LoggedPayment = {
  chain: { chainId: number; name: string; environment: Environment; explorer: string } | null;
  buyer: string;
  amount: string;
  token: PaymentToken;
  transactionHash: string;
  settledAt: string;
};

export function presentToken(chainId: number, asset: string): PaymentToken {
  const found = findChain({ chainId });
  return found?.chain.token.address.toLowerCase() === asset.toLowerCase()
    ? found.chain.token
    : { address: asset };
}

export function presentPayment(row: typeof payments.$inferSelect): LoggedPayment {
  const found = findChain({ chainId: row.chainId });
  return {
    chain: found
      ? {
          chainId: found.chain.chainId,
          name: found.chain.name,
          environment: found.environment,
          explorer: found.chain.explorer,
        }
      : null,
    buyer: row.buyer,
    amount: row.amount,
    token: presentToken(row.chainId, row.asset),
    transactionHash: row.transactionHash,
    settledAt: row.settledAt.toISOString(),
  };
}
