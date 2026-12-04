import { z } from "zod";
import { relayerUrl } from "./platform.ts";

const networkList = z.array(z.string());

const lookupBody = z.object({
  receivingAddress: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  networks: z.object({ mainnet: networkList, testnet: networkList }),
});

const notFoundBody = z.object({ error: z.object({ code: z.literal("agent_not_found") }) });

export type AgentRecords = z.infer<typeof lookupBody>;

const lookupTimeoutMs = 15_000;

const lookups = new Map<string, Promise<AgentRecords>>();

export function lookUpAgent(name: string): Promise<AgentRecords> {
  const cached = lookups.get(name);
  if (cached) {
    return cached;
  }
  const lookup = fetchAgent(name);
  lookups.set(name, lookup);
  lookup.catch(() => lookups.delete(name));
  return lookup;
}

async function fetchAgent(name: string): Promise<AgentRecords> {
  const url = `${relayerUrl}/names/${encodeURIComponent(name)}`;
  const unreachable = (reason: string, cause?: unknown) =>
    new Error(
      `accepts() couldn't look up the Agent ${name} at ${url}: ${reason}. No payment options were built, so no route pays a guessed address. Check the network and retry.`,
      { cause },
    );
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(lookupTimeoutMs),
    });
  } catch (error) {
    throw unreachable("the request failed", error);
  }
  const body: unknown = await response.json().catch(() => undefined);
  if (response.status === 404 && notFoundBody.safeParse(body).success) {
    throw new Error(
      `No Agent is named ${name}. Copy the Agent name from the Herald dashboard, for example agent001.xhrld.eth.`,
    );
  }
  if (!response.ok) {
    throw unreachable(`it answered HTTP ${response.status}`);
  }
  const agent = lookupBody.safeParse(body);
  if (!agent.success) {
    throw unreachable("its answer isn't an Agent lookup", agent.error);
  }
  return agent.data;
}
