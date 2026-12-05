import { Link, createFileRoute } from "@tanstack/react-router";
import { cn } from "cn";
import { AgentCheque } from "@/components/agents/agent-cheque";
import { PaymentsReceived } from "@/components/agents/received";
import { CopyButton } from "@/components/brand/marks";
import { Notice, Page, PageHeader, Panel, Section } from "@/components/layout";
import { PaymentsTable } from "@/components/payments-table";
import { QuickStart } from "@/components/quick-start";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgentList, useAgents, useBalances, usePayments } from "@/lib/queries";
import type { Agent } from "@/lib/relayer";

export const Route = createFileRoute("/_app/agents/$agentId")({
  component: AgentPage,
});

function AgentPage() {
  const { agentId } = Route.useParams();
  const query = useAgents();
  const { agents, loading, error } = useAgentList();
  const agent = agents.find((candidate) => candidate.id === agentId);

  if (loading) {
    return (
      <Page aria-busy>
        <h1 className="sr-only">Agent</h1>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-10 w-72 max-w-full" />
          <Skeleton className="h-5 w-56" />
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Skeleton className="h-[400px] rounded-xl" />
          <Skeleton className="h-[400px] rounded-xl" />
        </div>
        <Skeleton className="h-[320px] rounded-xl" />
      </Page>
    );
  }

  if (error !== undefined) {
    return (
      <Page>
        <PageHeader title="Agent" />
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
      </Page>
    );
  }

  if (!agent) {
    return <NotFound agentId={agentId} />;
  }

  return <AgentDetail agent={agent} />;
}

function AgentDetail({ agent }: { agent: Agent }) {
  const [entry] = useBalances([agent]);
  const balances = entry?.balances ?? [];
  const logged = usePayments([agent]);

  return (
    <Page>
      <PageHeader
        title={
          <span className="break-all">
            {agent.label}
            <span className="font-mono text-[1.125rem] font-normal tracking-normal text-muted-foreground">
              .xhrld.eth
            </span>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-1 gap-y-1">
            <span>The Agent name is public and safe to ship in your server code.</span>
            <CopyButton value={agent.name} label="Copy Agent name" className="-ml-1.5">
              Copy Agent name
            </CopyButton>
          </span>
        }
        actions={
          <Link
            to="/payments"
            search={{ agent: agent.id }}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-10 px-4")}
          >
            View Payments
          </Link>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <AgentCheque agent={agent} balances={balances} loading={entry?.loading ?? true} />
        <PaymentsReceived
          payments={logged.payments}
          loading={logged.loading}
          error={logged.error}
          className="max-lg:min-h-[340px]"
        />
      </div>
      <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-5">
        <Section
          id="payments-heading"
          title="Latest Payments"
          actions={
            <Link
              to="/payments"
              search={{ agent: agent.id }}
              className="rounded-sm text-sm font-semibold text-link outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              View all Payments
            </Link>
          }
        >
          {logged.error === undefined ? (
            <PaymentsTable
              payments={logged.payments.slice(0, 6)}
              loading={logged.loading}
              compact
              hideAgent
              empty={`No Payments yet. They show here as soon as a Buyer pays ${agent.name}.`}
            />
          ) : (
            <Notice tone="danger" title="Couldn’t load Payments">
              {logged.error}
            </Notice>
          )}
        </Section>
        <Section id="accept-heading" title="Accept Payments">
          <QuickStart name={agent.name} titled={false} />
        </Section>
      </div>
    </Page>
  );
}

function NotFound({ agentId }: { agentId: string }) {
  return (
    <Page>
      <h1 className="sr-only">Agent not found</h1>
      <Panel className="flex flex-col items-start gap-3 px-8 py-12 sm:px-10">
        <h2 className="font-heading text-[1.75rem] leading-tight font-medium text-ink">
          No Agent here
        </h2>
        <p className="max-w-md text-[15px] leading-relaxed text-pretty text-muted-foreground">
          None of your Agents has the ID <span className="font-mono text-ink">{agentId}</span>.
          Check the link, or open one from your Agents.
        </p>
        <Link
          to="/agents"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-2 h-10 px-4")}
        >
          Back to Agents
        </Link>
      </Panel>
    </Page>
  );
}
