import { getAddress } from "viem";
import { describe, expect, it } from "vite-plus/test";
import { predictReceivingAddress } from "../receiving-addresses.ts";
import fixtures from "./fixtures/receiving-addresses/predictions.json" with { type: "json" };

const factory = getAddress(fixtures.factory);

describe("predictReceivingAddress", () => {
  it.each(fixtures.cases)(
    "matches the factory's predict for $signer and Agent number $agentNumber",
    ({ signer, agentNumber, receivingAddress }) => {
      expect(predictReceivingAddress({ factory, signer: getAddress(signer), agentNumber })).toBe(
        receivingAddress,
      );
    },
  );
});
