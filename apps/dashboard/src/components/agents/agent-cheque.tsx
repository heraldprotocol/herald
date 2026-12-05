import {
  BalanceFigure,
  ChequeDate,
  ChequeFooter,
  ChequePanel,
} from "@/components/agents/cheque-face";
import { CopyButton, Micr } from "@/components/brand/marks";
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
    <ChequePanel>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="flex min-w-0 items-baseline gap-2.5">
          <span className="font-heading text-[17px] text-ink italic">Balance of</span>
          <span className="truncate font-mono text-[14px] text-ink">{agent.name}</span>
        </h2>
        <ChequeDate />
      </div>
      <BalanceFigure
        value={totalOf(balances)}
        loading={loading}
        incomplete={unavailable(balances).length > 0}
      />
      <div className="flex flex-col gap-2">
        <span className="text-xs text-muted-foreground">Receiving Address</span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Micr
            value={agent.receivingAddress}
            short={false}
            className="text-[15px] max-xl:hidden"
          />
          <Micr value={agent.receivingAddress} className="text-[15px] xl:hidden" />
          <CopyButton value={agent.receivingAddress} label="Copy Receiving Address">
            Copy
          </CopyButton>
        </span>
        <p className="max-w-lg text-[13px] leading-relaxed text-pretty text-muted-foreground">
          The same address on every chain. Buyers pay it on whichever chain they use, and it all
          counts in one Balance.
        </p>
      </div>
      <ChequeFooter agentId={agent.id} />
    </ChequePanel>
  );
}
