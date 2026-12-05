import type { Chain } from "@hrld/core/environments";
import { cn } from "cn";
import type { ReactNode } from "react";
import { AgentPicker } from "@/components/agent-picker";
import { Figure } from "@/components/brand/marks";
import { Soon } from "@/components/layout";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { capLine, roundedNote } from "@/components/withdraw/draft";
import type { Funding, Gate } from "@/components/withdraw/draft";
import { plainUsd, usd } from "@/components/withdraw/money";
import { comingSoon, flags } from "@/lib/flags";
import type { Agent } from "@/lib/relayer";

export function GroupTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-3 font-heading text-[1.25rem] text-ink">
      {children}
      <span aria-hidden className="h-px flex-1 bg-ink/15" />
    </h2>
  );
}

export function FromGroup({
  agents,
  agent,
  onAgent,
  loading,
  failed,
  funding,
  destination,
  gate,
  notes,
  amount,
  onAmount,
  locked,
}: {
  agents: Array<Agent>;
  agent: Agent;
  onAgent: (agentId: string) => void;
  loading: boolean;
  failed: boolean;
  funding: Funding;
  destination: Chain | undefined;
  gate: Gate;
  notes: Array<string>;
  amount: string | undefined;
  onAmount: (text: string | undefined) => void;
  locked: boolean;
}) {
  return (
    <fieldset aria-labelledby="withdraw-from" className="flex min-w-0 flex-col gap-6">
      <GroupTitle id="withdraw-from">From</GroupTitle>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-ink">Agent</span>
        <AgentPicker
          agents={agents}
          value={agent.id}
          onChange={onAgent}
          includeAll={false}
          disabled={locked}
          className="h-10 w-full bg-card sm:w-80"
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-ink">Balance</span>
        {loading ? (
          <Skeleton className="h-7 w-32" />
        ) : (
          <Figure className="text-[1.75rem] leading-none">{usd(funding.total)}</Figure>
        )}
        {loading ? null : (
          <div aria-live="polite" className="flex flex-col gap-1">
            {notes.map((note) => (
              <p key={note} className="max-w-xl text-[13px] leading-relaxed text-muted-foreground">
                {note}
              </p>
            ))}
            {failed ? (
              <p className="text-[13px] text-destructive">
                Couldn’t read the Balance. Reload the page to try again.
              </p>
            ) : null}
          </div>
        )}
      </div>

      <AmountField
        funding={funding}
        destination={destination}
        gate={gate}
        amount={amount}
        loading={loading}
        locked={locked}
        onAmount={onAmount}
      />
    </fieldset>
  );
}

function AmountField({
  funding,
  destination,
  gate,
  amount,
  loading,
  locked,
  onAmount,
}: {
  funding: Funding;
  destination: Chain | undefined;
  gate: Gate;
  amount: string | undefined;
  loading: boolean;
  locked: boolean;
  onAmount: (text: string | undefined) => void;
}) {
  const editable = flags.withdrawAmount && !locked && !loading;
  const max = amount === undefined;
  const hintId = "withdraw-amount-hint";
  const rounded = roundedNote(funding);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="withdraw-amount" className="w-fit text-sm font-medium text-ink">
        Amount
      </label>
      <div className="relative w-full sm:w-80">
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[15px] text-muted-foreground"
        >
          $
        </span>
        <Input
          id="withdraw-amount"
          inputMode="decimal"
          autoComplete="off"
          value={loading ? "" : (amount ?? plainUsd(funding.movable))}
          readOnly={!editable}
          aria-invalid={funding.error ? true : undefined}
          aria-describedby={hintId}
          onChange={(event) => onAmount(event.target.value)}
          className={cn(
            "h-10 bg-card pr-16 pl-6 text-[15px] font-semibold text-ink tabular-nums",
            !editable && "bg-muted/60 text-muted-foreground",
          )}
        />
        {flags.withdrawAmount ? (
          <button
            type="button"
            aria-pressed={max}
            disabled={locked || loading}
            onClick={() => onAmount(undefined)}
            className={cn(
              "absolute top-2 right-2 h-6 rounded-sm px-2 text-[11px] font-semibold tracking-wide uppercase transition-[background-color,color,scale] duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] disabled:opacity-50",
              max ? "bg-ink text-background" : "bg-secondary text-ink hover:bg-accent",
            )}
          >
            Max
          </button>
        ) : null}
      </div>
      <div
        id={hintId}
        aria-live="polite"
        className="flex flex-col gap-1 text-[13px] leading-relaxed"
      >
        {funding.error ? (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-destructive">{funding.error}</span>
            {funding.capped ? <Combining gate={gate} /> : null}
          </p>
        ) : funding.capped && !loading ? (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
            {capLine(funding.movable, destination)}
            <Combining gate={gate} />
          </p>
        ) : rounded ? (
          <p className="text-muted-foreground">{rounded}</p>
        ) : null}
        {flags.withdrawAmount ? null : (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
            Partial amounts
            <Soon>{comingSoon}</Soon>
          </p>
        )}
      </div>
    </div>
  );
}

function Combining({ gate }: { gate: Gate }) {
  return (
    <span className="inline-flex items-center gap-2 text-muted-foreground">
      Combining chains
      <Soon>{gate.reason}</Soon>
    </span>
  );
}
