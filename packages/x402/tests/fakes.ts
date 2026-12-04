import type { FacilitatorClient } from "@x402/core/server";
import type { Network, SupportedKind } from "@x402/core/types";
import { vi } from "vite-plus/test";

export const lookupApi = "https://herald-relayer.luckzivanius.workers.dev/names/";

export const facilitatorApi = "https://herald-facilitator.luckzivanius.workers.dev";

export const receivingAddress = "0x9A3dA2C8F1b4D1e6a0C7E5B3F2d4a6c8E0b1D2f3";

export const networks = {
  baseSepolia: "eip155:84532",
  arbitrumSepolia: "eip155:421614",
  arcTestnet: "eip155:5042002",
  base: "eip155:8453",
  arbitrum: "eip155:42161",
  arc: "eip155:5042",
  robinhood: "eip155:4663",
  monad: "eip155:143",
} satisfies Record<string, Network>;

export const allNetworks = {
  mainnet: [networks.base, networks.arbitrum, networks.arc, networks.robinhood, networks.monad],
  testnet: [networks.baseSepolia, networks.arbitrumSepolia, networks.arcTestnet],
};

export function newName(): string {
  return `agent-${crypto.randomUUID().slice(0, 8)}.xhrld.eth`;
}

type Reply = { status: number; body: unknown } | { throws: Error };

export function fakeLookupApi(
  agents: Record<string, { mainnet: Array<string>; testnet: Array<string> } | Reply>,
) {
  const lookups: Array<string> = [];
  const requests: Array<Request> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    requests.push(request);
    if (!request.url.startsWith(lookupApi)) {
      return new Response("not found", { status: 404 });
    }
    const name = decodeURIComponent(request.url.slice(lookupApi.length));
    lookups.push(name);
    const agent = agents[name];
    if (agent === undefined) {
      return Response.json(
        { error: { code: "agent_not_found", message: `No Agent is named ${name}.` } },
        { status: 404 },
      );
    }
    if ("throws" in agent) {
      throw agent.throws;
    }
    if ("status" in agent) {
      return Response.json(agent.body, { status: agent.status });
    }
    return Response.json({ name, receivingAddress, networks: agent });
  });
  return { lookups, requests };
}

export function kind(scheme: string, network: Network, x402Version = 2): SupportedKind {
  return { x402Version, scheme, network };
}

export function fakeFacilitator(kinds: Array<SupportedKind> | { throws: Error }) {
  let calls = 0;
  const facilitator: FacilitatorClient & { calls(): number } = {
    calls: () => calls,
    async getSupported() {
      calls += 1;
      if ("throws" in kinds) {
        throw kinds.throws;
      }
      return { kinds, extensions: [], signers: {} };
    },
    async verify() {
      throw new Error("The fake facilitator only answers getSupported().");
    },
    async settle() {
      throw new Error("The fake facilitator only answers getSupported().");
    },
  };
  return facilitator;
}
