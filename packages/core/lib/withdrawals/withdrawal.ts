import { hashTypedData } from "viem";
import type { Address, Hex } from "viem";

export const TransferKind = { BRIDGE: 0, TRANSFER: 1, SWAP: 2 } as const;

export type TransferKind = (typeof TransferKind)[keyof typeof TransferKind];

export type TransferKindName = keyof typeof TransferKind;

const kindNames: ReadonlyArray<TransferKindName> = ["BRIDGE", "TRANSFER", "SWAP"];

export function transferKind(value: number): TransferKind | undefined {
  return Object.values(TransferKind).find((kind) => kind === value);
}

export function transferKindName(kind: TransferKind): TransferKindName {
  const name = kindNames.find((candidate) => TransferKind[candidate] === kind);
  if (name === undefined) {
    throw new Error(`Transfer kind ${kind} has no name.`);
  }
  return name;
}

export type Transfer = {
  chainId: bigint;
  kind: TransferKind;
  token: Address;
  maxAmount: bigint;
  minPrice: bigint;
};

export type Withdrawal = {
  account: Address;
  nonce: bigint;
  deadline: bigint;
  destinationChainId: bigint;
  destinationToken: Address;
  recipient: Address;
  transfers: ReadonlyArray<Transfer>;
};

export type WithdrawalRequest = Omit<Withdrawal, "deadline"> & { builtAt: Date };

const APPROVAL_LIFETIME_SECONDS = 30n * 60n;

const types = {
  Withdrawal: [
    { name: "account", type: "address" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "destinationChainId", type: "uint256" },
    { name: "destinationToken", type: "address" },
    { name: "recipient", type: "address" },
    { name: "transfers", type: "Transfer[]" },
  ],
  Transfer: [
    { name: "chainId", type: "uint256" },
    { name: "kind", type: "uint8" },
    { name: "token", type: "address" },
    { name: "maxAmount", type: "uint256" },
    { name: "minPrice", type: "uint256" },
  ],
} as const;

export function buildWithdrawal({ builtAt, ...withdrawal }: WithdrawalRequest): Withdrawal {
  const builtAtSeconds = BigInt(Math.floor(builtAt.getTime() / 1000));
  return { ...withdrawal, deadline: builtAtSeconds + APPROVAL_LIFETIME_SECONDS };
}

export function withdrawalTypedData(withdrawal: Withdrawal, operator: Address) {
  return {
    domain: { name: "Herald Operator", version: "1", verifyingContract: operator },
    types,
    primaryType: "Withdrawal",
    message: withdrawal,
  } as const;
}

export function hashWithdrawal(withdrawal: Withdrawal, operator: Address): Hex {
  return hashTypedData(withdrawalTypedData(withdrawal, operator));
}
