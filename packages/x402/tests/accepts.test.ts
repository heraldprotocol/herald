import { fromAny, fromPartial } from "@total-typescript/shoehorn";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { accepts } from "../index.ts";
import {
  allNetworks,
  fakeFacilitator,
  fakeLookupApi,
  kind,
  networks,
  newName,
  receivingAddress,
} from "./fakes.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("accepts", () => {
  test("lists one option per chain that is a platform chain for env, in the Agent's records, and supported by the facilitator", async () => {
    const name = newName();
    fakeLookupApi({
      [name]: {
        mainnet: allNetworks.mainnet,
        testnet: [networks.baseSepolia, networks.arcTestnet, networks.base],
      },
    });
    const facilitator = fakeFacilitator([
      kind("exact", networks.baseSepolia),
      kind("exact", networks.arbitrumSepolia),
      kind("exact", networks.base),
      kind("exact", "eip155:11155111"),
    ]);

    const options = await accepts({ name, price: "$0.01", env: "testnet", facilitator });

    expect(options).toEqual([
      { scheme: "exact", network: networks.baseSepolia, payTo: receivingAddress, price: "$0.01" },
    ]);
  });

  test("lists a chain any one of several facilitators supports, in the platform's chain order", async () => {
    const name = newName();
    fakeLookupApi({ [name]: allNetworks });
    const circle = fakeFacilitator([kind("exact", networks.arc)]);
    const payai = fakeFacilitator([kind("exact", networks.arbitrum), kind("exact", networks.base)]);

    const options = await accepts({
      name,
      price: "$0.01",
      env: "mainnet",
      facilitator: [circle, payai],
    });

    expect(options.map((option) => option.network)).toEqual([
      networks.base,
      networks.arbitrum,
      networks.arc,
    ]);
  });

  test("lists upto only where a facilitator supports upto, at the price as the maximum", async () => {
    const name = newName();
    fakeLookupApi({ [name]: allNetworks });
    const facilitator = fakeFacilitator([
      kind("exact", networks.baseSepolia),
      kind("upto", networks.baseSepolia),
      kind("exact", networks.arbitrumSepolia),
      kind("upto", networks.arcTestnet),
    ]);

    const options = await accepts({
      name,
      price: "$0.05",
      env: "testnet",
      facilitator,
      scheme: "upto",
    });

    expect(options).toEqual([
      { scheme: "upto", network: networks.baseSepolia, payTo: receivingAddress, price: "$0.05" },
      { scheme: "upto", network: networks.arcTestnet, payTo: receivingAddress, price: "$0.05" },
    ]);
  });

  test("ignores kinds a facilitator lists only for x402 v1", async () => {
    const name = newName();
    fakeLookupApi({ [name]: allNetworks });
    const facilitator = fakeFacilitator([
      kind("exact", networks.baseSepolia, 1),
      kind("exact", networks.arbitrumSepolia),
    ]);

    const options = await accepts({ name, price: "$0.01", env: "testnet", facilitator });

    expect(options.map((option) => option.network)).toEqual([networks.arbitrumSepolia]);
  });

  test("looks the Agent up once and asks each facilitator once per process", async () => {
    const name = newName();
    const api = fakeLookupApi({ [name]: allNetworks });
    const facilitator = fakeFacilitator([
      kind("exact", networks.base),
      kind("exact", networks.baseSepolia),
      kind("upto", networks.baseSepolia),
    ]);

    await accepts({ name, price: "$0.01", env: "testnet", facilitator });
    await accepts({ name, price: "$0.02", env: "mainnet", facilitator });
    await accepts({ name, price: "$0.03", env: "testnet", facilitator, scheme: "upto" });

    expect(api.lookups).toEqual([name]);
    expect(facilitator.calls()).toBe(1);
  });
});

describe("accepts refuses to build options", () => {
  test("when env is missing, before calling anything", async () => {
    const name = newName();
    const api = fakeLookupApi({ [name]: allNetworks });
    const facilitator = fakeFacilitator([kind("exact", networks.baseSepolia)]);

    await expect(accepts(fromPartial({ name, price: "$0.01", facilitator }))).rejects.toThrow(
      /env.*"mainnet" or "testnet"/,
    );
    expect(api.lookups).toEqual([]);
    expect(facilitator.calls()).toBe(0);
  });

  test("when env is neither mainnet nor testnet", async () => {
    const name = newName();
    fakeLookupApi({ [name]: allNetworks });
    const facilitator = fakeFacilitator([kind("exact", networks.baseSepolia)]);

    await expect(
      accepts({ name, price: "$0.01", env: fromAny("sepolia"), facilitator }),
    ).rejects.toThrow(/env.*"mainnet" or "testnet"/);
  });

  test("when no chain is left after the facilitators' lists, naming what was checked", async () => {
    const name = newName();
    fakeLookupApi({ [name]: allNetworks });
    const facilitator = fakeFacilitator([
      kind("exact", networks.baseSepolia),
      kind("upto", networks.base),
    ]);

    await expect(accepts({ name, price: "$0.01", env: "mainnet", facilitator })).rejects.toThrow(
      new RegExp(
        `no chain to take exact Payments for ${name} on mainnet.*facilitators support exact on: eip155:84532\\.`,
        "i",
      ),
    );
  });

  test("when the Agent's records cover no platform chain for env", async () => {
    const name = newName();
    fakeLookupApi({ [name]: { mainnet: allNetworks.mainnet, testnet: [] } });
    const facilitator = fakeFacilitator([kind("exact", networks.baseSepolia)]);

    await expect(accepts({ name, price: "$0.01", env: "testnet", facilitator })).rejects.toThrow(
      /no chain/i,
    );
  });

  test("when no Agent has the name", async () => {
    fakeLookupApi({});
    const facilitator = fakeFacilitator([kind("exact", networks.baseSepolia)]);

    await expect(
      accepts({ name: "nobody.xhrld.eth", price: "$0.01", env: "testnet", facilitator }),
    ).rejects.toThrow(/No Agent is named nobody\.xhrld\.eth/);
  });

  test.each([
    ["the lookup API can't be reached", { throws: new TypeError("fetch failed") }],
    ["the lookup API answers 503", { status: 503, body: { error: { code: "unavailable" } } }],
    ["the lookup API answers 404 for its own route", { status: 404, body: "404 Not Found" }],
    ["the lookup API answers something else", { status: 200, body: { hello: "world" } }],
  ])("when %s, and retries on the next call", async (_, reply) => {
    const name = newName();
    fakeLookupApi({ [name]: reply });
    const facilitator = fakeFacilitator([kind("exact", networks.baseSepolia)]);

    await expect(accepts({ name, price: "$0.01", env: "testnet", facilitator })).rejects.toThrow(
      new RegExp(`couldn't look up the Agent ${name}`),
    );

    vi.restoreAllMocks();
    fakeLookupApi({ [name]: allNetworks });
    await expect(
      accepts({ name, price: "$0.01", env: "testnet", facilitator }),
    ).resolves.toHaveLength(1);
  });

  test("when a facilitator's getSupported() fails, and retries it on the next call", async () => {
    const name = newName();
    fakeLookupApi({ [name]: allNetworks });
    const down = fakeFacilitator({ throws: new Error("socket hang up") });
    const up = fakeFacilitator([kind("exact", networks.baseSepolia)]);

    await expect(
      accepts({ name, price: "$0.01", env: "testnet", facilitator: [up, down] }),
    ).rejects.toThrow(/getSupported\(\)/);
    await expect(
      accepts({ name, price: "$0.01", env: "testnet", facilitator: [up, down] }),
    ).rejects.toThrow(/getSupported\(\)/);
    expect(down.calls()).toBe(2);
    expect(up.calls()).toBe(1);
  });
});
