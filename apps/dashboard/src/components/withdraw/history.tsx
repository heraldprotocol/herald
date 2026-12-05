import { cn } from "cn";
import type { ReactNode } from "react";
import { ChainIcon, ChainName, ExplorerLink, Micr, TokenIcon } from "@/components/brand/marks";
import { SignatureStroke } from "@/components/brand/signature";
import { Stamp, StatusMark, transferStatus, withdrawalStatus } from "@/components/brand/status";
import { Notice, Panel, Section } from "@/components/layout";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { amountText, chainLabel, hasSwap, kindLabel, outputOf } from "@/components/withdraw/view";
import type { Transfer } from "@/components/withdraw/view";
import { formatAgo, formatDateTime, formatToken, shorten } from "@/lib/format";
import { chainById, tokenMark } from "@/lib/marks";
import { useSession, useWithdrawals } from "@/lib/queries";
import type { Agent, WithdrawalView } from "@/lib/relayer";

export function WithdrawalHistory({
  agent,
  highlight,
  open,
  onOpen,
  onClose,
}: {
  agent: Agent;
  highlight: string | undefined;
  open: string | undefined;
  onOpen: (withdrawalId: string) => void;
  onClose: () => void;
}) {
  const { withdrawals, loading, error } = useWithdrawals(agent.id);
  const shown = withdrawals.find((withdrawal) => withdrawal.id === open);

  return (
    <Section id="withdrawals-heading" title="Withdrawals" aside={agent.name}>
      {error ? (
        <Notice tone="danger" title="Couldn’t load Withdrawals">
          {error} The list refreshes on its own.
        </Notice>
      ) : null}
      <Panel className="overflow-hidden">
        <div className="hidden grid-cols-[9rem_minmax(0,1fr)_12rem] gap-4 border-b border-border px-5 py-3 text-xs font-medium text-muted-foreground sm:grid">
          <span>Built</span>
          <span>Amount</span>
          <span className="text-right">Status</span>
        </div>
        {loading ? (
          <div className="flex flex-col gap-3 p-5">
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-full" />
          </div>
        ) : null}
        {!loading && withdrawals.length === 0 && !error ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">
            No Withdrawals yet. Each one shows here with its status.
          </p>
        ) : null}
        <ul className="divide-y divide-border">
          {withdrawals.map((withdrawal) => (
            <li key={withdrawal.id}>
              <HistoryRow
                withdrawal={withdrawal}
                fresh={highlight === withdrawal.id}
                onOpen={() => onOpen(withdrawal.id)}
              />
            </li>
          ))}
        </ul>
      </Panel>
      <Sheet
        open={open !== undefined}
        onOpenChange={(next) => {
          if (!next) {
            onClose();
          }
        }}
      >
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-md">
          {shown ? (
            <WithdrawalDetail withdrawal={shown} agent={agent} />
          ) : (
            <SheetHeader className="gap-3 p-6">
              <SheetTitle className="font-heading text-xl text-ink">Withdrawal</SheetTitle>
              {loading ? (
                <Skeleton className="h-24 w-full" />
              ) : (
                <SheetDescription>
                  This Withdrawal isn’t in {agent.name}’s history on this Environment. Pick one from
                  the list.
                </SheetDescription>
              )}
            </SheetHeader>
          )}
        </SheetContent>
      </Sheet>
    </Section>
  );
}

function AmountCell({ withdrawal }: { withdrawal: WithdrawalView }) {
  const { chainId, token } = withdrawal.destination;
  const mark = tokenMark(chainId, token);
  const chain = chainById(chainId);
  const symbol = mark?.symbol ?? token.symbol;
  const output = outputOf(withdrawal);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <TokenIcon token={mark} className="size-4 shrink-0" />
        <span className="truncate font-semibold text-ink tabular-nums">
          {hasSwap(withdrawal) ? "≈ " : ""}
          {token.decimals === undefined
            ? amountText(output, token)
            : formatToken(output, token.decimals, symbol)}
        </span>
      </span>
      <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px]">
        <span className="text-muted-foreground">on</span>
        <ChainIcon chain={chain} className="size-4 shrink-0 rounded-[4px]" />
        <span className="truncate text-ink">{chainLabel(chainId)}</span>
      </span>
    </span>
  );
}

function HistoryRow({
  withdrawal,
  fresh,
  onOpen,
}: {
  withdrawal: WithdrawalView;
  fresh: boolean;
  onOpen: () => void;
}) {
  const status = withdrawalStatus(withdrawal);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className={cn(
        "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-5 py-4 text-left text-sm transition-colors duration-700 ease-out outline-none hover:bg-accent/50 focus-visible:bg-accent sm:grid-cols-[9rem_minmax(0,1fr)_12rem] sm:gap-4",
        fresh && "bg-primary/8 duration-150",
      )}
    >
      <span className="order-3 text-xs text-muted-foreground sm:order-none sm:text-sm">
        <Tooltip>
          <TooltipTrigger render={<span>{formatAgo(withdrawal.createdAt)}</span>} />
          <TooltipContent>{formatDateTime(withdrawal.createdAt)}</TooltipContent>
        </Tooltip>
      </span>
      <span className="order-1 flex min-w-0 sm:order-none">
        <AmountCell withdrawal={withdrawal} />
      </span>
      <span className="order-2 flex justify-end sm:order-none">
        <StatusMark {...status} className="text-[13px]" />
        {fresh ? <span className="sr-only">, just approved</span> : null}
      </span>
    </button>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-muted-foreground">{term}</dt>
      <dd className="min-w-0 text-right font-medium text-ink tabular-nums">{children}</dd>
    </div>
  );
}

function WithdrawalDetail({ withdrawal, agent }: { withdrawal: WithdrawalView; agent: Agent }) {
  const session = useSession();
  const signer = session.data?.isOk() ? session.data.value?.signer : undefined;
  const status = withdrawalStatus(withdrawal);
  const token = withdrawal.destination.token;
  const mark = tokenMark(withdrawal.destination.chainId, token);
  return (
    <>
      <SheetHeader className="relative gap-1 overflow-hidden border-b border-border p-6 pr-14">
        <SheetTitle className="font-heading text-2xl font-normal text-ink">
          {hasSwap(withdrawal) ? "≈ " : ""}
          {amountText(outputOf(withdrawal), token)}
        </SheetTitle>
        <SheetDescription>
          Withdrawal from <span className="font-mono text-[13px] text-ink">{agent.name}</span>,
          built {formatDateTime(withdrawal.createdAt)}
        </SheetDescription>
        <div className="flex flex-wrap items-end gap-x-5 gap-y-4 pt-4">
          {signer && withdrawal.approvedAt ? (
            <div className="flex w-40 flex-col gap-1.5">
              <div className="flex flex-col">
                <SignatureStroke address={signer} className="-mb-1 opacity-35" />
                <div aria-hidden className="h-px w-full bg-ink/40" />
              </div>
              <span className="text-[11px] whitespace-nowrap text-muted-foreground">
                Signer <span className="micr text-ink">{shorten(signer)}</span>
              </span>
            </div>
          ) : null}
          <span className="pb-5">
            <Stamp tone={status.tone} label={status.label} />
          </span>
        </div>
      </SheetHeader>
      <div className="flex flex-col gap-8 p-6">
        <dl className="flex flex-col divide-y divide-border text-[13px]">
          <Fact term="Into">
            <span className="inline-flex items-center gap-1.5">
              <TokenIcon token={mark} className="size-4" />
              {mark ? `${mark.name} · ${mark.symbol}` : (token.symbol ?? "Token")}
            </span>
          </Fact>
          <Fact term="On">
            <ChainName chainId={withdrawal.destination.chainId} />
          </Fact>
          <Fact term="Recipient">
            <Micr value={withdrawal.message.recipient} className="text-xs" />
          </Fact>
          <Fact term="Approved">
            {withdrawal.approvedAt ? formatDateTime(withdrawal.approvedAt) : "Not approved"}
          </Fact>
          {withdrawal.endedAt ? (
            <Fact term="Ended">{formatDateTime(withdrawal.endedAt)}</Fact>
          ) : null}
        </dl>
        <section aria-labelledby="sheet-transfers" className="flex flex-col gap-3">
          <h3 id="sheet-transfers" className="text-sm font-semibold text-ink">
            {withdrawal.transfers.length === 1
              ? "1 Transfer"
              : `${withdrawal.transfers.length} Transfers`}
          </h3>
          <ol className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {withdrawal.transfers.map((transfer) => (
              <TransferItem key={transfer.index} transfer={transfer} withdrawal={withdrawal} />
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

function TransferItem({
  transfer,
  withdrawal,
}: {
  transfer: Transfer;
  withdrawal: WithdrawalView;
}) {
  const status = transferStatus(transfer.status);
  const token = withdrawal.destination.token;
  return (
    <li className="flex flex-col gap-2.5 p-4 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <span className="inline-flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
          <ChainName chainId={transfer.chainId} />
          <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {kindLabel[transfer.kind]}
          </span>
        </span>
        <StatusMark {...status} className="text-[13px]" />
      </div>
      <p className="text-ink tabular-nums">
        {transfer.amount ? "Sent " : "At most "}
        <span className="font-semibold">
          {amountText(transfer.amount ?? transfer.maxAmount, transfer.token)}
        </span>
        {transfer.kind === "SWAP" && transfer.quotedOutput ? (
          <span className="text-muted-foreground">
            {" "}
            for ≈ {amountText(transfer.quotedOutput, token)}
            {transfer.minimumOutput
              ? `, at least ${amountText(transfer.minimumOutput, token)}`
              : ""}
          </span>
        ) : null}
      </p>
      <div className="flex items-center justify-between gap-3 text-muted-foreground">
        <span className="tabular-nums">
          {transfer.attempts} {transfer.attempts === 1 ? "attempt" : "attempts"}
        </span>
        <ExplorerLink explorer={transfer.explorer} hash={transfer.transactionHash} />
      </div>
      {transfer.error ? (
        <p className="text-destructive">
          {transfer.error}
          {withdrawal.status === "processing" ? " Retrying." : ""}
        </p>
      ) : null}
    </li>
  );
}
