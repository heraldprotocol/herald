import { vi } from "vite-plus/test";
import type { Deposit, FakeChain } from "./fake-chain.ts";

export class FakeAcross {
  readonly chains: Record<number, FakeChain>;
  readonly asked: Array<{ originChainId: number; hash: string }> = [];
  unreachable = false;

  constructor(chains: Record<number, FakeChain>) {
    this.chains = chains;
  }

  deposits(): Array<Deposit> {
    return Object.values(this.chains).flatMap((chain) => chain.deposits);
  }

  fill(deposit: Deposit): void {
    this.chains[deposit.destinationChainId]?.fund(deposit.account, deposit.outputAmount);
    deposit.status = "filled";
  }

  refund(deposit: Deposit): void {
    this.chains[deposit.originChainId]?.fund(deposit.account, deposit.inputAmount);
    deposit.status = "refunded";
  }

  handle(request: Request): Response {
    const url = new URL(request.url);
    const originChainId = Number(url.searchParams.get("originChainId"));
    const hash = url.searchParams.get("depositTxHash") ?? "";
    this.asked.push({ originChainId, hash });
    if (this.unreachable) {
      return Response.json({ error: "InternalServerError" }, { status: 500 });
    }
    const deposit = this.chains[originChainId]?.deposits.find(
      (candidate) => candidate.hash.toLowerCase() === hash.toLowerCase(),
    );
    if (!deposit) {
      return Response.json(
        { error: "DepositNotFoundException", message: "Deposit not found" },
        { status: 404 },
      );
    }
    return Response.json({ status: deposit.status, originChainId, depositTxHash: hash });
  }
}

export function fakeAcross(chains: Record<number, FakeChain>): FakeAcross {
  const across = new FakeAcross(chains);
  const previous = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (!request.url.startsWith("https://app.across.to/api/deposit/status")) {
      return previous(input, init);
    }
    return across.handle(request);
  });
  return across;
}
