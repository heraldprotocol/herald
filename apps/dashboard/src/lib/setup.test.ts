import type { Hex } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { setUpChain } from "@/lib/api";
import type { SetupProgress } from "@/lib/api";

type Status = "not_deployed" | "deployed" | "set_up";

type Action = "deploy" | "setup";

const agentId = "agent_test";

const chainId = 84_532;

const account = "0x1111111111111111111111111111111111111111";

const signature: Hex = `0x${"ab".repeat(65)}`;

type SlowRelayer = {
  dropNextPoll: boolean;
  unavailableNextPoll: boolean;
  failWith: string | undefined;
  readonly status: Status;
};

function slowRelayer(start: Status, { pollsUntilMined }: { pollsUntilMined: number }) {
  let status = start;
  let inFlight: Action | null = null;
  let error: string | null = null;
  let polls = 0;
  const chain = () => ({
    chainId,
    name: "Base Sepolia",
    environment: "testnet",
    status,
    inFlight,
    error,
  });
  const relayer: SlowRelayer = {
    dropNextPoll: false,
    unavailableNextPoll: false,
    failWith: undefined,
    get status() {
      return status;
    },
  };
  const send = (action: Action) => {
    inFlight = action;
    polls = 0;
  };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    const method = init?.method ?? "GET";
    if (path === `/api/agents/${agentId}/chains` && method === "GET") {
      if (relayer.dropNextPoll) {
        relayer.dropNextPoll = false;
        throw new TypeError("network connection lost");
      }
      if (relayer.unavailableNextPoll) {
        relayer.unavailableNextPoll = false;
        return Response.json({ chains: [{ ...chain(), status: "unavailable" }] });
      }
      polls += 1;
      if (inFlight && relayer.failWith) {
        inFlight = null;
        error = relayer.failWith;
      }
      if (inFlight && polls >= pollsUntilMined) {
        status = inFlight === "deploy" ? "deployed" : "set_up";
        inFlight = null;
      }
      return Response.json({ chains: [chain()] });
    }
    if (path === `/api/agents/${agentId}/chains/${chainId}/deploy` && method === "POST") {
      send("deploy");
      return Response.json(
        { chain: chain(), transaction: `0x${"01".repeat(32)}` },
        { status: 202 },
      );
    }
    if (path === `/api/agents/${agentId}/chains/${chainId}/setup` && method === "GET") {
      if (status === "not_deployed") {
        return Response.json(
          { error: { code: "not_deployed", message: "Deploy it first." } },
          { status: 409 },
        );
      }
      return Response.json({
        chain: chain(),
        setup: {
          chainId,
          account,
          signer: account,
          stablecoin: account,
          operator: account,
          nonce: "0",
          deadline: "9999999999",
          steps: [1, 2, 3],
        },
      });
    }
    if (path === `/api/agents/${agentId}/chains/${chainId}/setup` && method === "POST") {
      send("setup");
      return Response.json({ chain: chain(), transactions: [] }, { status: 202 });
    }
    return Response.json({ error: { code: "not_found", message: path } }, { status: 404 });
  });
  return relayer;
}

const wallet = {
  switchChain: () => Promise.resolve({}),
  sign: () => Promise.resolve(signature),
};

function run() {
  const progress: Array<Parameters<SetupProgress>[0]> = [];
  let settled = false;
  const result = setUpChain(agentId, chainId, wallet, (step) => progress.push(step)).finally(() => {
    settled = true;
  });
  return {
    result,
    progress,
    get settled() {
      return settled;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("setting up a chain while the chain is slow", () => {
  it("keeps the submit step running, without an error, until the chain reports set_up", async () => {
    const relayer = slowRelayer("deployed", { pollsUntilMined: 5 });
    const setup = run();

    await vi.advanceTimersByTimeAsync(3000 * 3);

    expect(setup.settled).toBe(false);
    expect(setup.progress.at(-1)).toBe("submit");
    relayer.dropNextPoll = true;
    await vi.advanceTimersByTimeAsync(3000 * 3);

    expect(relayer.status).toBe("set_up");
    expect((await setup.result).isOk()).toBe(true);
    expect(setup.progress).toEqual(["switch", 1, 2, 3, "submit"]);
  });

  it("waits for the deploy to be mined before asking for the setup messages", async () => {
    const relayer = slowRelayer("not_deployed", { pollsUntilMined: 3 });
    const setup = run();
    await vi.advanceTimersByTimeAsync(1);
    relayer.unavailableNextPoll = true;

    await vi.advanceTimersByTimeAsync(3000 * 2);

    expect(setup.progress).toEqual(["deploy"]);
    await vi.advanceTimersByTimeAsync(3000 * 6);

    expect((await setup.result).isOk()).toBe(true);
    expect(setup.progress).toEqual(["deploy", "switch", 1, 2, 3, "submit"]);
  });

  it("fails the step with the error the chain reports", async () => {
    const relayer = slowRelayer("deployed", { pollsUntilMined: 5 });
    relayer.failWith = "The Relayer's transaction to submit setup step 1 of 3 failed. Retry.";
    const setup = run();

    await vi.advanceTimersByTimeAsync(3000);

    const result = await setup.result;
    expect(result.isErr() && result.error.message).toBe(
      "The Relayer's transaction to submit setup step 1 of 3 failed. Retry.",
    );
    expect(setup.progress.at(-1)).toBe("submit");
  });

  it("gives up after 5 minutes and asks to try again", async () => {
    slowRelayer("deployed", { pollsUntilMined: Number.POSITIVE_INFINITY });
    const setup = run();

    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(setup.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000 + 3000);

    const result = await setup.result;
    expect(result.isErr() && result.error.message).toMatch(/5 minutes.*[Tt]ry again/);
  });
});
