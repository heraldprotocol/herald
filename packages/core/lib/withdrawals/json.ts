import { getAddress, isAddress } from "viem";
import type { Address } from "viem";
import { z } from "zod";
import { TransferKind } from "./withdrawal.ts";
import type { Withdrawal } from "./withdrawal.ts";

const uint = z
  .string()
  .regex(/^\d{1,78}$/)
  .transform(BigInt);

const address = z
  .string()
  .refine((value) => isAddress(value, { strict: false }), "Expected an address")
  .transform((value): Address => getAddress(value));

const kinds: ReadonlyArray<TransferKind> = Object.values(TransferKind);

const kind = z
  .number()
  .int()
  .transform((value, context): TransferKind => {
    const known = kinds.find((candidate) => candidate === value);
    if (known === undefined) {
      context.addIssue({ code: "custom", message: `Unknown Transfer kind ${value}` });
      return z.NEVER;
    }
    return known;
  });

export const withdrawalJson: z.ZodType<Withdrawal, WithdrawalJson> = z.object({
  account: address,
  nonce: uint,
  deadline: uint,
  destinationChainId: uint,
  destinationToken: address,
  recipient: address,
  transfers: z.array(
    z.object({
      chainId: uint,
      kind,
      token: address,
      maxAmount: uint,
      minPrice: uint,
    }),
  ),
});

export type WithdrawalJson = {
  account: string;
  nonce: string;
  deadline: string;
  destinationChainId: string;
  destinationToken: string;
  recipient: string;
  transfers: Array<{
    chainId: string;
    kind: number;
    token: string;
    maxAmount: string;
    minPrice: string;
  }>;
};

export function withdrawalToJson(withdrawal: Withdrawal): WithdrawalJson {
  return {
    account: withdrawal.account,
    nonce: withdrawal.nonce.toString(),
    deadline: withdrawal.deadline.toString(),
    destinationChainId: withdrawal.destinationChainId.toString(),
    destinationToken: withdrawal.destinationToken,
    recipient: withdrawal.recipient,
    transfers: withdrawal.transfers.map((transfer) => ({
      chainId: transfer.chainId.toString(),
      kind: transfer.kind,
      token: transfer.token,
      maxAmount: transfer.maxAmount.toString(),
      minPrice: transfer.minPrice.toString(),
    })),
  };
}
