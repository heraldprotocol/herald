import { formatUsd } from "@/lib/format";

export const scale = 18;

export const oneDollar = 10n ** 18n;

export function toScaled(amount: bigint, decimals: number): bigint {
  return decimals <= scale
    ? amount * 10n ** BigInt(scale - decimals)
    : amount / 10n ** BigInt(decimals - scale);
}

export function fromScaled(value: bigint, decimals: number): bigint {
  return decimals <= scale
    ? value / 10n ** BigInt(scale - decimals)
    : value * 10n ** BigInt(decimals - scale);
}

function cents(value: bigint): bigint {
  return value / 10n ** BigInt(scale - 2);
}

export function usd(value: bigint): string {
  return formatUsd(Number(cents(value)) / 100);
}

export function plainUsd(value: bigint): string {
  const total = cents(value);
  return `${total / 100n}.${(total % 100n).toString().padStart(2, "0")}`;
}

const decimalText = /^\d*\.?\d*$/;

export function parseUsd(text: string): bigint | undefined {
  const trimmed = text.trim().replace(/^\$/, "").replaceAll(",", "");
  if (trimmed === "" || trimmed === "." || !decimalText.test(trimmed)) {
    return undefined;
  }
  const fraction = trimmed.split(".")[1] ?? "";
  if (fraction.length > 6) {
    return undefined;
  }
  const [whole = "0", part = ""] = trimmed.split(".");
  return BigInt(whole === "" ? "0" : whole) * oneDollar + BigInt(part.padEnd(scale, "0"));
}
