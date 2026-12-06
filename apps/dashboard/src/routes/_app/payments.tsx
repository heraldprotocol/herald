import { useQueryClient } from "@tanstack/react-query";
import { ClientOnly, Link, createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { RefObject } from "react";
import { z } from "zod";
import { AgentPicker, allAgents } from "@/components/agent-picker";
import { receivedFromTotals } from "@/components/agents/received";
import { Notice, Page, PageHeader, Panel, Soon } from "@/components/layout";
import { Pager } from "@/components/payments/pager";
import { RangePicker } from "@/components/payments/range-picker";
import { stablecoinTotal } from "@/components/payments/received";
import { PaymentsTable } from "@/components/payments-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { comingSoon, flags } from "@/lib/flags";
import { formatUsd } from "@/lib/format";
import { lastDays, maxRangeDays, rangeOf, sameSpan, spanOf } from "@/lib/payment-range";
import type { DaySpan } from "@/lib/payment-range";
import {
  keys,
  useAgentList,
  useEnvironment,
  usePayments,
  usePaymentsPage,
  usePaymentTotals,
} from "@/lib/queries";
import type { AgentPayment } from "@/lib/queries";
import type { Agent } from "@/lib/relayer";

export const Route = createFileRoute("/_app/payments")({
  validateSearch: z.object({
    agent: z.string().optional(),
    chain: z.number().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
  }),
  component: Payments,
});

const pageSize = 25;

type PaymentsView = {
  payments: Array<AgentPayment>;
  loading: boolean;
  error: string | undefined;
  summary: { count: number; total: number; loading: boolean };
  pager: { page: number; pages?: number; hasNext?: boolean; onPage: (page: number) => void };
  span?: DaySpan;
  retry: () => void;
};

function Payments() {
  return flags.paymentsHistory ? <PagedPayments /> : <LoggedPayments />;
}

function useScrollToList() {
  const top = useRef<HTMLElement>(null);
  function scroll() {
    const section = top.current;
    if (section && section.getBoundingClientRect().top < 0) {
      section.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    }
  }
  return { top, scroll };
}

function LoggedPayments() {
  const search = Route.useSearch();
  const queryClient = useQueryClient();
  const list = useAgentList();
  const logged = usePayments(list.agents);
  const agent = list.agents.find((candidate) => candidate.id === search.agent);
  const filtered = logged.payments.filter(
    (payment) => agent === undefined || payment.agent.id === agent.id,
  );
  const loading = list.loading || logged.loading;
  const filter = agent?.id ?? allAgents;
  const [paging, setPaging] = useState({ filter, page: 1 });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = paging.filter === filter ? Math.min(paging.page, pages) : 1;
  const { top, scroll } = useScrollToList();

  function retry() {
    if (list.error !== undefined) {
      void queryClient.invalidateQueries({ queryKey: keys.agents });
      return;
    }
    for (const each of list.agents) {
      void queryClient.invalidateQueries({ queryKey: keys.payments(each.id) });
    }
  }

  return (
    <PaymentsPage
      top={top}
      agents={list.agents}
      agent={agent}
      agentsError={list.error}
      view={{
        payments: filtered.slice((page - 1) * pageSize, page * pageSize),
        loading,
        error: list.error ?? logged.error,
        summary: { count: filtered.length, total: stablecoinTotal(filtered), loading },
        pager: {
          page,
          pages,
          onPage: (next) => {
            setPaging({ filter, page: next });
            scroll();
          },
        },
        retry,
      }}
    />
  );
}

function PagedPayments() {
  const search = Route.useSearch();
  const queryClient = useQueryClient();
  const list = useAgentList();
  const agent = list.agents.find((candidate) => candidate.id === search.agent);
  const span = spanOf(search.from, search.to);
  const range = rangeOf(span);
  const environment = useEnvironment();
  const filter = [environment, agent?.id ?? allAgents, range.from, range.to].join(":");
  const [paging, setPaging] = useState<{ filter: string; cursors: Array<string | undefined> }>({
    filter,
    cursors: [undefined],
  });
  const cursors = paging.filter === filter ? paging.cursors : [undefined];
  const cursor = cursors.at(-1);
  const paged = usePaymentsPage(list.agents, agent?.id, range, cursor);
  const totals = usePaymentTotals(agent?.id, range, true);
  const received = receivedFromTotals(totals.days);
  const { top, scroll } = useScrollToList();

  function retry() {
    if (list.error !== undefined) {
      void queryClient.invalidateQueries({ queryKey: keys.agents });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: keys.paymentsPages });
    void queryClient.invalidateQueries({ queryKey: keys.paymentTotals });
  }

  function turn(next: number) {
    const nextCursor = paged.nextCursor;
    if (next > cursors.length && nextCursor !== null) {
      setPaging({ filter, cursors: [...cursors, nextCursor] });
    } else if (next < cursors.length) {
      setPaging({ filter, cursors: cursors.slice(0, next) });
    }
    scroll();
  }

  return (
    <PaymentsPage
      top={top}
      agents={list.agents}
      agent={agent}
      agentsError={list.error}
      view={{
        payments: paged.payments,
        loading: list.loading || paged.loading,
        error: list.error ?? paged.error ?? totals.error,
        summary: { count: received.count, total: received.total, loading: totals.loading },
        pager: { page: cursors.length, hasNext: paged.nextCursor !== null, onPage: turn },
        span,
        retry,
      }}
    />
  );
}

function PaymentsPage({
  top,
  agents,
  agent,
  agentsError,
  view,
}: {
  top: RefObject<HTMLElement | null>;
  agents: Array<Agent>;
  agent: Agent | undefined;
  agentsError: string | undefined;
  view: PaymentsView;
}) {
  const navigate = Route.useNavigate();
  const { payments, loading, error, summary, pager, span, retry } = view;
  const filteredOut = !loading && payments.length === 0 && agent !== undefined;
  const paged =
    pager.pages === undefined ? pager.page > 1 || pager.hasNext === true : pager.pages > 1;

  function choose(next: string | undefined) {
    void navigate({ search: (previous) => ({ ...previous, agent: next }), replace: true });
  }

  function pick(next: DaySpan) {
    const latest = sameSpan(next, lastDays(maxRangeDays));
    void navigate({
      search: (previous) => ({
        ...previous,
        from: latest ? undefined : next.first,
        to: latest ? undefined : next.last,
      }),
      replace: true,
    });
  }

  return (
    <Page>
      <PageHeader
        title="Payments"
        description="Lists only Payments settled by Herald’s Facilitator."
      />
      <section aria-label="Payment list" ref={top} className="flex scroll-mt-24 flex-col gap-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div
            role="group"
            aria-label="Filter Payments"
            className="flex flex-col gap-2 sm:flex-row"
          >
            <AgentPicker
              agents={agents}
              value={agent?.id ?? allAgents}
              onChange={(value) => choose(value === allAgents ? undefined : value)}
              className="w-full min-w-0 bg-card sm:w-auto sm:min-w-56"
            />
            {span === undefined ? null : (
              <ClientOnly fallback={<Skeleton className="h-8 w-full sm:w-56" />}>
                <RangePicker value={span} onChange={pick} className="w-full sm:w-auto" />
              </ClientOnly>
            )}
          </div>
          <Summary {...summary} />
        </div>
        {error === undefined ? null : (
          <Notice
            tone="danger"
            title={
              agentsError === undefined
                ? "Couldn’t load some Payments"
                : "Couldn’t load your Agents"
            }
            action={
              <Button variant="outline" onClick={retry}>
                Try again
              </Button>
            }
          >
            {error}
          </Notice>
        )}
        {filteredOut ? (
          <FilteredEmpty agent={agent} inRange={span !== undefined} />
        ) : (
          <PaymentsTable
            payments={payments}
            loading={loading}
            empty={
              agents.length === 0 && !loading
                ? "Create an Agent to receive Payments."
                : span === undefined
                  ? undefined
                  : "No Payments in this range."
            }
          />
        )}
        <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
          {flags.paymentsHistory ? (
            <span />
          ) : (
            <p className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
              Full history
              <Soon>{comingSoon}</Soon>
            </p>
          )}
          {paged ? <Pager {...pager} /> : null}
        </div>
      </section>
    </Page>
  );
}

function Summary({ count, total, loading }: { count: number; total: number; loading: boolean }) {
  if (loading) {
    return <Skeleton className="h-5 w-52" />;
  }
  return (
    <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
      <span className="font-semibold text-ink">{formatUsd(total)}</span> from{" "}
      {count.toLocaleString("en-US")} {count === 1 ? "Payment" : "Payments"}
    </p>
  );
}

function FilteredEmpty({ agent, inRange }: { agent: Agent | undefined; inRange: boolean }) {
  return (
    <Panel className="flex flex-col items-center gap-3 px-5 py-14 text-center">
      <p className="text-sm text-muted-foreground">
        No Payments
        {agent ? (
          <>
            {" for "}
            <span className="font-mono text-[13px] text-ink">{agent.name}</span>
          </>
        ) : null}
        {inRange ? " in this range." : " yet."}
      </p>
      <Link
        to="/payments"
        search={(previous) => ({ ...previous, agent: undefined })}
        replace
        className="rounded-md px-1.5 py-0.5 text-sm font-semibold text-link outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        Show all Agents
      </Link>
    </Panel>
  );
}
