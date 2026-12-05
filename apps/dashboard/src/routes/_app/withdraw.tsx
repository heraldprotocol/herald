import { Link, createFileRoute } from "@tanstack/react-router";
import { cn } from "cn";
import { PlusIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Guilloche } from "@/components/brand/guilloche";
import { Notice, Page, PageHeader, Panel } from "@/components/layout";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { WithdrawDesk } from "@/components/withdraw/desk";
import { WithdrawalHistory } from "@/components/withdraw/history";
import { useAgentList } from "@/lib/queries";

export const Route = createFileRoute("/_app/withdraw")({
  validateSearch: z.object({ agent: z.string().optional(), withdrawal: z.string().optional() }),
  component: Withdraw,
});

const highlightMs = 6000;

function Withdraw() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { agents, loading, error } = useAgentList();
  const agent = agents.find((candidate) => candidate.id === search.agent) ?? agents[0];
  const [highlight, setHighlight] = useState<string>();

  useEffect(() => {
    if (highlight === undefined) {
      return;
    }
    const timer = setTimeout(() => setHighlight(undefined), highlightMs);
    return () => clearTimeout(timer);
  }, [highlight]);

  const header = (
    <PageHeader
      title="Withdraw"
      description="Move an Agent’s Balance into one token on one chain. Your Signer approves it with one signature, and Herald pays the gas."
    />
  );

  if (loading) {
    return (
      <Page>
        {header}
        <div className="grid gap-8 lg:grid-cols-12">
          <Skeleton className="h-[640px] rounded-xl lg:col-span-7" />
          <Skeleton className="h-[440px] rounded-xl lg:col-span-5" />
        </div>
      </Page>
    );
  }

  if (error) {
    return (
      <Page>
        {header}
        <Notice tone="danger" title="Couldn’t load your Agents">
          {error} Reload the page to try again.
        </Notice>
      </Page>
    );
  }

  if (!agent) {
    return (
      <Page>
        {header}
        <NoAgents />
      </Page>
    );
  }

  return (
    <Page>
      {header}
      <WithdrawDesk
        key={agent.id}
        agents={agents}
        agent={agent}
        onAgent={(agentId) => void navigate({ search: { agent: agentId }, replace: true })}
        onApproved={setHighlight}
        onView={(withdrawalId) =>
          void navigate({ search: { agent: agent.id, withdrawal: withdrawalId } })
        }
      />
      <WithdrawalHistory
        agent={agent}
        highlight={highlight}
        open={search.withdrawal}
        onOpen={(withdrawalId) =>
          void navigate({ search: { agent: agent.id, withdrawal: withdrawalId } })
        }
        onClose={() => void navigate({ search: { agent: agent.id }, replace: true })}
      />
    </Page>
  );
}

function NoAgents() {
  return (
    <Panel className="overflow-hidden">
      <Guilloche className="absolute inset-0 size-full opacity-70 dark:opacity-50" />
      <div className="relative flex flex-col gap-4 p-8 sm:p-10">
        <h2 className="font-heading text-[1.75rem] leading-tight font-medium text-ink">
          No Agents to withdraw from
        </h2>
        <p className="max-w-md text-[15px] leading-relaxed text-muted-foreground">
          Buyers pay an Agent’s Receiving Address, and you withdraw from there. Create an Agent
          first. It’s free.
        </p>
        <Link
          to="/agents"
          search={{ create: true }}
          className={cn(buttonVariants({ size: "lg" }), "h-11 w-fit gap-2 px-5 text-[15px]")}
        >
          <PlusIcon />
          Create Agent
        </Link>
      </div>
    </Panel>
  );
}
