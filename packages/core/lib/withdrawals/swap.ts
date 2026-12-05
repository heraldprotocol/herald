import { encodeAbiParameters, parseAbiParameters } from "viem";
import type { Address, Hex } from "viem";

export function swapMinPrice({
  amountIn,
  minimumOutput,
  decimalsIn,
}: {
  amountIn: bigint;
  minimumOutput: bigint;
  decimalsIn: number;
}): bigint {
  return (minimumOutput * 10n ** BigInt(decimalsIn)) / amountIn;
}

const bridgeToleranceBips = 100n;

export function bridgeMinPrice({
  amountIn,
  minimumOutput,
  decimalsIn,
}: {
  amountIn: bigint;
  minimumOutput: bigint;
  decimalsIn: number;
}): bigint {
  const tolerated = (minimumOutput * (10_000n - bridgeToleranceBips)) / 10_000n;
  return swapMinPrice({ amountIn, minimumOutput: tolerated, decimalsIn });
}

export function swapMinimumOutput({
  amountIn,
  minPrice,
  decimalsIn,
}: {
  amountIn: bigint;
  minPrice: bigint;
  decimalsIn: number;
}): bigint {
  const unit = 10n ** BigInt(decimalsIn);
  return (amountIn * minPrice + unit - 1n) / unit;
}

export function swapRoute({ to, data }: { to: Address; data: Hex }): Hex {
  return encodeAbiParameters(parseAbiParameters("address, bytes"), [to, data]);
}
