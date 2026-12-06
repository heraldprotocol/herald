import type { PaymentRange } from "@/lib/relayer";

const dayMs = 86_400_000;

export const maxRangeDays = 30;

export type DaySpan = { first: string; last: string };

export function dateOf(day: string): Date {
  const [year = 1970, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

export function dayOf(at: Date): string {
  return [
    at.getFullYear().toString().padStart(4, "0"),
    (at.getMonth() + 1).toString().padStart(2, "0"),
    at.getDate().toString().padStart(2, "0"),
  ].join("-");
}

export function addDays(day: string, days: number): string {
  const at = dateOf(day);
  at.setDate(at.getDate() + days);
  return dayOf(at);
}

export function today(now = new Date()): string {
  return dayOf(now);
}

export function lastDays(days: number, now = new Date()): DaySpan {
  const last = today(now);
  return { first: addDays(last, -(days - 1)), last };
}

export function sameSpan(a: DaySpan, b: DaySpan): boolean {
  return a.first === b.first && a.last === b.last;
}

export function spanLength(span: DaySpan): number {
  return Math.round((dateOf(span.last).getTime() - dateOf(span.first).getTime()) / dayMs) + 1;
}

function pastDay(text: string | undefined): string | undefined {
  if (text === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(text) || dayOf(dateOf(text)) !== text) {
    return undefined;
  }
  return text <= today() ? text : undefined;
}

export function spanOf(from: string | undefined, to: string | undefined): DaySpan {
  const first = pastDay(from);
  const last = pastDay(to);
  if (first !== undefined && last === undefined) {
    const end = addDays(first, maxRangeDays - 1);
    return { first, last: end < today() ? end : today() };
  }
  if (first === undefined && last !== undefined) {
    return { first: addDays(last, -(maxRangeDays - 1)), last };
  }
  if (first === undefined || last === undefined) {
    return lastDays(maxRangeDays);
  }
  const length = spanLength({ first, last });
  return length >= 1 && length <= maxRangeDays ? { first, last } : lastDays(maxRangeDays);
}

export function rangeOf(span: DaySpan): PaymentRange {
  return {
    from: dateOf(span.first).toISOString(),
    to: dateOf(addDays(span.last, 1)).toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
