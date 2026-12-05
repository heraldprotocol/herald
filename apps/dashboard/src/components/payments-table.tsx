import { ChainIcon, ExplorerLink, Micr, TokenIcon } from "@/components/brand/marks";
import { Panel } from "@/components/layout";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatAgo, formatDateTime, formatToken } from "@/lib/format";
import { chainById, tokenMark } from "@/lib/marks";
import type { AgentPayment } from "@/lib/queries";

export function PaymentsTable({
  payments,
  loading,
  compact = false,
  hideAgent = false,
  empty = "No Payments yet. They show here as soon as Herald’s Facilitator settles one.",
}: {
  payments: Array<AgentPayment>;
  loading: boolean;
  compact?: boolean;
  hideAgent?: boolean;
  empty?: string;
}) {
  const columns = 3 + (hideAgent ? 0 : 1) + (compact ? 0 : 1);
  return (
    <Panel className="overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th scope="col" className="py-3 pr-3 pl-5 font-medium">
              Time
            </th>
            {hideAgent ? null : (
              <th scope="col" className="hidden px-3 py-3 font-medium md:table-cell">
                Agent
              </th>
            )}
            {compact ? null : (
              <th scope="col" className="hidden px-3 py-3 font-medium lg:table-cell">
                Buyer
              </th>
            )}
            <th scope="col" className="py-3 pr-5 pl-3 text-right font-medium sm:pr-3">
              Amount
            </th>
            <th scope="col" className="hidden py-3 pr-5 pl-3 text-right font-medium sm:table-cell">
              Transaction
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {loading && payments.length === 0
            ? Array.from({ length: 4 }, (_, index) => (
                <tr key={index}>
                  <td colSpan={columns} className="px-5 py-3.5">
                    <Skeleton className="h-5 w-full" />
                  </td>
                </tr>
              ))
            : null}
          {!loading && payments.length === 0 ? (
            <tr>
              <td colSpan={columns} className="px-5 py-10 text-center text-muted-foreground">
                {empty}
              </td>
            </tr>
          ) : null}
          {payments.map((payment) => {
            const chainId = payment.chain?.chainId ?? 0;
            const token = tokenMark(chainId, payment.token);
            return (
              <tr
                key={`${chainId}-${payment.transactionHash}`}
                className="transition-colors duration-150 hover:bg-accent/40"
              >
                <td className="py-3.5 pr-3 pl-5 align-top whitespace-nowrap text-muted-foreground">
                  <Tooltip>
                    <TooltipTrigger render={<span>{formatAgo(payment.settledAt)}</span>} />
                    <TooltipContent>{formatDateTime(payment.settledAt)}</TooltipContent>
                  </Tooltip>
                  {hideAgent ? null : (
                    <span className="mt-0.5 block max-w-36 truncate font-mono text-xs text-ink md:hidden">
                      {payment.agent.name}
                    </span>
                  )}
                </td>
                {hideAgent ? null : (
                  <td className="hidden max-w-48 truncate px-3 py-3.5 align-top font-mono text-[13px] text-ink md:table-cell">
                    {payment.agent.name}
                  </td>
                )}
                {compact ? null : (
                  <td className="hidden px-3 py-3.5 align-top lg:table-cell">
                    <Micr value={payment.buyer} className="text-[13px] tracking-[0.06em]" />
                  </td>
                )}
                <td className="py-3.5 pr-5 pl-3 text-right align-top whitespace-nowrap sm:pr-3">
                  <span className="inline-flex items-center justify-end gap-1.5 font-semibold text-ink tabular-nums">
                    <TokenIcon token={token} className="size-4" />
                    {payment.token.decimals === undefined
                      ? payment.amount
                      : formatToken(payment.amount, payment.token.decimals, payment.token.symbol)}
                  </span>
                  <span className="mt-1 flex justify-end sm:hidden">
                    <Transaction
                      chainId={chainId}
                      explorer={payment.chain?.explorer}
                      hash={payment.transactionHash}
                      className="tracking-[0.04em]"
                    />
                  </span>
                </td>
                <td className="hidden py-3.5 pr-5 pl-3 text-right align-top whitespace-nowrap sm:table-cell">
                  <Transaction
                    chainId={chainId}
                    explorer={payment.chain?.explorer}
                    hash={payment.transactionHash}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

function Transaction({
  chainId,
  explorer,
  hash,
  className,
}: {
  chainId: number;
  explorer: string | null | undefined;
  hash: string | null | undefined;
  className?: string;
}) {
  const chain = chainById(chainId);
  const settled = `Settled on ${chain?.name ?? `chain ${chainId}`}`;
  return (
    <span className="inline-flex items-center justify-end gap-2">
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              role="img"
              aria-label={settled}
              tabIndex={0}
              className="inline-flex cursor-default rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <ChainIcon chain={chain} className="size-4 rounded-[4px]" />
            </span>
          }
        />
        <TooltipContent>{settled}</TooltipContent>
      </Tooltip>
      <ExplorerLink explorer={explorer} hash={hash} className={className} />
    </span>
  );
}
