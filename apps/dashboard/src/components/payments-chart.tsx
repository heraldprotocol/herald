import { cn } from "cn";
import { useId, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { formatShortDate, formatUsd } from "@/lib/format";

export type DayTotal = { day: Date; total: number; count: number };

export function PaymentsChart({ days, className }: { days: Array<DayTotal>; className?: string }) {
  const describedBy = useId();
  const [hover, setHover] = useState<number>();
  const peak = days.reduce<DayTotal | undefined>(
    (best, day) => (best === undefined || day.total > best.total ? day : best),
    undefined,
  );
  const max = Math.max(peak?.total ?? 0, 0.01);
  const active = hover === undefined ? undefined : days[hover];
  const first = days[0];
  const middle = days[Math.floor(days.length / 2)];
  const last = days.at(-1);
  const range =
    first && last ? `${formatShortDate(first.day)} to ${formatShortDate(last.day)}` : "";
  const dense = days.length > 45;

  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    setHover(Math.max(0, Math.min(days.length - 1, Math.floor(ratio * days.length))));
  }

  function key(event: KeyboardEvent<HTMLDivElement>) {
    const next = step(event.key, hover ?? days.length - 1, days.length - 1);
    if (next === undefined) {
      if (event.key === "Escape") {
        setHover(undefined);
      }
      return;
    }
    event.preventDefault();
    setHover(Math.max(0, Math.min(days.length - 1, next)));
  }

  return (
    <figure className={cn("flex flex-col gap-2", className)}>
      {peak && peak.total > 0 ? (
        <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
          <span>
            <span className="font-semibold text-ink tabular-nums">{formatUsd(peak.total)}</span> max
          </span>
          <span>Per day</span>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">No Payments in this period.</p>
      )}
      <div className="relative">
        <div
          role="group"
          aria-roledescription="bar chart"
          aria-label={`Payments received per day, ${range}`}
          aria-describedby={describedBy}
          tabIndex={0}
          onPointerMove={point}
          onPointerLeave={() => setHover(undefined)}
          onFocus={() => setHover((current) => current ?? days.length - 1)}
          onBlur={() => setHover(undefined)}
          onKeyDown={key}
          className={cn(
            "relative flex h-20 items-end rounded-sm border-t border-dashed border-border outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card",
            dense ? "gap-px" : "gap-[2px]",
          )}
        >
          {days.map((day, index) => (
            <span
              key={day.day.getTime()}
              aria-hidden
              className="flex h-full min-w-0 flex-1 items-end"
            >
              <span
                className={cn(
                  "block w-full rounded-t-[2px] transition-opacity duration-150 ease-out",
                  day.total > 0 ? "bg-ink" : "bg-border",
                  hover !== undefined && hover !== index && "opacity-35",
                )}
                style={{
                  height: day.total > 0 ? `max(3px, ${(day.total / max) * 100}%)` : "1px",
                }}
              />
            </span>
          ))}
        </div>
        {active && hover !== undefined ? (
          <div
            className={cn(
              "pointer-events-none absolute top-0 -translate-y-[calc(100%+6px)] rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap shadow-[0_6px_20px_-8px_rgb(10_42_102/0.35)]",
              tooltipShift(hover, days.length),
            )}
            style={{ left: `${((hover + 0.5) / days.length) * 100}%` }}
          >
            <span className="font-semibold text-ink tabular-nums">{formatUsd(active.total)}</span>
            <span className="text-muted-foreground">
              {" "}
              · {active.count} {active.count === 1 ? "Payment" : "Payments"} ·{" "}
              {formatShortDate(active.day)}
            </span>
          </div>
        ) : null}
        <p className="sr-only" aria-live="polite">
          {active
            ? `${formatShortDate(active.day)}: ${formatUsd(active.total)} from ${active.count} ${active.count === 1 ? "Payment" : "Payments"}`
            : ""}
        </p>
      </div>
      <figcaption className="flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>{first ? formatShortDate(first.day) : ""}</span>
        <span>{middle ? formatShortDate(middle.day) : ""}</span>
        <span>{last ? formatShortDate(last.day) : ""}</span>
        <span id={describedBy} className="sr-only">
          {peak && peak.total > 0
            ? `Highest day ${formatShortDate(peak.day)} with ${formatUsd(peak.total)}. `
            : "No Payments in this period. "}
          Use the left and right arrow keys to read each day.
        </span>
      </figcaption>
    </figure>
  );
}

function step(key: string, current: number, last: number): number | undefined {
  switch (key) {
    case "ArrowLeft":
      return current - 1;
    case "ArrowRight":
      return current + 1;
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return undefined;
  }
}

function tooltipShift(index: number, length: number): string {
  const ratio = (index + 0.5) / length;
  if (ratio < 0.2) {
    return "-translate-x-[12%]";
  }
  if (ratio > 0.8) {
    return "-translate-x-[88%]";
  }
  return "-translate-x-1/2";
}

export function dayTotals(
  payments: Array<{ settledAt: string; amount: string; token: { decimals?: number | undefined } }>,
  days: number,
  now = new Date(),
): Array<DayTotal> {
  const end = new Date(now);
  end.setHours(0, 0, 0, 0);
  const buckets: Array<DayTotal> = Array.from({ length: days }, (_, index) => {
    const day = new Date(end);
    day.setDate(end.getDate() - (days - 1 - index));
    return { day, total: 0, count: 0 };
  });
  const startMs = buckets[0]?.day.getTime() ?? 0;
  for (const payment of payments) {
    const settled = new Date(payment.settledAt);
    const index = Math.floor((settled.getTime() - startMs) / 86_400_000);
    const bucket = buckets[index];
    if (bucket) {
      bucket.total += Number(payment.amount) / 10 ** (payment.token.decimals ?? 6);
      bucket.count += 1;
    }
  }
  return buckets;
}
