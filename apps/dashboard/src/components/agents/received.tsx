import { cn } from "cn";
import { useState } from "react";
import { Figure } from "@/components/brand/marks";
import { Panel } from "@/components/layout";
import { PaymentsChart, dayTotals } from "@/components/payments-chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Segmented } from "@/components/ui/segmented";
import { formatUsd } from "@/lib/format";

type Settled = { settledAt: string; amount: string; token: { decimals?: number | undefined } };

const periods = [7, 30, 90] as const;

type Period = (typeof periods)[number];

export const receivedDays = 30;

export function receivedOf(payments: Array<Settled>, days: number = receivedDays) {
  const totals = dayTotals(payments, days);
  return {
    days: totals,
    total: totals.reduce((sum, day) => sum + day.total, 0),
    count: totals.reduce((sum, day) => sum + day.count, 0),
  };
}

export function receivedLine(received: { total: number; count: number }): string {
  return `${formatUsd(received.total)} from ${received.count} ${received.count === 1 ? "Payment" : "Payments"}`;
}

export function PaymentsReceived({
  payments,
  loading,
  error,
  className,
}: {
  payments: Array<Settled>;
  loading: boolean;
  error?: string | undefined;
  className?: string;
}) {
  const [period, setPeriod] = useState<Period>(receivedDays);
  const { days, total, count } = receivedOf(payments, period);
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
        <div className="flex flex-col gap-1">
          <Figure className="text-[2.5rem] leading-none">{formatUsd(total)}</Figure>
          <p className="text-[13px] text-muted-foreground">
            {count} {count === 1 ? "Payment" : "Payments"} in the last {period} days, settled by
            Herald’s Facilitator
          </p>
        </div>
      ) : null}
      {error === undefined ? <PaymentsChart days={days} className="mt-auto pt-8" /> : null}
    </Panel>
  );
}
