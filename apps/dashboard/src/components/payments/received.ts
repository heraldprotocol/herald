import { isAddress, isAddressEqual } from "viem";
import { units } from "@/lib/format";
import { chainById } from "@/lib/marks";
import type { AgentPayment } from "@/lib/queries";

export function stablecoinTotal(payments: Array<AgentPayment>): number {
  return payments.reduce((sum, payment) => {
    const chain = payment.chain ? chainById(payment.chain.chainId) : undefined;
    const address = payment.token.address;
    if (
      chain === undefined ||
      !isAddress(address, { strict: false }) ||
      !isAddressEqual(address, chain.token.address)
    ) {
      return sum;
    }
    return sum + units(payment.amount, chain.token.decimals);
  }, 0);
}
