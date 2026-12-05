import { useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { z } from "zod";
import { AgentPicker, allAgents } from "@/components/agent-picker";
import { Notice, Page, PageHeader, Panel, Soon } from "@/components/layout";
import { Pager } from "@/components/payments/pager";
import { stablecoinTotal } from "@/components/payments/received";
import { PaymentsTable } from "@/components/payments-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { comingSoon, flags } from "@/lib/flags";
import { formatUsd } from "@/lib/format";
import { keys, useAgentList, usePayments } from "@/lib/queries";
import type { Agent } from "@/lib/relayer";

export const Route = createFileRoute("/_app/payments")({
  validateSearch: z.object({
    agent: z.string().optional(),
    chain: z.number().optional(),
  }),
  component: Payments,
});

const pageSize = 25;

function Payments() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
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
  const shown = filtered.slice((page - 1) * pageSize, page * pageSize);
  const top = useRef<HTMLElement>(null);
  const filteredOut = !loading && filtered.length === 0 && agent !== undefined;
  const error = list.error ?? logged.error;

  function choose(next: string | undefined) {
    void navigate({ search: { agent: next }, replace: true });
  }

  function turn(next: number) {
    setPaging({ filter, page: next });
    const section = top.current;
    if (section && section.getBoundingClientRect().top < 0) {
      section.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    }
  }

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
    <Page>
      <PageHeader
        title="Payments"
        description="Every Payment Herald’s Facilitator settled for your Agents. Payments settled by other Facilitators still count in your Balance but aren’t listed here."
      />
      <section aria-label="Payment list" ref={top} className="flex scroll-mt-24 flex-col gap-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div role="group" aria-label="Filter Payments" className="flex">
            <AgentPicker
              agents={list.agents}
              value={agent?.id ?? allAgents}
              onChange={(value) => choose(value === allAgents ? undefined : value)}
              className="w-full min-w-0 bg-card sm:w-auto sm:min-w-56"
            />
          </div>
          <Summary count={filtered.length} total={stablecoinTotal(filtered)} loading={loading} />
        </div>
        {error === undefined ? null : (
          <Notice
            tone="danger"
            title={
              list.error === undefined ? "Couldn’t load some Payments" : "Couldn’t load your Agents"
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
          <FilteredEmpty agent={agent} />
        ) : (
          <PaymentsTable
            payments={shown}
            loading={loading}
            empty={
              list.agents.length === 0 && !loading
                ? "No Payments yet. Create an Agent, and its Payments show here."
                : undefined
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
          {pages > 1 ? <Pager page={page} pages={pages} onPage={turn} /> : null}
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
    <p className="text-sm text-muted-foreground" aria-live="polite">
      <span className="font-semibold text-ink tabular-nums">{count.toLocaleString("en-US")}</span>{" "}
      {count === 1 ? "Payment" : "Payments"} ·{" "}
      <span className="font-semibold text-ink tabular-nums">{formatUsd(total)}</span> received
      {flags.paymentsHistory ? null : ", latest per Agent"}
    </p>
  );
}

function FilteredEmpty({ agent }: { agent: Agent | undefined }) {
  return (
    <Panel className="flex flex-col items-center gap-3 px-5 py-14 text-center">
      <p className="text-sm text-muted-foreground">
        No Payments
        {agent ? (
          <>
            {" for "}
            <span className="font-mono text-[13px] text-ink">{agent.name}</span>
          </>
        ) : null}{" "}
        yet.
      </p>
      <Link
        to="/payments"
        search={{}}
        replace
        className="rounded-md px-1.5 py-0.5 text-sm font-semibold text-link outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        Show all Agents
      </Link>
    </Panel>
  );
}
