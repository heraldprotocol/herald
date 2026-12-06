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

export function hasSwap(withdrawal: Summarized): boolean {
  return withdrawal.transfers.some((transfer) => transfer.kind === "SWAP");
}

type Summarized = WithdrawalView | WithdrawalQuote;

export function hasBridge(withdrawal: Summarized): boolean {
  return withdrawal.transfers.some((transfer) => transfer.kind === "BRIDGE");
}

function finalTransfer<Shown extends Summarized>(
  withdrawal: Shown,
): Shown["transfers"][number] | undefined {
  return withdrawal.transfers.findLast(
    (transfer) => transfer.kind !== "BRIDGE" && transfer.chainId === withdrawal.destination.chainId,
  );
}

export function outputOf(withdrawal: Summarized): bigint {
  const transfer = finalTransfer(withdrawal);
  if (transfer === undefined) {
    return 0n;
  }
  if (transfer.kind === "SWAP") {
    return BigInt(transfer.quotedOutput ?? transfer.minimumOutput ?? "0");
  }
  return BigInt(("amount" in transfer ? transfer.amount : null) ?? transfer.maxAmount);
}

export function estimateText(quote: WithdrawalQuote): string {
  return quoteLine(quote);
}

export function minimumOf(withdrawal: WithdrawalView): bigint {
  const transfer = finalTransfer(withdrawal);
  if (transfer === undefined) {
    return 0n;
  }
  const bridges = withdrawal.transfers.filter((each) => each.kind === "BRIDGE");
  const quoted = bridges.reduce((sum, each) => sum + BigInt(each.quotedOutput ?? "0"), 0n);
  const least = bridges.reduce((sum, each) => sum + BigInt(each.minimumOutput ?? "0"), 0n);
  const input = BigInt(transfer.maxAmount) - quoted + least;
  if (transfer.kind !== "SWAP") {
    return input;
  }
  const minPrice = BigInt(withdrawal.message.transfers[transfer.index]?.minPrice ?? 0n);
  const unit = 10n ** BigInt(transfer.token.decimals ?? 0);
  return (input * minPrice + unit - 1n) / unit;
}

export function isEstimate(withdrawal: Summarized): boolean {
  return hasSwap(withdrawal) || hasBridge(withdrawal);
}

export function quoteLine(withdrawal: Summarized): string {
  const amount = amountText(outputOf(withdrawal), withdrawal.destination.token);
  return isEstimate(withdrawal) ? `≈ ${amount} after fees` : amount;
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
