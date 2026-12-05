import { fromPartial } from "@total-typescript/shoehorn";
import { describe, expect, it } from "vite-plus/test";
import { transferStatus, withdrawalStatus } from "@/components/brand/status";
import type { WithdrawalView } from "@/lib/relayer";

describe("Transfer statuses", () => {
  it("labels a bridge waiting for its fill Bridging, and a returned one Refunded", () => {
    expect(transferStatus("bridging").label).toBe("Bridging");
    expect(transferStatus("refunded").label).toBe("Refunded");
  });
});

describe("Withdrawal statuses", () => {
  it("counts only the Transfers delivered in time for a completed Withdrawal", () => {
    const withdrawal = fromPartial<WithdrawalView>({
      status: "completed",
      transfersDelivered: 1,
      transfers: [{ status: "delivered" }, { status: "delivered" }],
    });

    expect(withdrawalStatus(withdrawal).label).toBe("Completed (1/2)");
  });

  it("is plain Completed when every Transfer was delivered in time", () => {
    const withdrawal = fromPartial<WithdrawalView>({
      status: "completed",
      transfersDelivered: 2,
      transfers: [{ status: "delivered" }, { status: "delivered" }],
    });

    expect(withdrawalStatus(withdrawal).label).toBe("Completed");
  });
});
