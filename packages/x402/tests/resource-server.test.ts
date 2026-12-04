import {
  RouteConfigurationError,
  x402HTTPResourceServer,
  x402ResourceServer,
} from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { UptoEvmScheme } from "@x402/evm/upto/server";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { accepts } from "../index.ts";
import { allNetworks, fakeFacilitator, fakeLookupApi, kind, networks, newName } from "./fakes.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

function stockServer(facilitators: Array<ReturnType<typeof fakeFacilitator>>) {
  return new x402ResourceServer(facilitators)
    .register("eip155:*", new ExactEvmScheme())
    .register("eip155:*", new UptoEvmScheme());
}

const facilitators = () => [
  fakeFacilitator([
    kind("exact", networks.baseSepolia),
    kind("upto", networks.baseSepolia),
    kind("exact", networks.base),
  ]),
  fakeFacilitator([kind("exact", networks.arcTestnet), kind("exact", networks.arbitrum)]),
];

describe("the stock x402 resource server", () => {
  test("starts with every route accepts() built, on both schemes and several facilitators", async () => {
    const name = newName();
    fakeLookupApi({ [name]: allNetworks });
    const facilitator = facilitators();
    const routes = {
      "GET /exact": {
        accepts: await accepts({ name, price: "$0.01", env: "testnet", facilitator }),
      },
      "GET /upto": {
        accepts: await accepts({
          name,
          price: "$0.10",
          env: "testnet",
          facilitator,
          scheme: "upto",
        }),
      },
      "GET /mainnet": {
        accepts: await accepts({ name, price: "$0.01", env: "mainnet", facilitator }),
      },
    };

    const server = new x402HTTPResourceServer(stockServer(facilitator), routes);

    await expect(server.initialize()).resolves.toBeUndefined();
  });

  test("raises RouteConfigurationError for an option no facilitator supports, which accepts() leaves out", async () => {
    const name = newName();
    fakeLookupApi({ [name]: allNetworks });
    const facilitator = facilitators();
    const built = await accepts({ name, price: "$0.01", env: "testnet", facilitator });
    const routes = {
      "GET /exact": {
        accepts: [...built, { ...built[0], network: networks.arbitrumSepolia }],
      },
    };

    const server = new x402HTTPResourceServer(stockServer(facilitator), routes);

    await expect(server.initialize()).rejects.toBeInstanceOf(RouteConfigurationError);
  });
});
