import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRightIcon, PlusIcon } from "lucide-react";
import { ReceivedLine } from "@/components/agents/received";
import { CopyButton, Figure, Micr } from "@/components/brand/marks";
import { Panel } from "@/components/layout";
import { Skeleton } from "@/components/ui/skeleton";
import { formatUsd } from "@/lib/format";
import type { Agent } from "@/lib/relayer";

export const maxAgents = 3;

const slotHeight = "min-h-[132px] md:min-h-[104px]";

export function AgentRow({
  agent,
  balance,
  balanceLoading,
  received,
  paymentsLoading,
}: {
  agent: Agent;
  balance: number;
  balanceLoading: boolean;
  received: { total: number; count: number };
  paymentsLoading: boolean;
}) {
  return (
    <Panel
      className={cn(
        "group grid items-center gap-x-8 gap-y-4 p-5 transition-[border-color] duration-200 ease-out hover:border-ink/35 has-[[data-slot=agent-link]:focus-visible]:border-ring md:grid-cols-[minmax(0,1fr)_16rem_10rem_auto] md:px-6",
        slotHeight,
      )}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="flex min-w-0 items-center gap-1">
          <Link
            to="/agents/$agentId"
            params={{ agentId: agent.id }}
            data-slot="agent-link"
            className="truncate font-mono text-[15px] font-medium text-ink outline-none after:absolute after:inset-0 after:rounded-xl hover:underline hover:underline-offset-4"
          >
            {agent.name}
          </Link>
          <CopyButton
            value={agent.name}
            label={`Copy ${agent.name}`}
            className="relative z-10 shrink-0 px-1"
          />
        </span>
        <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <span className="shrink-0">Address</span>
          <Micr value={agent.receivingAddress} className="relative z-10 text-[13px]" />
          <CopyButton
            value={agent.receivingAddress}
            label={`Copy the Address of ${agent.name}`}
            className="relative z-10 shrink-0 px-1"
          />
        </span>
      </div>
      <div className="text-right max-md:hidden">
        {paymentsLoading ? (
          <Skeleton className="ml-auto h-4 w-40" />
        ) : (
          <ReceivedLine received={received} className="text-[13px]" />
        )}
      </div>
      <div className="flex items-end justify-between gap-4 md:flex-col md:items-end md:gap-0.5">
        <span className="md:hidden">
          {paymentsLoading ? (
            <Skeleton className="h-4 w-32" />
          ) : (
            <ReceivedLine received={received} />
          )}
        </span>
        <span className="text-xs text-muted-foreground max-md:hidden">Balance</span>
        {balanceLoading ? (
          <Skeleton className="h-8 w-24" />
        ) : (
          <Figure className="text-[2rem] leading-none">
            <span className="sr-only">Balance </span>
            {formatUsd(balance)}
          </Figure>
        )}
      </div>
      <ArrowRightIcon
        aria-hidden
        className="size-4 text-muted-foreground transition-transform duration-200 ease-out group-hover:translate-x-0.5 max-md:hidden"
      />
    </Panel>
  );
}

export function EmptySlot() {
  return (
    <Link
      to="/agents"
      search={{ create: true }}
      className={cn(
        "flex items-center gap-2 rounded-xl border border-dashed border-ink/25 px-5 text-link transition-[border-color,background-color] duration-200 ease-out outline-none hover:border-link/60 hover:bg-card focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.995] md:px-6",
        slotHeight,
      )}
    >
      <PlusIcon aria-hidden className="size-4" />
      <span className="text-[15px] font-semibold">Create Agent</span>
    </Link>
  );
}

export function SlotSkeleton() {
  return <Skeleton className={cn("rounded-xl", slotHeight)} />;
}
