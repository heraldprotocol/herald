import { Collapsible } from "@base-ui/react/collapsible";
import type { Chain } from "@hrld/core/environments";
import { cn } from "cn";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Guilloche } from "@/components/brand/guilloche";
import { ChainIcon, ChainName, Figure, Micr, TokenIcon } from "@/components/brand/marks";
import { SignatureStroke } from "@/components/brand/signature";
import { Stamp } from "@/components/brand/status";
import { Panel } from "@/components/layout";
import { toScaled, usd } from "@/components/withdraw/money";
import {
  amountText,
  deadlineOf,
  hasSwap,
  kindLabel,
  minimumOf,
  outputOf,
} from "@/components/withdraw/view";
import { formatDateTime, formatShortDate, shorten } from "@/lib/format";
import { chainById, tokenMark } from "@/lib/marks";
import type { TokenMark } from "@/lib/marks";
import type { Agent, WithdrawalView } from "@/lib/relayer";

export type ChequeFace =
  | {
      mode: "draft";
      moving: bigint;
      destination: Chain | undefined;
      token: TokenMark | undefined;
      swap: boolean;
      recipient: string | undefined;
    }
  | { mode: "built"; withdrawal: WithdrawalView; signing: boolean; signed: boolean };

export function Cheque({
  agent,
  signer,
  face,
}: {
  agent: Agent;
  signer: string | undefined;
  face: ChequeFace;
}) {
  const [today] = useState(() => formatShortDate(new Date()));
  const built = face.mode === "built" ? face.withdrawal : undefined;
  const recipient = built
    ? built.message.recipient
    : face.mode === "draft"
      ? face.recipient
      : undefined;
  return (
    <Panel className="overflow-hidden">
      <Guilloche className="absolute inset-0 size-full opacity-70 dark:opacity-50" />
      <div className="pointer-events-none absolute inset-2.5 rounded-[10px] border border-guilloche" />
      <div className="relative flex flex-col gap-5 p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="font-heading text-[17px] text-ink italic">Withdrawal</h2>
            <span className="truncate font-mono text-xs text-muted-foreground">{agent.name}</span>
          </div>
          <span className="shrink-0 pt-1 text-right text-xs text-muted-foreground tabular-nums">
            {built ? formatShortDate(built.createdAt) : today}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="font-heading text-[15px] text-ink italic">Pay to the order of</span>
          <div className="flex min-h-8 items-end border-b border-ink/25 pb-1.5">
            {recipient ? (
              <Micr value={recipient} className="text-[15px]" />
            ) : (
              <span className="text-sm text-muted-foreground">Enter a recipient</span>
            )}
          </div>
        </div>

        {face.mode === "draft" ? (
          <>
            <Amount value={face.moving} />
            <Into chain={face.destination} token={face.token} />
            {face.swap ? (
              <p className="-mt-1 text-[13px] text-muted-foreground">
                You’ll see the Uniswap quote before you sign.
              </p>
            ) : null}
          </>
        ) : null}

        {built ? (
          <>
            <Amount value={sentOf(built)} />
            <Into
              chain={chainById(built.destination.chainId)}
              token={tokenMark(built.destination.chainId, built.destination.token)}
            />
            <Totals withdrawal={built} />
            <Signs withdrawal={built} />
          </>
        ) : null}

        <div className="flex flex-col-reverse gap-5 pt-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] text-muted-foreground">Receiving Address</span>
            <Micr value={agent.receivingAddress} className="text-xs" />
          </div>
          <Signature
            signer={signer}
            signing={face.mode === "built" && face.signing}
            signed={face.mode === "built" && face.signed}
          />
        </div>
      </div>
    </Panel>
  );
}

function sentOf(withdrawal: WithdrawalView): bigint | undefined {
  let total = 0n;
  for (const transfer of withdrawal.transfers) {
    if (transfer.token.decimals === undefined) {
      return undefined;
    }
    total += toScaled(BigInt(transfer.maxAmount), transfer.token.decimals);
  }
  return total;
}

function Amount({ value }: { value: bigint | undefined }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs text-muted-foreground">You send</span>
      <Figure
        className={cn(
          "text-[clamp(2.5rem,5vw,3.25rem)] leading-none tracking-[-0.01em]",
          value === 0n && "text-muted-foreground",
        )}
      >
        {value === undefined ? "Unknown amount" : usd(value)}
      </Figure>
      <div className="h-px w-full bg-ink/25" />
    </div>
  );
}

function Into({ chain, token }: { chain: Chain | undefined; token: TokenMark | undefined }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
      <span className="text-muted-foreground">Into</span>
      {token ? (
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
          <TokenIcon token={token} className="size-4" />
          {token.symbol}
        </span>
      ) : (
        <span className="text-muted-foreground">a token</span>
      )}
      <span className="text-muted-foreground">on</span>
      {chain ? (
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
          <ChainIcon chain={chain} className="size-4 rounded-[4px]" />
          {chain.name}
        </span>
      ) : (
        <span className="text-muted-foreground">a chain</span>
      )}
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="shrink-0 text-muted-foreground">{term}</dt>
      <dd className="min-w-0 text-right font-medium text-ink tabular-nums">{children}</dd>
    </div>
  );
}

function Totals({ withdrawal }: { withdrawal: WithdrawalView }) {
  const token = withdrawal.destination.token;
  const swap = hasSwap(withdrawal);
  return (
    <dl className="-mx-3 flex flex-col divide-y divide-border/80 rounded-lg bg-card/85 px-3 text-[13px]">
      {swap ? (
        <>
          <Row term="Expected">≈ {amountText(outputOf(withdrawal), token)} after fees</Row>
          <Row term="Receive at least">{amountText(minimumOf(withdrawal), token)}</Row>
          <Row term="Route">Powered by Uniswap Labs</Row>
        </>
      ) : (
        <Row term="You receive">{amountText(outputOf(withdrawal), token)}</Row>
      )}
      <Row term="Approve before">{formatDateTime(deadlineOf(withdrawal))}</Row>
    </dl>
  );
}

function Signs({ withdrawal }: { withdrawal: WithdrawalView }) {
  const token = withdrawal.destination.token;
  const count = withdrawal.transfers.length;
  return (
    <Collapsible.Root className="-mx-3 -mt-2 rounded-lg bg-card/85 text-[13px]">
      <Collapsible.Trigger className="group flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left font-medium text-ink transition-colors duration-150 ease-out outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50">
        <span>
          What your wallet signs
          <span className="font-normal text-muted-foreground">
            {" "}
            · {count === 1 ? "1 Transfer" : `${count} Transfers`}
          </span>
        </span>
        <ChevronDownIcon
          aria-hidden
          className="size-4 text-muted-foreground transition-transform duration-200 ease-out group-data-[panel-open]:rotate-180 motion-reduce:transition-none"
        />
      </Collapsible.Trigger>
      <Collapsible.Panel className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-250 ease-(--ease-out-quint) data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <ol className="flex flex-col divide-y divide-border/80 border-t border-border/80 px-3">
          {withdrawal.transfers.map((transfer) => {
            const minPrice = withdrawal.message.transfers[transfer.index]?.minPrice ?? 0n;
            return (
              <li key={transfer.index} className="flex flex-col gap-1 py-2.5">
                <span className="flex items-center justify-between gap-3">
                  <ChainName chainId={transfer.chainId} className="font-medium text-ink" />
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {kindLabel[transfer.kind]}
                  </span>
                </span>
                <span className="flex items-baseline justify-between gap-4">
                  <span className="text-muted-foreground">At most</span>
                  <span className="font-medium text-ink tabular-nums">
                    {amountText(transfer.maxAmount, transfer.token)}
                  </span>
                </span>
                {transfer.kind === "SWAP" ? (
                  <span className="flex items-baseline justify-between gap-4">
                    <span className="text-muted-foreground">Minimum price</span>
                    <span className="text-right font-medium text-ink tabular-nums">
                      {amountText(minPrice, token)} per {transfer.token.symbol ?? "input token"}
                    </span>
                  </span>
                ) : null}
              </li>
            );
          })}
          <li className="flex flex-col gap-1 py-2.5">
            <span className="text-muted-foreground">Recipient</span>
            <span className="font-mono text-[12.5px] tracking-[0.02em] break-all text-ink">
              {withdrawal.message.recipient}
            </span>
          </li>
        </ol>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

function Signature({
  signer,
  signing,
  signed,
}: {
  signer: string | undefined;
  signing: boolean;
  signed: boolean;
}) {
  return (
    <div className="relative flex w-full flex-col gap-1.5 sm:w-[58%]">
      <div className="flex flex-col">
        {signer && signed ? (
          <SignatureStroke address={signer} drawing className="-mb-1" />
        ) : (
          <div aria-hidden className="-mb-1 aspect-[190/32] w-[72%]" />
        )}
        <div aria-hidden className="h-px w-full bg-ink/40" />
      </div>
      <span className="text-[11px] whitespace-nowrap text-muted-foreground">
        Signer {signer ? <span className="micr text-ink">{shorten(signer)}</span> : null}
      </span>
      {signing && !signed ? (
        <span aria-live="polite" className="absolute top-1 right-0 text-xs font-medium text-link">
          Sign in your wallet
        </span>
      ) : null}
      {signed ? (
        <span role="status" className="absolute -top-2 -right-2">
          <Stamp tone="success" label="Approved" className="motion-safe:[animation-delay:780ms]" />
        </span>
      ) : null}
    </div>
  );
}
