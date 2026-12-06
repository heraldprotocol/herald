import {
  decodeAbiParameters,
  getAddress,
  isHex,
  pad,
  parseAbiParameters,
  recoverAddress,
  toHex,
} from "viem";
import type { Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vite-plus/test";
import {
  bridgeMinPrice,
  buildWithdrawal,
  hashWithdrawal,
  pickSources,
  runCalldata,
  swapMinimumOutput,
  swapMinPrice,
  swapRoute,
  TransferKind,
  transferRanAmount,
  withdrawalJson,
  withdrawalToJson,
  withdrawalTypedData,
} from "../withdrawals.ts";
import type { Withdrawal } from "../withdrawals.ts";
import swapFixture from "./fixtures/trading-api/swap-classic-base-usdc-eth.json" with { type: "json" };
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

describe("runCalldata", () => {
  it("calls the Operator contract's run with the signed Withdrawal unchanged", () => {
    const withdrawal = withdrawalFrom(fixtures.cases[0].withdrawal);
    const signature: Hex = `0x${"ab".repeat(65)}`;

    const data = runCalldata({ withdrawal, index: 0n, route: "0x", signature });

    expect(data.slice(0, 10)).toBe("0x042b7e92");
    const [encoded, index, route, signed] = decodeAbiParameters(
      parseAbiParameters(
        "(address,uint256,uint256,uint256,address,address,(uint256,uint8,address,uint256,uint256)[]),uint256,bytes,bytes",
      ),
      `0x${data.slice(10)}`,
    );
    expect(encoded).toEqual([
      "0x3FA8C6899a322feb654C150BbC98B6c94Eb24d88",
      1n,
      1_796_400_000n,
      84_532n,
      usdcBaseSepolia,
      "0x13bFd00c2D9b7e38c38e66C96DcF78887Fa02a96",
      [[84_532n, 1, usdcBaseSepolia, 1_000_000n, 0n]],
    ]);
    expect(index).toBe(0n);
    expect(route).toBe("0x");
    expect(signed).toBe(signature);
  });
});

describe("transferRanAmount", () => {
  const withdrawal = withdrawalFrom(fixtures.cases[0].withdrawal);
  const transferRanTopic: Hex =
    "0x106df75d7f61aef19b0bc86d8d0f67c2ec2895658d776534dbe8ef966bddd91e";

  function transferRanLog(overrides: { address?: Address; digest?: Hex; index?: bigint } = {}) {
    const topics: [Hex, ...Array<Hex>] = [
      transferRanTopic,
      overrides.digest ?? hex(fixtures.cases[0].digest),
      pad(toHex(overrides.index ?? 0n)),
      pad(withdrawal.account),
    ];
    return { address: overrides.address ?? operator, topics, data: pad(toHex(999_500n)) };
  }

  it("reads the amount the Operator contract moved for this Transfer", () => {
    expect(transferRanAmount([transferRanLog()], { withdrawal, index: 0n, operator })).toBe(
      999_500n,
    );
  });

  it("ignores events for another Transfer, another Withdrawal or another contract", () => {
    const logs = [
      transferRanLog({ index: 1n }),
      transferRanLog({ digest: hex(fixtures.cases[1].digest) }),
      transferRanLog({ address: "0x000000000000000000000000000000000000dEaD" }),
    ];

    expect(transferRanAmount(logs, { withdrawal, index: 0n, operator })).toBeUndefined();
  });
});

describe("withdrawalJson", () => {
  it("round-trips a Withdrawal through JSON", () => {
    const withdrawal = withdrawalFrom(fixtures.cases[1].withdrawal);

    const sent = JSON.stringify(withdrawalToJson(withdrawal));
    const json: unknown = JSON.parse(sent);

    expect(withdrawalJson.parse(json)).toEqual(withdrawal);
  });

  it("writes every amount as a decimal string", () => {
    const withdrawal = withdrawalFrom(fixtures.cases[0].withdrawal);

    expect(withdrawalToJson(withdrawal)).toEqual(fixtures.cases[0].withdrawal);
  });

  it("refuses an unknown Transfer kind", () => {
    const fixture = fixtures.cases[0].withdrawal;
    const json = {
      ...fixture,
      transfers: fixture.transfers.map((transfer) => ({ ...transfer, kind: 7 })),
    };

    expect(withdrawalJson.safeParse(json).success).toBe(false);
  });
});

describe("swapMinPrice", () => {
  it("is the quoted minimum output per one whole input token", () => {
    expect(
      swapMinPrice({ amountIn: 5_000_000n, minimumOutput: 3_141_725_684_465_230n, decimalsIn: 6 }),
    ).toBe(628_345_136_893_046n);
  });

  it("scales by the input token's own decimals", () => {
    expect(
      swapMinPrice({
        amountIn: 2_000_000_000_000_000_000n,
        minimumOutput: 1_000_001n,
        decimalsIn: 18,
      }),
    ).toBe(500_000n);
  });

  it("rounds down so the signed price never asks for more than the quote", () => {
    expect(swapMinPrice({ amountIn: 3_000_000n, minimumOutput: 1000n, decimalsIn: 6 })).toBe(333n);
  });
});

describe("swapMinimumOutput", () => {
  it("is what the Operator contract requires for the amount it pulls, rounded up", () => {
    expect(
      swapMinimumOutput({ amountIn: 1_000_001n, minPrice: 628_345_136_893_046n, decimalsIn: 6 }),
    ).toBe(628_345_765_238_183n);
  });

  it("never exceeds the quoted minimum it was signed from", () => {
    const minPrice = swapMinPrice({ amountIn: 3_000_000n, minimumOutput: 1000n, decimalsIn: 6 });

    expect(swapMinimumOutput({ amountIn: 3_000_000n, minPrice, decimalsIn: 6 })).toBe(999n);
  });
});

describe("swapRoute", () => {
  it("encodes the Trading API's target and calldata unchanged for run", () => {
    const { to, data } = swapFixture.response.body.swap;

    const route = swapRoute({ to: getAddress(to), data: hex(data) });

    expect(route.slice(0, 130)).toBe(
      "0x000000000000000000000000d6145b2d3f379919e8cdeda7b97e37c4b2ca9c40" +
        "0000000000000000000000000000000000000000000000000000000000000040",
    );
    expect(decodeAbiParameters(parseAbiParameters("address, bytes"), route)).toEqual([
      getAddress(to),
      data,
    ]);
  });
});

describe("bridgeMinPrice", () => {
  it("signs the quoted minimum output less 1% per whole input token", () => {
    expect(bridgeMinPrice({ amountIn: 1_000_000n, minimumOutput: 994_985n, decimalsIn: 6 })).toBe(
      985_035n,
    );
  });

  it("lets a fresh quote 1% worse than the build quote still pass the Operator contract", () => {
    const minPrice = bridgeMinPrice({
      amountIn: 1_000_000n,
      minimumOutput: 994_985n,
      decimalsIn: 6,
    });

    expect(swapMinimumOutput({ amountIn: 1_000_000n, minPrice, decimalsIn: 6 })).toBe(985_035n);
  });
});

describe("pickSources", () => {
  const dollar = 10n ** 18n;
  const base = 8453;
  const arbitrum = 42_161;
  const arc = 5042;

  function usd(text: string): bigint {
    const [whole = "0", part = ""] = text.split(".");
    return BigInt(whole) * dollar + BigInt(part.padEnd(18, "0"));
  }

  function pick(holdings: Record<number, string>, destinationChainId: number, amount: string) {
    return pickSources({
      holdings: Object.entries(holdings).map(([chainId, value]) => ({
        chainId: Number(chainId),
        value: usd(value),
      })),
      destinationChainId,
      requested: usd(amount),
      minimum: dollar,
    });
  }

  it("takes all of the destination chain first, then the rest from the next chain", () => {
    expect(pick({ [base]: "1", [arbitrum]: "2" }, base, "2.50")).toEqual([
      { chainId: base, take: usd("1") },
      { chainId: arbitrum, take: usd("1.50") },
    ]);
  });

  it("takes the whole amount from one other chain when the destination's part would be under $1", () => {
    expect(pick({ [base]: "1", [arbitrum]: "2" }, base, "1.50")).toEqual([
      { chainId: arbitrum, take: usd("1.50") },
    ]);
  });

  it("takes from the destination chain alone when it holds enough", () => {
    expect(pick({ [base]: "2", [arbitrum]: "1" }, base, "2")).toEqual([
      { chainId: base, take: usd("2") },
    ]);
  });

  it("lends from an earlier part so that the last part moves at least $1", () => {
    expect(pick({ [base]: "2", [arbitrum]: "1" }, base, "2.50")).toEqual([
      { chainId: base, take: usd("1.50") },
      { chainId: arbitrum, take: usd("1") },
    ]);
  });

  it("draws from the largest other Balances first", () => {
    expect(pick({ [arc]: "1", [arbitrum]: "5", [base]: "3" }, arc, "7")).toEqual([
      { chainId: arc, take: usd("1") },
      { chainId: arbitrum, take: usd("5") },
      { chainId: base, take: usd("1") },
    ]);
  });

  it("never takes from a chain holding less than $1", () => {
    expect(pick({ [base]: "0.50", [arbitrum]: "3" }, base, "2")).toEqual([
      { chainId: arbitrum, take: usd("2") },
    ]);
  });

  it("takes less than asked when no split gives every part $1", () => {
    expect(pick({ [base]: "1", [arbitrum]: "1" }, base, "1.50")).toEqual([
      { chainId: base, take: usd("1") },
    ]);
  });
});
