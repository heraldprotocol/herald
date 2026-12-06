import type { PaymentRange } from "@/lib/relayer";

const dayMs = 86_400_000;

export const maxRangeDays = 30;

export type DaySpan = { first: string; last: string };

export function dayOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function startOfDay(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

export function utcToday(now = new Date()): string {
  return dayOf(now.getTime());
}

export function lastDays(days: number, now = new Date()): DaySpan {
  const last = startOfDay(utcToday(now));
  return { first: dayOf(last - (days - 1) * dayMs), last: dayOf(last) };
}

export function sameSpan(a: DaySpan, b: DaySpan): boolean {
  return a.first === b.first && a.last === b.last;
}

export function spanLength(span: DaySpan): number {
  return Math.round((startOfDay(span.last) - startOfDay(span.first)) / dayMs) + 1;
}

function isDay(text: string | undefined): text is string {
  return (
    text !== undefined &&
    /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    !Number.isNaN(startOfDay(text)) &&
    dayOf(startOfDay(text)) === text
  );
}

export function spanOf(first: string | undefined, last: string | undefined): DaySpan {
  if (!isDay(first) || !isDay(last) || last > utcToday()) {
    return lastDays(maxRangeDays);
  }
  const length = spanLength({ first, last });
  return length >= 1 && length <= maxRangeDays ? { first, last } : lastDays(maxRangeDays);
}

export function rangeOf(span: DaySpan): PaymentRange {
  return { from: span.first, to: dayOf(startOfDay(span.last) + dayMs) };
}
