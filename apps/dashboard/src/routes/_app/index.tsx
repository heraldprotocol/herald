import { Link, createFileRoute } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRightIcon, PlusIcon } from "lucide-react";
import { z } from "zod";
import { AgentPicker, allAgents } from "@/components/agent-picker";
import { BalancePanel } from "@/components/agents/cheque-face";
import { LastPaymentLine, PaymentsReceived } from "@/components/agents/received";
import { Figure } from "@/components/brand/marks";
import { StatusMark, withdrawalStatus } from "@/components/brand/status";
import { Page, Panel, Section } from "@/components/layout";
import { PaymentsTable } from "@/components/payments-table";
import { QuickStart } from "@/components/quick-start";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { totalOf, unavailable } from "@/lib/balances";
import { formatAgo, formatToken, formatUsd } from "@/lib/format";
import { useAgentList, useAllWithdrawals, useBalances, usePayments } from "@/lib/queries";
import type { Agent } from "@/lib/relayer";

export const Route = createFileRoute("/_app/")({
  validateSearch: z.object({ agent: z.string().optional() }),
  component: Overview,
});

function Overview() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { agents, loading } = useAgentList();
  const selected = agents.find((agent) => agent.id === search.agent);
  const scope = selected ? [selected] : agents;
  const balances = useBalances(agents);
  const scoped = balances.filter((entry) => scope.includes(entry.agent));
  const flat = scoped.flatMap((entry) => entry.balances);
  const balancesLoading = loading || scoped.some((entry) => entry.loading);
  const logged = usePayments(agents);
  const payments = logged.payments.filter((payment) => scope.includes(payment.agent));
  const paymentsLoading = loading || logged.loading;

  function choose(value: string) {
    void navigate({ search: value === allAgents ? {} : { agent: value }, replace: true });
  }

  if (!loading && agents.length === 0) {
    return (
      <Page>
        <h1 className="sr-only">Overview</h1>
        <FirstAgent />
      </Page>
    );
  }

  return (
    <Page>
      <h1 className="sr-only">Overview</h1>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Balance
          agents={agents}
          selected={selected}
          onChoose={choose}
          total={totalOf(flat)}
          incomplete={unavailable(flat).length > 0}
          loading={balancesLoading}
        />
        <PaymentsReceived
          agentId={selected?.id}
          payments={payments}
          loading={paymentsLoading}
          error={logged.error}
        />
      </div>
      <Section id="agents-heading" title="Agents" aside={`${agents.length} of 3`}>
        <div className="grid gap-4 md:grid-cols-3">
          {loading
            ? Array.from({ length: 3 }, (_, index) => (
                <Skeleton key={index} className="h-[118px] rounded-xl" />
              ))
            : null}
          {balances.map((entry) => (
            <AgentSlot
              key={entry.agent.id}
              agent={entry.agent}
              value={totalOf(entry.balances)}
              loading={entry.loading}
              lastPaid={
                logged.payments.filter((payment) => payment.agent.id === entry.agent.id)[0]
                  ?.settledAt
              }
              receivedLoading={paymentsLoading}
              active={selected?.id === entry.agent.id}
            />
          ))}
          {loading || agents.length >= 3 ? null : <EmptySlot />}
        </div>
      </Section>
      <div className="grid gap-12 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:gap-8">
        <Section
          id="payments-heading"
          title="Latest Payments"
          actions={
            <Link
              to="/payments"
              search={selected ? { agent: selected.id } : {}}
              className="text-sm font-semibold text-link hover:underline"
            >
              View all Payments
            </Link>
          }
        >
          <PaymentsTable
            payments={payments.slice(0, 5)}
            loading={paymentsLoading}
            compact
            hideAgent={selected !== undefined}
          />
        </Section>
        <LatestWithdrawals agents={scope} />
      </div>
    </Page>
  );
}

function Balance({
  agents,
  selected,
  onChoose,
  total,
  incomplete,
  loading,
}: {
  agents: Array<Agent>;
  selected: Agent | undefined;
  onChoose: (value: string) => void;
  total: number;
  incomplete: boolean;
  loading: boolean;
}) {
  return (
    <BalancePanel
      control={
        <AgentPicker
          agents={agents}
          value={selected?.id ?? allAgents}
          onChange={onChoose}
          className="h-8 bg-card"
        />
      }
      value={total}
      loading={loading}
      incomplete={incomplete}
      address={selected?.receivingAddress}
      agentId={selected?.id}
    />
  );
}

function AgentSlot({
  agent,
  value,
  loading,
  lastPaid,
  receivedLoading,
  active,
}: {
  agent: Agent;
  value: number;
  loading: boolean;
  lastPaid: string | undefined;
  receivedLoading: boolean;
  active: boolean;
}) {
  return (
    <Link
      to="/agents/$agentId"
      params={{ agentId: agent.id }}
      aria-current={active ? "true" : undefined}
      className={cn(
        "group relative flex flex-col gap-4 rounded-xl border border-border bg-card p-5 transition-[border-color,background-color,translate] duration-200 ease-out outline-none hover:-translate-y-px hover:border-ink/35 focus-visible:ring-2 focus-visible:ring-ring",
        active && "border-ink bg-accent/40 hover:border-ink",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="truncate font-mono text-[14px] font-medium text-ink">{agent.name}</span>
        <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out group-hover:translate-x-0.5" />
      </div>
      <div className="flex items-end justify-between gap-3">
        {loading ? (
          <Skeleton className="h-9 w-24" />
        ) : (
          <Figure className="text-[2rem] leading-none">{formatUsd(value)}</Figure>
        )}
        {receivedLoading ? (
          <Skeleton className="h-4 w-24" />
        ) : (
          <LastPaymentLine settledAt={lastPaid} className="text-right" />
        )}
      </div>
    </Link>
  );
}

function EmptySlot() {
  return (
    <Link
      to="/agents"
      search={{ create: true }}
      className="flex items-center justify-center gap-2 rounded-xl border border-dashed md:min-h-[118px] border-ink/25 p-5 text-[15px] font-semibold text-link transition-colors outline-none hover:border-link/60 hover:bg-card focus-visible:ring-2 focus-visible:ring-ring"
    >
      <PlusIcon aria-hidden className="size-4" />
      Create Agent
    </Link>
  );
}

function LatestWithdrawals({ agents }: { agents: Array<Agent> }) {
  return (
    <Section id="withdrawals-heading" title="Latest Withdrawals">
      <Panel className="divide-y divide-border">
        {agents.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">No Withdrawals yet.</p>
        ) : (
          <WithdrawalList agents={agents} />
        )}
      </Panel>
    </Section>
  );
}

function WithdrawalList({ agents }: { agents: Array<Agent> }) {
  const all = useAllWithdrawals(agents);
  const list = all.withdrawals.slice(0, 3);
  if (all.loading) {
    return <Skeleton className="m-5 h-16" />;
  }
  if (list.length === 0) {
    return <p className="p-5 text-sm text-muted-foreground">No Withdrawals yet.</p>;
  }
  return list.map((withdrawal) => {
    const status = withdrawalStatus(withdrawal);
    const agent = agents.find((candidate) => candidate.id === withdrawal.agentId);
    const output = withdrawal.transfers.reduce(
      (sum, transfer) => sum + BigInt(transfer.quotedOutput ?? transfer.maxAmount),
      0n,
    );
    const token = withdrawal.destination.token;
    return (
      <Link
        key={withdrawal.id}
        to="/withdraw"
        search={{ agent: withdrawal.agentId, withdrawal: withdrawal.id }}
        className="flex items-center justify-between gap-4 px-5 py-4 transition-colors outline-none first:rounded-t-xl last:rounded-b-xl hover:bg-accent/60 focus-visible:bg-accent"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-sm font-medium text-ink tabular-nums">
            {token.decimals === undefined
              ? "Withdrawal"
              : `${withdrawal.transfers.some((transfer) => transfer.kind === "SWAP") ? "≈ " : ""}${formatToken(output, token.decimals, token.symbol)}`}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {agent?.name} · {formatAgo(withdrawal.createdAt)}
          </span>
        </span>
        <StatusMark {...status} className="text-[13px]" />
      </Link>
    );
  });
}

function FirstAgent() {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <Panel className="flex flex-col gap-5 p-8 sm:p-10">
        <h2 className="font-heading text-[2rem] leading-tight font-medium text-ink">
          Create your first Agent
        </h2>
        <p className="max-w-md text-[15px] leading-relaxed text-muted-foreground">
          It gets an Agent name like <span className="font-mono text-ink">agent001.xhrld.eth</span>{" "}
          and one Address on every chain.
        </p>
        <Link
          to="/agents"
          search={{ create: true }}
          className={cn(buttonVariants({ size: "lg" }), "h-11 w-fit gap-2 px-5 text-[15px]")}
        >
          <PlusIcon />
          Create Agent
        </Link>
      </Panel>
      <QuickStart name="agent001.xhrld.eth" />
    </div>
  );
}
