import { fromPartial } from "@total-typescript/shoehorn";
import { describe, expect, it } from "vite-plus/test";
import { minimumOf, outputOf, quoteLine } from "@/components/withdraw/view";
import type { Transfer } from "@/components/withdraw/view";
import type { WithdrawalView } from "@/lib/relayer";

const base = 8453;
const arbitrum = 42_161;
const eth = { address: "0x0000000000000000000000000000000000000000", symbol: "ETH", decimals: 18 };
const usdcBase = {
  address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  symbol: "USDC",
  decimals: 6,
};
const usdcArbitrum = {
  address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
  symbol: "USDC",
  decimals: 6,
};

function transfer(fields: Partial<Transfer>): Transfer {
  return fromPartial({ amount: null, quotedOutput: null, minimumOutput: null, ...fields });
}

const bridge = transfer({
  chainId: arbitrum,
  kind: "BRIDGE",
  token: usdcArbitrum,
  maxAmount: "1000000",
  quotedOutput: "995000",
  minimumOutput: "985050",
});

function withdrawal(token: WithdrawalView["destination"]["token"], transfers: Array<Transfer>) {
  return fromPartial<WithdrawalView>({ destination: { chainId: base, token }, transfers });
}

describe("the Withdraw summary of a cross-chain Withdrawal", () => {
  const swap = withdrawal(eth, [
    bridge,
    transfer({
      chainId: base,
      kind: "SWAP",
      token: usdcBase,
      maxAmount: "1995000",
      quotedOutput: "1261000000000000",
      minimumOutput: "1254695000000000",
    }),
  ]);

  it("quotes only the final swap's output, after fees", () => {
    expect(outputOf(swap)).toBe(1_261_000_000_000_000n);
    expect(quoteLine(swap)).toBe("≈ 0.001261 ETH after fees");
  });

  it("takes the minimum the recipient receives from the final swap alone", () => {
    expect(minimumOf(swap)).toBe(1_254_695_000_000_000n);
  });

  it("quotes the final Transfer of bridged stablecoin as an estimate after fees", () => {
    const direct = withdrawal(usdcBase, [
      bridge,
      transfer({ chainId: base, kind: "TRANSFER", token: usdcBase, maxAmount: "1995000" }),
    ]);

    expect(quoteLine(direct)).toBe("≈ 1.995 USDC after fees");
  });

  it("quotes a Transfer on one chain exactly", () => {
    const direct = withdrawal(usdcBase, [
      transfer({ chainId: base, kind: "TRANSFER", token: usdcBase, maxAmount: "2500000" }),
    ]);

    expect(quoteLine(direct)).toBe("2.50 USDC");
  });
});
