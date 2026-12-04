import { getAddress, isHex, recoverAddress } from "viem";
import type { Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vite-plus/test";
import {
  buildWithdrawal,
  hashWithdrawal,
  TransferKind,
  withdrawalTypedData,
} from "../withdrawals.ts";
import type { Withdrawal } from "../withdrawals.ts";
import fixtures from "./fixtures/withdrawals/digests.json" with { type: "json" };

type FixtureWithdrawal = (typeof fixtures.cases)[number]["withdrawal"];

function hex(value: string): Hex {
  if (!isHex(value)) {
    throw new Error(`Expected hex, got ${value}`);
  }
  return value;
}

function kind(value: number): TransferKind {
  const known = Object.values(TransferKind).find((kind) => kind === value);
  if (known === undefined) {
    throw new Error(`Unknown Transfer kind ${value}`);
  }
  return known;
}

function withdrawalFrom(fixture: FixtureWithdrawal): Withdrawal {
  return {
    account: getAddress(fixture.account),
    nonce: BigInt(fixture.nonce),
    deadline: BigInt(fixture.deadline),
    destinationChainId: BigInt(fixture.destinationChainId),
    destinationToken: getAddress(fixture.destinationToken),
    recipient: getAddress(fixture.recipient),
    transfers: fixture.transfers.map((transfer) => ({
      chainId: BigInt(transfer.chainId),
      kind: kind(transfer.kind),
      token: getAddress(transfer.token),
      maxAmount: BigInt(transfer.maxAmount),
      minPrice: BigInt(transfer.minPrice),
    })),
  };
}

const operator = getAddress(fixtures.operator);
const usdcBaseSepolia = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

describe("hashWithdrawal", () => {
  it.each(fixtures.cases)("matches the shared digest for $name", ({ withdrawal, digest }) => {
    expect(hashWithdrawal(withdrawalFrom(withdrawal), operator)).toBe(hex(digest));
  });
});

describe("withdrawalTypedData", () => {
  it("uses the Herald Operator domain without a chain ID", () => {
    const typedData = withdrawalTypedData(withdrawalFrom(fixtures.cases[0].withdrawal), operator);

    expect(typedData.domain).toEqual({
      name: "Herald Operator",
      version: "1",
      verifyingContract: operator,
    });
  });

  it("is what the Signer signs for the digest the Operator contract checks", async () => {
    const signer = privateKeyToAccount(
      "0x0123456789012345678901234567890123456789012345678901234567890123",
    );
    const withdrawal = withdrawalFrom(fixtures.cases[1].withdrawal);

    const signature = await signer.signTypedData(withdrawalTypedData(withdrawal, operator));

    expect(await recoverAddress({ hash: hex(fixtures.cases[1].digest), signature })).toBe(
      signer.address,
    );
  });
});

describe("buildWithdrawal", () => {
  it("expires 30 minutes after it is built", () => {
    const withdrawal = buildWithdrawal({
      account: "0x3FA8C6899a322feb654C150BbC98B6c94Eb24d88",
      nonce: 7n,
      builtAt: new Date("2026-12-05T10:00:00Z"),
      destinationChainId: 84_532n,
      destinationToken: usdcBaseSepolia,
      recipient: "0x13bFd00c2D9b7e38c38e66C96DcF78887Fa02a96",
      transfers: [
        {
          chainId: 84_532n,
          kind: TransferKind.TRANSFER,
          token: usdcBaseSepolia,
          maxAmount: 1_000_000n,
          minPrice: 0n,
        },
      ],
    });

    expect(withdrawal.deadline).toBe(1_796_466_600n);
  });
});
