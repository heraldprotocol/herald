import { formatUnits } from "viem";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compactUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

const dateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

const relative = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });

export function units(amount: bigint | string, decimals: number): number {
  return Number(formatUnits(BigInt(amount), decimals));
}

export function formatUsd(value: number): string {
  return usd.format(value);
}

export function formatUsdPrecise(value: number): string {
  return compactUsd.format(value);
}

export function formatToken(amount: bigint | string, decimals: number, symbol?: string): string {
  const value = formatUnits(BigInt(amount), decimals);
  const [whole = "0", fraction = ""] = value.split(".");
  const trimmed = fraction.slice(0, Math.max(2, Math.min(6, fraction.replace(/0+$/, "").length)));
  const grouped = Number(whole).toLocaleString("en-US");
  const shown = trimmed === "" ? `${grouped}.00` : `${grouped}.${trimmed.padEnd(2, "0")}`;
  return symbol ? `${shown} ${symbol}` : shown;
}

export function shorten(hex: string, head = 6, tail = 4): string {
  return hex.length <= head + tail + 1 ? hex : `${hex.slice(0, head)}…${hex.slice(-tail)}`;
}

export function formatDateTime(value: string | Date): string {
  return dateTime.format(new Date(value));
}

export function formatShortDate(value: string | Date): string {
  return shortDate.format(new Date(value));
}

export function formatAgo(value: string | Date, now = Date.now()): string {
  const at = new Date(value);
  const seconds = Math.trunc((at.getTime() - now) / 1000);
  const size = Math.abs(seconds);
  if (size < 60) {
    return "just now";
  }
  if (size < 3600) {
    return relative.format(Math.trunc(seconds / 60), "minute");
  }
  if (size < 86_400) {
    return relative.format(Math.trunc(seconds / 3600), "hour");
  }
  const days = Math.round((startOfDay(at) - startOfDay(new Date(now))) / 86_400_000);
  return relative.format(Math.sign(seconds) * Math.max(1, Math.abs(days)), "day");
}

function startOfDay(value: Date): number {
  const day = new Date(value);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}
