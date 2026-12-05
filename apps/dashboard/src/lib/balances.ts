import type { Balance } from "@/lib/relayer";
import { units } from "@/lib/format";

export function balanceValue(balance: Balance): number {
  return balance.amount === null ? 0 : units(balance.amount, balance.token.decimals);
}

export function totalOf(balances: Array<Balance>): number {
  return balances.reduce((sum, balance) => sum + balanceValue(balance), 0);
}

export function unavailable(balances: Array<Balance>): Array<Balance> {
  return balances.filter((balance) => balance.amount === null);
}
