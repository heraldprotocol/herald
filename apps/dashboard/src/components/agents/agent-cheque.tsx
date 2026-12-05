import { BalancePanel } from "@/components/agents/cheque-face";
import { totalOf, unavailable } from "@/lib/balances";
import type { Agent, Balance } from "@/lib/relayer";

export function AgentCheque({
  agent,
  balances,
  loading,
}: {
  agent: Agent;
  balances: Array<Balance>;
  loading: boolean;
}) {
  return (
    <BalancePanel
      control={null}
      value={totalOf(balances)}
      loading={loading}
      incomplete={unavailable(balances).length > 0}
      address={agent.receivingAddress}
      fullAddress
      agentId={agent.id}
    />
  );
}
