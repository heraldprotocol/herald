import { Collapsible } from "@base-ui/react/collapsible";
import type { Chain } from "@hrld/core/environments";
import { cn } from "cn";
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ChainIcon, ChainName, Figure, Micr, TokenIcon } from "@/components/brand/marks";
import { StatusMark } from "@/components/brand/status";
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
import { formatDateTime } from "@/lib/format";
import { chainById, tokenMark } from "@/lib/marks";
import type { TokenMark } from "@/lib/marks";
import type { WithdrawalView } from "@/lib/relayer";

export type SummaryFace =
  | {
      mode: "draft";
      moving: bigint;
      destination: Chain | undefined;
      token: TokenMark | undefined;
      recipient: string | undefined;
      estimate: string | undefined;
    }
  | { mode: "built"; withdrawal: WithdrawalView; approved: boolean };

export function WithdrawalSummary({ face }: { face: SummaryFace }) {
  const built = face.mode === "built" ? face.withdrawal : undefined;
  const sent = built ? sentOf(built) : face.mode === "draft" ? face.moving : undefined;
  const chain = built
    ? chainById(built.destination.chainId)
    : face.mode === "draft"
      ? face.destination
      : undefined;
  const token = built
    ? tokenMark(built.destination.chainId, built.destination.token)
    : face.mode === "draft"
      ? face.token
      : undefined;
  const recipient = built
    ? built.message.recipient
    : face.mode === "draft"
      ? face.recipient
      : undefined;
  const swap = built ? hasSwap(built) : false;
  const quote = built
    ? `${swap ? "≈ " : ""}${amountText(outputOf(built), built.destination.token)}`
    : face.mode === "draft"
      ? face.estimate
      : undefined;

  return (
    <Panel aria-label="Withdrawal summary" className="flex flex-col gap-5 p-6 sm:p-7">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-muted-foreground">You send</span>
          {face.mode === "built" && face.approved ? (
            <span role="status">
              <StatusMark tone="success" label="Approved" className="text-[13px]" />
            </span>
          ) : null}
        </div>
        <Figure
          className={cn(
            "text-[clamp(2.5rem,5vw,3.25rem)] leading-none tracking-[-0.01em]",
            sent === 0n && "text-muted-foreground",
          )}
        >
          {sent === undefined ? "Unknown amount" : usd(sent)}
        </Figure>
      </div>

      <dl className="flex flex-col divide-y divide-border border-t border-border text-[13px]">
        <Row term="You receive">
          <span className="inline-flex flex-wrap items-center justify-end gap-x-1.5 gap-y-1">
            {token ? <TokenIcon token={token} className="size-4" /> : null}
            <span>{quote ?? token?.symbol ?? "—"}</span>
            <span className="font-normal text-muted-foreground">on</span>
            {chain ? (
              <span className="inline-flex items-center gap-1.5">
                <ChainIcon chain={chain} className="size-4 rounded-sm" />
                {chain.name}
              </span>
            ) : (
              "—"
            )}
          </span>
        </Row>
        <Row term="Recipient">
          {recipient ? <Micr value={recipient} className="text-[13px]" /> : "—"}
        </Row>
        {built && swap ? (
          <>
            <Row term="Receive at least">
              {amountText(minimumOf(built), built.destination.token)}
            </Row>
            <Row term="Route">Powered by Uniswap Labs</Row>
          </>
        ) : null}
        {built && !(face.mode === "built" && face.approved) ? (
          <Row term="Approve before">{formatDateTime(deadlineOf(built))}</Row>
        ) : null}
      </dl>

      {built ? <Signs withdrawal={built} /> : null}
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

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-muted-foreground">{term}</dt>
      <dd className="min-w-0 text-right font-medium text-ink tabular-nums">{children}</dd>
    </div>
  );
}

function Signs({ withdrawal }: { withdrawal: WithdrawalView }) {
  const token = withdrawal.destination.token;
  const count = withdrawal.transfers.length;
  return (
    <Collapsible.Root className="-mt-3 border-y border-border text-[13px]">
      <Collapsible.Trigger className="group flex w-full items-center justify-between gap-3 py-2.5 text-left font-medium text-ink transition-colors duration-150 ease-out outline-none hover:text-link focus-visible:ring-3 focus-visible:ring-ring/50">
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
        <ol className="flex flex-col gap-2 pb-3">
          {withdrawal.transfers.map((transfer) => {
            const minPrice = withdrawal.message.transfers[transfer.index]?.minPrice ?? 0n;
            return (
              <li key={transfer.index} className="flex flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-ink">
                  <span className="font-medium tabular-nums">
                    {amountText(transfer.maxAmount, transfer.token)}
                  </span>
                  <span aria-hidden className="text-muted-foreground">
                    ·
                  </span>
                  <ChainName chainId={transfer.chainId} className="gap-1.5" />
                  <span aria-hidden className="text-muted-foreground">
                    ·
                  </span>
                  <span className="text-muted-foreground">{kindLabel[transfer.kind]}</span>
                </span>
                {transfer.kind === "SWAP" ? (
                  <span className="text-muted-foreground tabular-nums">
                    Minimum price {amountText(minPrice, token)} per{" "}
                    {transfer.token.symbol ?? "input token"}
                  </span>
                ) : null}
              </li>
            );
          })}
          <li className="flex flex-col gap-0.5 pt-1">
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
