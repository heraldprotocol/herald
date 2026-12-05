import { formatToken, shorten } from "@/lib/format";
import { chainById } from "@/lib/marks";
import type { WithdrawalQuote, WithdrawalView } from "@/lib/relayer";

export type Transfer = WithdrawalView["transfers"][number];

type TokenLike = { address: string; symbol?: string | undefined; decimals?: number | undefined };

export function amountText(amount: bigint | string, token: TokenLike): string {
  if (token.decimals === undefined) {
    return `${amount.toString()} units of ${shorten(token.address)}`;
  }
  return formatToken(amount, token.decimals, token.symbol ?? shorten(token.address));
}

export function hasSwap(withdrawal: WithdrawalView): boolean {
  return withdrawal.transfers.some((transfer) => transfer.kind === "SWAP");
}

export function outputOf(withdrawal: WithdrawalView | WithdrawalQuote): bigint {
  return withdrawal.transfers.reduce((sum, transfer) => {
    if (transfer.kind === "SWAP") {
      return sum + BigInt(transfer.quotedOutput ?? transfer.minimumOutput ?? "0");
    }
    return sum + BigInt(("amount" in transfer ? transfer.amount : null) ?? transfer.maxAmount);
  }, 0n);
}

export function estimateText(quote: WithdrawalQuote): string {
  return `≈ ${amountText(outputOf(quote), quote.destination.token)}`;
}

export function minimumOf(withdrawal: WithdrawalView): bigint {
  return withdrawal.transfers.reduce(
    (sum, transfer) => sum + BigInt(transfer.minimumOutput ?? transfer.maxAmount),
    0n,
  );
}

export function chainLabel(chainId: number, name?: string | null): string {
  return name ?? chainById(chainId)?.name ?? `Chain ${chainId}`;
}

export function sourceChains(withdrawal: WithdrawalView): Array<number> {
  return [...new Set(withdrawal.transfers.map((transfer) => transfer.chainId))];
}

export function chainsTouched(withdrawal: WithdrawalView): Array<number> {
  return [...new Set([...sourceChains(withdrawal), withdrawal.destination.chainId])];
}

export const kindLabel: Record<Transfer["kind"], string> = {
  TRANSFER: "Transfer",
  SWAP: "Swap",
  BRIDGE: "Cross-chain",
};

export function deadlineOf(withdrawal: WithdrawalView): Date {
  return new Date(Number(withdrawal.message.deadline) * 1000);
}
