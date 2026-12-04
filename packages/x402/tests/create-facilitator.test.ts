import { HTTPFacilitatorClient } from "@x402/core/server";
import { fromPartial } from "@total-typescript/shoehorn";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { createFacilitator } from "../index.ts";
import { facilitatorApi, networks } from "./fakes.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

function fakeFacilitatorApi() {
  const requests: Array<{ method: string; url: string; authorization: string | null }> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    requests.push({
      method: request.method,
      url: request.url,
      authorization: request.headers.get("authorization"),
    });
    if (request.url.endsWith("/supported")) {
      return Response.json({
        kinds: [{ x402Version: 2, scheme: "exact", network: networks.baseSepolia }],
        extensions: [],
        signers: {},
      });
    }
    if (request.url.endsWith("/verify")) {
      return Response.json({ isValid: true, payer: "0x0000000000000000000000000000000000000001" });
    }
    return Response.json({
      success: true,
      transaction: "0x01",
      network: networks.baseSepolia,
      payer: "0x0000000000000000000000000000000000000001",
    });
  });
  return { requests };
}

describe("createFacilitator", () => {
  test("returns a stock HTTPFacilitatorClient for the platform's Facilitator", () => {
    const facilitator = createFacilitator({ apiKey: "hrld_test" });

    expect(facilitator).toBeInstanceOf(HTTPFacilitatorClient);
    expect(facilitator.url).toBe(facilitatorApi);
  });

  test("sends the API key as a bearer token on /supported, /verify and /settle", async () => {
    const api = fakeFacilitatorApi();
    const facilitator = createFacilitator({ apiKey: "hrld_test" });

    const supported = await facilitator.getSupported();
    await facilitator.verify(fromPartial({ x402Version: 2 }), fromPartial({}));
    await facilitator.settle(fromPartial({ x402Version: 2 }), fromPartial({}));

    expect(supported.kinds).toEqual([
      { x402Version: 2, scheme: "exact", network: networks.baseSepolia },
    ]);
    expect(api.requests).toEqual([
      { method: "GET", url: `${facilitatorApi}/supported`, authorization: "Bearer hrld_test" },
      { method: "POST", url: `${facilitatorApi}/verify`, authorization: "Bearer hrld_test" },
      { method: "POST", url: `${facilitatorApi}/settle`, authorization: "Bearer hrld_test" },
    ]);
  });

  test("refuses a missing API key", () => {
    expect(() => createFacilitator(fromPartial({}))).toThrow(/API key/);
    expect(() => createFacilitator({ apiKey: "" })).toThrow(/API key/);
  });
});
