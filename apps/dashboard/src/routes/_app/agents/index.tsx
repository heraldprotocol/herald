import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { CreateAgentDialog } from "@/components/agents/create-agent";
import { receivedOf } from "@/components/agents/received";
import { AgentRow, EmptySlot, SlotSkeleton, maxAgents } from "@/components/agents/roster";
import { Notice, Page, PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { totalOf } from "@/lib/balances";
import { useAgentList, useAgents, useBalances, usePayments } from "@/lib/queries";

export const Route = createFileRoute("/_app/agents/")({
  validateSearch: z.object({ create: z.boolean().optional() }),
  component: Agents,
});

function Agents() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const query = useAgents();
  const { agents, loading, error } = useAgentList();
  const balances = useBalances(agents);
  const logged = usePayments(agents);
  const atCap = !loading && agents.length >= maxAgents;
  const free = Math.max(0, maxAgents - agents.length);

  function setCreating(open: boolean) {
    void navigate({ search: open ? { create: true } : {}, replace: !open });
  }

  return (
    <Page>
      <PageHeader
        title={
          <span className="flex items-baseline gap-3">
            Agents
            {loading || error ? null : (
              <span className="font-sans text-base font-normal tracking-normal text-muted-foreground tabular-nums">
                {agents.length} of {maxAgents}
              </span>
            )}
          </span>
        }
        description="Each Agent has an Agent name and one Receiving Address, the same on every chain. Buyers pay it per call."
      />
      {error === undefined ? (
        <ul aria-label="Your Agents" className="-mt-4 flex flex-col gap-3">
          {loading
            ? Array.from({ length: maxAgents }, (_, index) => (
                <li key={index}>
                  <SlotSkeleton />
                </li>
              ))
            : null}
          {balances.map((entry) => (
            <li key={entry.agent.id}>
              <AgentRow
                agent={entry.agent}
                balance={totalOf(entry.balances)}
                balanceLoading={entry.loading}
                received={receivedOf(
                  logged.payments.filter((payment) => payment.agent.id === entry.agent.id),
                )}
                paymentsLoading={logged.loading}
              />
            </li>
          ))}
          {loading || free === 0 ? null : (
            <li>
              <EmptySlot free={free} />
            </li>
          )}
        </ul>
      ) : (
        <Notice
          tone="danger"
          title="Couldn’t load your Agents"
          action={
            <Button variant="outline" onClick={() => void query.refetch()}>
              Try again
            </Button>
          }
        >
          {error}
        </Notice>
      )}
      {atCap ? (
        <p className="-mt-8 text-sm text-muted-foreground">
          You have {maxAgents} Agents, the most a Provider can have.
        </p>
      ) : null}
      <CreateAgentDialog open={search.create === true && !atCap} onOpenChange={setCreating} />
    </Page>
  );
}
