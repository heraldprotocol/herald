import { chains } from "@hrld/core/environments";
import type { PaymentOption } from "@x402/core/http";
import type { FacilitatorClient } from "@x402/core/server";
import type { Price } from "@x402/core/types";
import { lookUpAgent } from "./lookup.ts";
import { supportedKinds } from "./supported.ts";

export type Environment = "mainnet" | "testnet";

export type Scheme = "exact" | "upto";

export type AcceptsOptions = {
  name: string;
  price: Price;
  env: Environment;
  facilitator: FacilitatorClient | ReadonlyArray<FacilitatorClient>;
  scheme?: Scheme;
};

const x402Version = 2;

function listed(networks: Iterable<string>): string {
  const list = [...networks].join(", ");
  return list === "" ? "none" : list;
}

export async function accepts(options: AcceptsOptions): Promise<Array<PaymentOption>> {
  const { name, price, env, scheme = "exact" } = options;
  if (env !== "mainnet" && env !== "testnet") {
    throw new Error(
      `accepts() needs env set to "mainnet" or "testnet", and got ${JSON.stringify(env)}. It has no default, so a server never goes live on the wrong chains by mistake.`,
    );
  }
  if (scheme !== "exact" && scheme !== "upto") {
    throw new Error(
      `accepts() takes scheme "exact" or "upto", and got ${JSON.stringify(scheme)}. Leave it out for "exact".`,
    );
  }
  const facilitators =
    "getSupported" in options.facilitator ? [options.facilitator] : options.facilitator;
  const [agent, kinds] = await Promise.all([
    lookUpAgent(name),
    Promise.all(facilitators.map((facilitator) => supportedKinds(facilitator))),
  ]);
  const recorded = new Set(agent.networks[env]);
  const supported = new Set(
    kinds
      .flat()
      .filter((kind) => kind.x402Version === x402Version && kind.scheme === scheme)
      .map((kind) => kind.network),
  );
  const offered = chains[env].filter(
    (chain) => recorded.has(chain.network) && supported.has(chain.network),
  );
  if (offered.length === 0) {
    throw new Error(
      `accepts() found no chain to take ${scheme} Payments for ${name} on ${env}. Herald's ${env} chains: ${listed(chains[env].map((chain) => chain.network))}. The Agent's records cover: ${listed(recorded)}. The facilitators support ${scheme} on: ${listed(supported)}. Pass a facilitator that supports one of the Agent's chains, or another scheme.`,
    );
  }
  return offered.map((chain) => ({
    scheme,
    network: chain.network,
    payTo: agent.receivingAddress,
    price,
  }));
}
