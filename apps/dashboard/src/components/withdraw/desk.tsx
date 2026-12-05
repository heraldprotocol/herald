import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAccount } from "wagmi";
import { Figure } from "@/components/brand/marks";
import { Notice, Panel } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Cheque } from "@/components/withdraw/cheque";
import { usd } from "@/components/withdraw/money";
import { ToGroup } from "@/components/withdraw/destination";
import {
  chainOptions,
  crossChainGate,
  destinationOf,
  emptyDraft,
  fundingOf,
  holdingsOf,
  isSwap,
  listedFor,
  partNote,
  planOf,
  recipientOf,
  setupHint,
  setupNeed,
  staysNote,
  tokenChoiceFor,
} from "@/components/withdraw/draft";
import type { Funding } from "@/components/withdraw/draft";
import type { Draft } from "@/components/withdraw/draft";
import { usePastedToken } from "@/components/withdraw/pasted-token";
import { ReviewColumn } from "@/components/withdraw/review";
import { FromGroup } from "@/components/withdraw/from";
import { api } from "@/lib/api";
import { chainsOf } from "@/lib/marks";
import { keys, useBalances, useChainSetups, useEnvironment, useSession } from "@/lib/queries";
import type { Agent, WithdrawalView } from "@/lib/relayer";

type Phase =
  | { name: "form" }
  | { name: "review"; withdrawal: WithdrawalView }
  | { name: "approved"; withdrawal: WithdrawalView };

const returnAfterMs = 2800;

export function WithdrawDesk({
  agents,
  agent,
  onAgent,
  onApproved,
  onView,
}: {
  agents: Array<Agent>;
  agent: Agent;
  onAgent: (agentId: string) => void;
  onApproved: (withdrawalId: string) => void;
  onView: (withdrawalId: string) => void;
}) {
  const queryClient = useQueryClient();
  const environment = useEnvironment();
  const gate = crossChainGate(environment);
  const chains = chainsOf(environment);
  const [entry] = useBalances([agent]);
  const balances = entry?.balances ?? [];
  const balancesLoading = entry?.loading ?? true;
  const setups = useChainSetups(agent.id);
  const session = useSession();
  const signer = session.data?.isOk() ? session.data.value?.signer : undefined;
  const { address } = useAccount();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [phase, setPhase] = useState<Phase>({ name: "form" });
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string>();
  const summary = useRef<HTMLDivElement>(null);

  const destinationId = destinationOf(draft, holdingsOf(balances), chains);
  const destination = chains.find((chain) => chain.chainId === destinationId);
  const funding = fundingOf({ balances, destination: destinationId, gate, amount: draft.amount });
  const options = chainOptions(chains, balances, gate);
  const chainNote = partNote(funding, destination, gate);
  const notes = [
    staysNote(funding, gate),
    funding.unread
      ? "Part of this Balance couldn’t be read just now, so it isn’t counted. It refreshes on its own."
      : undefined,
  ].flatMap((note) => (note === undefined ? [] : [note]));
  const choice = destination ? tokenChoiceFor(destination, draft.token) : "stable";
  const pastedToken = usePastedToken(destination?.chainId, choice === "pasted" ? draft.pasted : "");
  const token =
    choice === "pasted"
      ? pastedToken.state === "ok"
        ? pastedToken.token
        : undefined
      : destination
        ? listedFor(destination, choice)
        : undefined;
  const recipient = recipientOf(draft, address ?? signer);
  const plan = planOf({ funding, destination: destinationId, token, recipient });
  const swap = isSwap(destination, token);
  const locked = phase.name !== "form" || building;

  useEffect(() => {
    if (phase.name !== "approved") {
      return;
    }
    const timer = setTimeout(() => {
      setPhase({ name: "form" });
      setDraft(emptyDraft);
    }, returnAfterMs);
    return () => clearTimeout(timer);
  }, [phase.name]);

  function update(change: Partial<Draft>) {
    setBuildError(undefined);
    setDraft((current) => ({ ...current, ...change }));
  }

  async function review() {
    if (!plan) {
      return;
    }
    setBuilding(true);
    setBuildError(undefined);
    const built = await api.build(agent.id, plan);
    setBuilding(false);
    if (built.isErr()) {
      setBuildError(built.error.message);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: keys.withdrawals(agent.id) });
    setPhase({ name: "review", withdrawal: built.value });
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const offset = window.matchMedia("(min-width: 1024px)").matches ? 104 : 128;
    requestAnimationFrame(() => {
      const top = (summary.current?.getBoundingClientRect().top ?? 0) - offset;
      if (top > 24) {
        window.scrollBy({ top, behavior: reduce ? "auto" : "smooth" });
      }
    });
  }

  function approved(withdrawal: WithdrawalView) {
    setPhase({ name: "approved", withdrawal });
    onApproved(withdrawal.id);
    toast.success("Withdrawal approved", {
      description: "Herald is sending it now. Each Transfer’s status shows in Withdrawals.",
      action: { label: "View", onClick: () => onView(withdrawal.id) },
    });
  }

  const blocker = blockerOf({
    loading: balancesLoading,
    funding,
    destination: destination?.name,
    crossChain: gate.available,
    pasting: choice === "pasted" && token === undefined,
    recipientError: recipient.error !== undefined,
  });
  const setup = setupHint(
    setupNeed(
      [
        ...funding.sources.map((source) => source.chainId),
        ...(destinationId ? [destinationId] : []),
      ],
      setups,
    ),
  );

  const reviewLabel = building
    ? swap
      ? "Getting a Uniswap quote…"
      : "Building the Withdrawal…"
    : "Review Withdrawal";

  return (
    <div className="grid items-start gap-8 lg:grid-cols-12">
      <form
        id="withdraw-form"
        className="flex min-w-0 flex-col gap-5 lg:col-span-7"
        onSubmit={(event) => {
          event.preventDefault();
          void review();
        }}
      >
        <Panel className="flex flex-col gap-10 p-5 sm:p-8">
          <FromGroup
            agents={agents}
            agent={agent}
            onAgent={onAgent}
            loading={balancesLoading}
            failed={!balancesLoading && balances.length === 0}
            funding={funding}
            notes={notes}
            amount={draft.amount}
            onAmount={(text) => update({ amount: text })}
            locked={locked}
          />
          <ToGroup
            options={options}
            destination={destination}
            gate={gate}
            onDestination={(chainId) => update({ destination: chainId })}
            token={choice}
            onToken={(next) => update({ token: next })}
            pasted={draft.pasted}
            onPasted={(text) => update({ pasted: text })}
            pastedToken={pastedToken}
            recipient={recipient}
            onRecipient={(text) => update({ recipient: text })}
            locked={locked}
            chainNote={chainNote}
          />
        </Panel>

        {phase.name === "form" ? null : (
          <div className="rounded-xl border border-dashed border-ink/25 px-4 py-3 text-[13px] text-muted-foreground">
            {phase.name === "approved"
              ? "Approved. The form opens again in a moment."
              : "This Withdrawal is built. To change it, press Edit next to Withdraw."}
          </div>
        )}
      </form>

      <div ref={summary} className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-24 lg:col-span-5">
        {phase.name === "form" ? (
          <>
            <Cheque
              agent={agent}
              signer={signer}
              face={{
                mode: "draft",
                moving: funding.moving,
                destination,
                token,
                swap,
                recipient: recipient.address,
              }}
            />
            <div className="flex flex-col gap-2.5">
              <Button
                type="submit"
                form="withdraw-form"
                size="lg"
                className="h-11 w-full gap-2 px-5 text-[15px] max-lg:hidden"
                disabled={plan === undefined || building}
                aria-describedby={blocker ? "withdraw-blocker" : undefined}
              >
                {building ? <Spinner data-icon="inline-start" /> : null}
                {reviewLabel}
              </Button>
              {blocker ? (
                <p id="withdraw-blocker" className="px-1 text-[13px] text-muted-foreground">
                  {blocker}
                </p>
              ) : (
                <p className="px-1 text-[13px] text-muted-foreground">
                  Reviewing counts toward 10 Withdrawals per Agent per day.
                </p>
              )}
              {setup ? (
                <p className="px-1 text-[13px] leading-relaxed text-pretty text-muted-foreground">
                  {setup}
                </p>
              ) : null}
            </div>
            {buildError ? (
              <Notice tone="danger" title="Couldn’t build the Withdrawal">
                {buildError}
              </Notice>
            ) : null}
          </>
        ) : (
          <ReviewColumn
            key={phase.withdrawal.id}
            agent={agent}
            withdrawal={phase.withdrawal}
            setups={setups}
            signer={signer}
            approved={phase.name === "approved"}
            onEdit={() => setPhase({ name: "form" })}
            onApproved={approved}
          />
        )}
      </div>

      {phase.name === "form" ? (
        <div
          data-action-bar
          className="sticky bottom-0 z-30 -mx-5 flex h-(--action-bar) items-start gap-4 border-t border-border bg-background/95 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md sm:-mx-8 sm:px-8 lg:hidden"
        >
          <span className="flex shrink-0 flex-col">
            <span className="text-[11px] text-muted-foreground">You send</span>
            <Figure className="text-[1.375rem] leading-tight">{usd(funding.moving)}</Figure>
          </span>
          <Button
            type="submit"
            form="withdraw-form"
            size="lg"
            className="h-11 min-w-0 flex-1 gap-2 px-5 text-[15px]"
            disabled={plan === undefined || building}
            aria-describedby={blocker ? "withdraw-blocker" : undefined}
          >
            {building ? <Spinner data-icon="inline-start" /> : null}
            {reviewLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function blockerOf(input: {
  loading: boolean;
  funding: Funding;
  destination: string | undefined;
  crossChain: boolean;
  pasting: boolean;
  recipientError: boolean;
}): string | undefined {
  if (input.loading) {
    return "Reading the Balance.";
  }
  if (input.funding.error) {
    return "Fix the amount first.";
  }
  if (input.funding.sources.length === 0) {
    if (input.funding.total === 0n) {
      return "This Agent has no Balance yet. It grows as Buyers pay.";
    }
    return input.crossChain
      ? "Every part of this Balance is under $1, so nothing can move yet."
      : `Less than $1 of this Balance is on ${input.destination ?? "this chain"}. Pick another chain under To.`;
  }
  if (input.pasting) {
    return "Paste a token address Herald can read.";
  }
  if (input.recipientError) {
    return "Enter a valid recipient.";
  }
  return undefined;
}
