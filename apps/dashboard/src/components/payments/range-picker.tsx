import { cn } from "cn";
import { CalendarIcon } from "lucide-react";
import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { lastDays, maxRangeDays, sameSpan, startOfDay, utcToday } from "@/lib/payment-range";
import type { DaySpan } from "@/lib/payment-range";

const dayLabel = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const yearLabel = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const presets = [7, maxRangeDays] as const;

function dateOf(day: string): Date {
  return new Date(startOfDay(day));
}

function dayOf(date: Date): string {
  return new Date(date.getTime()).toISOString().slice(0, 10);
}

export function spanLabel(span: DaySpan): string {
  const first = dateOf(span.first);
  const last = dateOf(span.last);
  if (span.first === span.last) {
    return yearLabel.format(last);
  }
  const sameYear = first.getUTCFullYear() === last.getUTCFullYear();
  return `${(sameYear ? dayLabel : yearLabel).format(first)} – ${yearLabel.format(last)}`;
}

function monthBefore(day: string): Date {
  const last = dateOf(day);
  return new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - 1, 1));
}

export function RangePicker({
  value,
  onChange,
  className,
}: {
  value: DaySpan;
  onChange: (span: DaySpan) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>();
  const [months, setMonths] = useState(2);
  const today = dateOf(utcToday());
  const selected = draft ?? { from: dateOf(value.first), to: dateOf(value.last) };

  function openChange(next: boolean) {
    if (next) {
      setMonths(window.matchMedia("(min-width: 640px)").matches ? 2 : 1);
    }
    setOpen(next);
    setDraft(undefined);
  }

  function choose(span: DaySpan) {
    onChange(span);
    openChange(false);
  }

  function select(range: DateRange | undefined) {
    if (range?.from !== undefined && range.to !== undefined) {
      choose({ first: dayOf(range.from), last: dayOf(range.to) });
      return;
    }
    setDraft(range);
  }

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            aria-label={`Date range, ${spanLabel(value)}`}
            className={cn("justify-start bg-card font-normal tabular-nums", className)}
          />
        }
      >
        <CalendarIcon data-icon="inline-start" />
        {spanLabel(value)}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto gap-0 p-0">
        <Calendar
          mode="range"
          timeZone="UTC"
          numberOfMonths={months}
          showOutsideDays={false}
          defaultMonth={months === 1 ? dateOf(value.last) : monthBefore(value.last)}
          selected={selected}
          onSelect={select}
          resetOnSelect
          max={maxRangeDays - 1}
          disabled={{ after: today }}
          endMonth={today}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border p-2.5">
          <p className="text-xs text-muted-foreground">
            {draft?.from === undefined
              ? `Up to ${maxRangeDays} days, in UTC.`
              : `Pick the last day, up to ${maxRangeDays} days in.`}
          </p>
          <div className="flex gap-1.5">
            {presets.map((days) => {
              const span = lastDays(days);
              return (
                <Button
                  key={days}
                  variant={sameSpan(span, value) ? "secondary" : "ghost"}
                  size="sm"
                  aria-pressed={sameSpan(span, value)}
                  onClick={() => choose(span)}
                >
                  Last {days} days
                </Button>
              );
            })}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
