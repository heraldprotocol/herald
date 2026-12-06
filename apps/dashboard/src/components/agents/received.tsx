import { cn } from "cn";
import { useState } from "react";
import { Figure } from "@/components/brand/marks";
import { Panel } from "@/components/layout";
import { PaymentsChart, dayTotals } from "@/components/payments-chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Segmented } from "@/components/ui/segmented";
import { flags } from "@/lib/flags";
import { formatAgo, formatUsd, units } from "@/lib/format";
import { lastDays, maxRangeDays, rangeOf } from "@/lib/payment-range";
import { usePaymentTotals } from "@/lib/queries";
import type { PaymentTotals } from "@/lib/relayer";

type Settled = { settledAt: string; amount: string; token: { decimals?: number | undefined } };

const periods = [7, maxRangeDays] as const;

type Period = (typeof periods)[number];

export const receivedDays = maxRangeDays;

export function receivedOf(payments: Array<Settled>, days: number = receivedDays) {
  const totals = dayTotals(payments, days);
  return {
    days: totals,
    total: totals.reduce((sum, day) => sum + day.total, 0),
    count: totals.reduce((sum, day) => sum + day.count, 0),
  };
}

export function receivedFromTotals(totals: PaymentTotals) {
  const days = totals.map((entry) => {
    const [year = 1970, month = 1, date = 1] = entry.day.split("-").map(Number);
    return {
      day: new Date(year, month - 1, date),
      total: entry.totals.reduce(
        (sum, total) =>
          total.token.decimals === undefined
            ? sum
            : sum + units(total.amount, total.token.decimals),
        0,
      ),
      count: entry.totals.reduce((sum, total) => sum + total.count, 0),
    };
  });
  return {
    days,
    total: days.reduce((sum, day) => sum + day.total, 0),
    count: days.reduce((sum, day) => sum + day.count, 0),
  };
}

function paymentCount(count: number): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? "Payment" : "Payments"}`;
}

export function LastPaymentLine({
  settledAt,
  className,
}: {
  settledAt: string | undefined;
  className?: string;
}) {
  return (
    <span className={cn("text-xs text-muted-foreground tabular-nums", className)}>
      {settledAt === undefined ? (
        "No Payments yet"
      ) : (
        <>
          Last Payment <span className="font-medium text-ink">{formatAgo(settledAt)}</span>
        </>
      )}
    </span>
  );
}

export function PaymentsReceived({
  agentId,
  payments,
  loading: logLoading,
  error: logError,
  className,
}: {
  agentId: string | undefined;
  payments: Array<Settled>;
  loading: boolean;
  error?: string | undefined;
  className?: string;
}) {
  const [period, setPeriod] = useState<Period>(receivedDays);
  const totals = usePaymentTotals(agentId, rangeOf(lastDays(period)), flags.paymentsHistory);
  const { days, total, count } = flags.paymentsHistory
    ? receivedFromTotals(totals.days)
    : receivedOf(payments, period);
  const loading = flags.paymentsHistory ? totals.loading : logLoading;
  const error = flags.paymentsHistory ? totals.error : logError;
  return (
    <Panel className={cn("flex flex-col gap-5 p-6", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="font-heading text-[1.25rem] leading-tight font-medium tracking-[-0.01em] whitespace-nowrap text-ink">
          Payments received
        </h2>
        <Segmented
          label="Period"
          size="sm"
          value={period}
          onValueChange={setPeriod}
          options={periods.map((option) => ({ value: option, label: `${option}d` }))}
        />
      </div>
      {error === undefined ? null : (
        <p className="text-sm leading-relaxed text-destructive">
          Couldn’t load Payments. {error} It retries on its own.
        </p>
      )}
      {error === undefined && loading ? <Skeleton className="h-12 w-40" /> : null}
      {error === undefined && !loading ? (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <Figure className="text-[2.5rem] leading-none">{formatUsd(total)}</Figure>
          <p className="text-[13px] text-muted-foreground tabular-nums">{paymentCount(count)}</p>
        </div>
      ) : null}
      {error === undefined ? <PaymentsChart days={days} /> : null}
    </Panel>
  );
}
