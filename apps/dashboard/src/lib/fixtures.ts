import { chains } from "@hrld/core/environments";
import type { Chain, Environment } from "@hrld/core/environments";
import { TransferKind } from "@hrld/core/withdrawals";
import { Result } from "better-result";
import { getAddress, keccak256, toHex, zeroAddress } from "viem";
import type { Address, Hex } from "viem";
import type {
  Agent,
  ApiKey,
  Balance,
  ChainSetup,
  NameCheck,
  Payment,
  PaymentRange,
  PaymentScope,
  PaymentTotals,
  PaymentsPage,
  Provider,
  RelayerError,
  WithdrawalPlan,
  WithdrawalQuote,
  WithdrawalView,
} from "@/lib/relayer";
import { dayOf } from "@/lib/payment-range";
import { RelayerRefusedError } from "@/lib/relayer";

const signer: Address = "0x16D726c2052ac8FC26618A0e8dceDc03AF1F704b";

const operator: Address = "0x6d0039b56aCdFE8ff648CB830B169dd270eAa1c3";

const latencyMs = 450;

let environment: Environment = "testnet";

export function setFixtureEnvironment(value: Environment) {
  environment = value;
}

function wait<T>(value: T, ms = latencyMs): Promise<T> {
  return new Promise((resolve) => {
    setTimeout(() => resolve(value), ms);
  });
}

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

function hash(label: string): Hex {
  return keccak256(toHex(label));
}

function address(label: string): Address {
  return getAddress(hash(label).slice(0, 42));
}

const provider: Provider = { id: "provider_fixture", signer };

const agents: Array<Agent> = [
  {
    id: "agent_weather",
    label: "weather",
    name: "weather.xhrld.eth",
    receivingAddress: "0x5E8cD3117C87234628Ebe73ec617D270dCA04d11",
  },
  {
    id: "agent_geocode",
    label: "geocode",
    name: "geocode.xhrld.eth",
    receivingAddress: address("geocode"),
  },
];

function activeChains(): ReadonlyArray<Chain> {
  return chains[environment];
}

const prices = new Map<string, Array<bigint>>([
  ["agent_weather", [10_000n, 50_000n]],
  ["agent_geocode", [100_000n, 250_000n]],
]);

function makePayments(agentId: string): Array<Payment> {
  const tiers = prices.get(agentId);
  if (tiers === undefined) {
    return [];
  }
  const random = seeded(agentId.length * 7919);
  const now = Date.now();
  const list: Array<Payment> = [];
  const count = agentId === "agent_weather" ? 140 : 52;
  for (let index = 0; index < count; index += 1) {
    const chain = activeChains()[Math.floor(random() * activeChains().length)];
    if (!chain) {
      continue;
    }
    const price = tiers[Math.floor(random() * 2)] ?? 10_000n;
    const ageMs = Math.floor(random() ** 1.6 * 88 * 86_400_000) + index * 60_000;
    list.push({
      chain: {
        chainId: chain.chainId,
        name: chain.name,
        environment,
        explorer: chain.explorer,
      },
      buyer: address(`buyer-${Math.floor(random() * 9)}`),
      amount: price.toString(),
      token: chain.token,
      transactionHash: hash(`${agentId}-${index}`),
      settledAt: new Date(now - ageMs).toISOString(),
    });
  }
  return list.sort((a, b) => b.settledAt.localeCompare(a.settledAt));
}

const pageSize = 25;

function scopedPayments(scope: PaymentScope, range: PaymentRange): PaymentsPage["payments"] {
  const from = Date.parse(range.from);
  const to = Date.parse(range.to);
  return agents
    .filter((agent) => scope.agentId === undefined || agent.id === scope.agentId)
    .flatMap((agent) =>
      makePayments(agent.id).map((payment) => ({ ...payment, agentId: agent.id })),
    )
    .filter((payment) => {
      const at = Date.parse(payment.settledAt);
      return at >= from && at < to;
    })
    .toSorted((a, b) => b.settledAt.localeCompare(a.settledAt));
}

function pageOf(
  scope: PaymentScope,
  range: PaymentRange,
  cursor: string | undefined,
): PaymentsPage {
  const list = scopedPayments(scope, range);
  const start = cursor === undefined ? 0 : Number(cursor);
  const end = start + pageSize;
  return {
    payments: list.slice(start, end),
    nextCursor: end < list.length ? end.toString() : null,
  };
}

function totalsOf(scope: PaymentScope, range: PaymentRange): PaymentTotals {
  const buckets: Array<{
    day: string;
    end: number;
    totals: Map<string, PaymentTotals[number]["totals"][number]>;
  }> = [];
  const end = Date.parse(range.to);
  for (let start = new Date(range.from); start.getTime() < end;) {
    const next = new Date(start);
    next.setHours(0, 0, 0, 0);
    next.setDate(next.getDate() + 1);
    buckets.push({ day: dayOf(start), end: next.getTime(), totals: new Map() });
    start = next;
  }
  for (const payment of scopedPayments(scope, range)) {
    const at = Date.parse(payment.settledAt);
    const bucket = buckets.find((each) => at < each.end);
    if (bucket === undefined) {
      continue;
    }
    const key = payment.token.address.toLowerCase();
    const total = bucket.totals.get(key);
    bucket.totals.set(key, {
      token: payment.token,
      amount: (BigInt(total?.amount ?? "0") + BigInt(payment.amount)).toString(),
      count: (total?.count ?? 0) + 1,
    });
  }
  return buckets.map((bucket) => ({ day: bucket.day, totals: [...bucket.totals.values()] }));
}

function ownsScope(scope: PaymentScope): boolean {
  return scope.agentId === undefined || agents.some((agent) => agent.id === scope.agentId);
}

const setups = new Map<string, Map<number, ChainSetup["status"]>>();

const inFlight = new Map<string, NonNullable<ChainSetup["inFlight"]>>();

const deployMinedAfterMs = 7000;

const setupMinedAfterMs = 10_000;

function sendFor(
  agentId: string,
  chainId: number,
  action: NonNullable<ChainSetup["inFlight"]>,
  minedAs: ChainSetup["status"],
  ms: number,
) {
  const key = `${agentId}:${chainId}`;
  inFlight.set(key, action);
  setTimeout(() => {
    inFlight.delete(key);
    setupOf(agentId).set(chainId, minedAs);
  }, ms);
}

function setupOf(agentId: string): Map<number, ChainSetup["status"]> {
  const known = setups.get(agentId);
  if (known) {
    return known;
  }
  const first = activeChains()[0];
  const created = new Map<number, ChainSetup["status"]>();
  for (const chain of activeChains()) {
    created.set(
      chain.chainId,
      agentId === "agent_weather" && chain === first ? "set_up" : "not_deployed",
    );
  }
  setups.set(agentId, created);
  return created;
}

const balanceShares = new Map<string, Array<bigint>>([
  ["agent_weather", [8_420_000n, 4_100_000n, 1_680_000n, 0n, 0n]],
  ["agent_geocode", [3_250_000n, 0n, 2_550_000n, 0n, 0n]],
]);

const withdrawn = new Map<string, Map<number, bigint>>();

function balancesFor(agentId: string): Array<Balance> {
  const shares = balanceShares.get(agentId) ?? [];
  return activeChains().map((chain, index) => {
    const spent = withdrawn.get(agentId)?.get(chain.chainId) ?? 0n;
    const amount = (shares[index] ?? 0n) - spent;
    return {
      chainId: chain.chainId,
      name: chain.name,
      environment,
      token: chain.token,
      amount: amount > 0n ? amount : 0n,
    };
  });
}

const withdrawals = new Map<string, Array<WithdrawalView>>();

function seedWithdrawals(agentId: string): Array<WithdrawalView> {
  const known = withdrawals.get(agentId);
  if (known) {
    return known;
  }
  const chain = activeChains()[0];
  const list: Array<WithdrawalView> = [];
  if (chain && agentId === "agent_weather") {
    const agent = agents[0];
    if (agent) {
      list.push(
        view(agent, {
          id: "wd_fixture_done",
          status: "completed",
          ageMs: 3 * 86_400_000,
          sources: [{ chain, amount: 6_000_000n }],
          destination: chain,
          token: { address: zeroAddress, symbol: "ETH", decimals: 18 },
          quoted: 1_720_000_000_000_000n,
        }),
        view(agent, {
          id: "wd_fixture_expired",
          status: "expired",
          ageMs: 9 * 86_400_000,
          sources: [{ chain, amount: 2_500_000n }],
          destination: chain,
          token: chain.token,
          quoted: null,
        }),
      );
    }
  }
  withdrawals.set(agentId, list);
  return list;
}

function plannedView(
  agentId: string,
  plan: WithdrawalPlan,
  setUp: "required" | "not_required",
): Promise<Result<WithdrawalView, RelayerError>> {
  const agent = agents.find((candidate) => candidate.id === agentId);
  const destination = activeChains().find((chain) => chain.chainId === plan.destination.chainId);
  if (!agent || !destination) {
    return refused("chain_not_found", "That chain isn't in this Environment.", 404);
  }
  const touched = [...plan.sources.map((source) => source.chainId), destination.chainId];
  if (
    setUp === "required" &&
    touched.some((chainId) => setupOf(agentId).get(chainId) !== "set_up")
  ) {
    return refused(
      "not_set_up",
      "This Agent's Address isn't set up on every chain in this Withdrawal yet.",
      409,
    );
  }
  const balances = balancesFor(agentId);
  const sources = plan.sources.flatMap((source) => {
    const chain = activeChains().find((candidate) => candidate.chainId === source.chainId);
    const balance = balances.find((candidate) => candidate.chainId === source.chainId);
    const amount = source.amount ?? balance?.amount ?? 0n;
    return chain ? [{ chain, amount }] : [];
  });
  if (sources.some((source) => source.amount < 1_000_000n)) {
    return refused(
      "below_minimum",
      "Each chain in a Withdrawal needs at least $1.00. Pick chains with more, or wait for more Payments.",
    );
  }
  const total = sources.reduce((sum, source) => sum + source.amount, 0n);
  const listed = [destination.token, destination.native].find(
    (token) => token.address.toLowerCase() === plan.destination.token.toLowerCase(),
  );
  const token = listed ?? { address: plan.destination.token, symbol: "TKN", decimals: 18 };
  const swap = token.address !== destination.token.address;
  const quoted = swap
    ? token.symbol === "ETH"
      ? (total * 10n ** 12n * 10_000n) / 34_870_000n
      : total * 10n ** 12n
    : null;
  const built = view(agent, {
    id: `wd_${Date.now()}`,
    status: "awaiting_approval",
    ageMs: 0,
    sources,
    destination,
    token,
    quoted,
  });
  built.message.recipient = plan.recipient;
  return ok(built);
}

function view(
  agent: Agent,
  input: {
    id: string;
    status: WithdrawalView["status"];
    ageMs: number;
    sources: Array<{ chain: Chain; amount: bigint }>;
    destination: Chain;
    token: { address: Address; symbol: string; decimals: number };
    quoted: bigint | null;
  },
): WithdrawalView {
  const createdAt = new Date(Date.now() - input.ageMs);
  const ended = input.status === "completed" || input.status === "expired";
  const swap = input.token.address !== input.destination.token.address;
  const onDestination = input.sources.findIndex(
    ({ chain }) => chain.chainId === input.destination.chainId,
  );
  const quoteIndex = onDestination === -1 ? input.sources.length - 1 : onDestination;
  const transfers = input.sources.map(({ chain, amount }, index) => {
    const quoted = swap && index === quoteIndex ? input.quoted : null;
    const bridge = chain.chainId !== input.destination.chainId;
    const kind: "BRIDGE" | "TRANSFER" | "SWAP" = bridge ? "BRIDGE" : swap ? "SWAP" : "TRANSFER";
    const delivered = input.status === "completed";
    return {
      index,
      chainId: chain.chainId,
      chainName: chain.name,
      explorer: chain.explorer,
      kind,
      token: chain.token,
      maxAmount: amount.toString(),
      quotedOutput: quoted === null ? null : quoted.toString(),
      minimumOutput: quoted === null ? null : ((quoted * 995n) / 1000n).toString(),
      status: delivered ? ("delivered" as const) : ("pending" as const),
      attempts: delivered ? 1 : 0,
      amount: delivered ? amount.toString() : null,
      transactionHash: delivered ? hash(`${input.id}-${index}`) : null,
      error: null,
    };
  });
  return {
    id: input.id,
    agentId: agent.id,
    status: input.status,
    transfersEnded: input.status === "completed" ? transfers.length : 0,
    transfersDelivered: input.status === "completed" ? transfers.length : 0,
    operator,
    message: {
      account: getAddress(agent.receivingAddress),
      nonce: BigInt(input.ageMs),
      deadline: BigInt(Math.floor(createdAt.getTime() / 1000) + 1800),
      destinationChainId: BigInt(input.destination.chainId),
      destinationToken: input.token.address,
      recipient: signer,
      transfers: transfers.map((transfer) => ({
        chainId: BigInt(transfer.chainId),
        kind:
          transfer.kind === "BRIDGE"
            ? TransferKind.BRIDGE
            : transfer.kind === "SWAP"
              ? TransferKind.SWAP
              : TransferKind.TRANSFER,
        token: transfer.token.address,
        maxAmount: BigInt(transfer.maxAmount),
        minPrice: transfer.kind === "SWAP" ? 280_000_000_000_000n : 0n,
      })),
    },
    destination: { chainId: input.destination.chainId, token: input.token },
    createdAt: createdAt.toISOString(),
    approvedAt: input.status === "expired" ? null : createdAt.toISOString(),
    endedAt: ended ? new Date(createdAt.getTime() + 40_000).toISOString() : null,
    transfers,
  };
}

const apiKeys: Array<ApiKey> = [
  {
    id: "key_default",
    name: "Default",
    prefix: "hrld_7Qm2",
    createdAt: new Date(Date.now() - 12 * 86_400_000).toISOString(),
    lastUsedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
    revokedAt: null,
  },
  {
    id: "key_staging",
    name: "Staging server",
    prefix: "hrld_c8Vx",
    createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    lastUsedAt: null,
    revokedAt: null,
  },
];

function ok<T>(value: T): Promise<Result<T, RelayerError>> {
  return wait(Result.ok(value));
}

function refused(
  code: string,
  message: string,
  status = 422,
): Promise<Result<never, RelayerError>> {
  return wait(Result.err(new RelayerRefusedError({ status, code, message })));
}

function noSuchAgent() {
  return refused("agent_not_found", "You have no Agent with this ID.", 404);
}

export const fixtures = {
  signerAddress: signer,
  session: () => ok(provider),
  agents: () => ok([...agents]),
  checkName: (label: string): Promise<Result<NameCheck, RelayerError>> => {
    if (!/^[a-z0-9-]{3,32}$/.test(label)) {
      return ok({
        available: false,
        label,
        error: {
          code: "invalid_name",
          message: "Use 3 to 32 lowercase letters, digits or hyphens.",
        },
      });
    }
    if (agents.some((agent) => agent.label === label) || label === "herald") {
      return ok({
        available: false,
        label,
        error: { code: "name_taken", message: `${label}.xhrld.eth is taken.` },
      });
    }
    return ok({ available: true, label, name: `${label}.xhrld.eth` });
  },
  createAgent: (label: string) => {
    if (agents.length >= 3) {
      return refused("agent_cap_reached", "You have 3 Agents, the most a Provider can have.", 409);
    }
    const agent: Agent = {
      id: `agent_${label}`,
      label,
      name: `${label}.xhrld.eth`,
      receivingAddress: address(label),
    };
    agents.push(agent);
    return ok(agent);
  },
  balances: (agentId: string) => ok(balancesFor(agentId)),
  payments: (agentId: string) => ok(makePayments(agentId)),
  paymentsPage: (scope: PaymentScope, range: PaymentRange, cursor: string | undefined) =>
    ownsScope(scope) ? ok(pageOf(scope, range, cursor)) : noSuchAgent(),
  paymentTotals: (scope: PaymentScope, range: PaymentRange) =>
    ownsScope(scope) ? ok(totalsOf(scope, range)) : noSuchAgent(),
  chainSetups: (agentId: string): Promise<Result<Array<ChainSetup>, RelayerError>> =>
    ok(
      activeChains().map((chain) => ({
        chainId: chain.chainId,
        name: chain.name,
        environment,
        status: setupOf(agentId).get(chain.chainId) ?? "not_deployed",
        inFlight: inFlight.get(`${agentId}:${chain.chainId}`) ?? null,
        error: null,
      })),
    ),
  deploy: async (agentId: string, chainId: number) => {
    await wait(undefined);
    sendFor(agentId, chainId, "deploy", "deployed", deployMinedAfterMs);
    return Result.ok(undefined);
  },
  setUp: async (agentId: string, chainId: number) => {
    await wait(undefined);
    sendFor(agentId, chainId, "setup", "set_up", setupMinedAfterMs);
    return Result.ok(undefined);
  },
  withdrawals: (agentId: string) => ok([...seedWithdrawals(agentId)]),
  build: async (
    agentId: string,
    plan: WithdrawalPlan,
  ): Promise<Result<WithdrawalView, RelayerError>> => {
    const built = await plannedView(agentId, plan, "required");
    if (built.isOk()) {
      seedWithdrawals(agentId).unshift(built.value);
    }
    return built;
  },
  quote: async (
    agentId: string,
    plan: WithdrawalPlan,
  ): Promise<Result<WithdrawalQuote, RelayerError>> => {
    const planned = await plannedView(agentId, plan, "not_required");
    return planned.map((draft) => ({
      destination: draft.destination,
      transfers: draft.transfers.map((transfer) => ({
        index: transfer.index,
        chainId: transfer.chainId,
        kind: transfer.kind,
        token: transfer.token,
        maxAmount: transfer.maxAmount,
        quotedOutput: transfer.quotedOutput,
        minimumOutput: transfer.minimumOutput,
      })),
    }));
  },
  approve: (agentId: string, withdrawalId: string) => {
    const list = seedWithdrawals(agentId);
    const index = list.findIndex((withdrawal) => withdrawal.id === withdrawalId);
    const found = list[index];
    if (!found) {
      return refused("withdrawal_not_found", "That Withdrawal doesn't exist.", 404);
    }
    const approved: WithdrawalView = {
      ...found,
      status: "processing",
      approvedAt: new Date().toISOString(),
      transfers: found.transfers.map((transfer) => ({ ...transfer, status: "submitted" })),
    };
    list[index] = approved;
    setTimeout(() => {
      const spent = withdrawn.get(agentId) ?? new Map<number, bigint>();
      for (const transfer of approved.transfers) {
        spent.set(
          transfer.chainId,
          (spent.get(transfer.chainId) ?? 0n) + BigInt(transfer.maxAmount),
        );
      }
      withdrawn.set(agentId, spent);
      list[index] = {
        ...approved,
        status: "completed",
        transfersEnded: approved.transfers.length,
        transfersDelivered: approved.transfers.length,
        endedAt: new Date().toISOString(),
        transfers: approved.transfers.map((transfer) => ({
          ...transfer,
          status: "delivered",
          attempts: 1,
          amount: transfer.maxAmount,
          transactionHash: hash(`${approved.id}-${transfer.index}`),
        })),
      };
    }, 7000);
    return ok(approved);
  },
  apiKeys: () => ok(apiKeys.filter((key) => key.revokedAt === null)),
  createApiKey: (name: string) => {
    if (apiKeys.filter((key) => key.revokedAt === null).length >= 10) {
      return refused("api_key_cap_reached", "You have 10 active API keys. Revoke one first.", 403);
    }
    const secret = `hrld_${hash(`${name}-${Date.now()}`).slice(2, 42)}`;
    const key: ApiKey = {
      id: `key_${Date.now()}`,
      name,
      prefix: secret.slice(0, 9),
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revokedAt: null,
    };
    apiKeys.unshift(key);
    return ok({ apiKey: key, secret });
  },
  revokeApiKey: (id: string) => {
    const index = apiKeys.findIndex((key) => key.id === id);
    const key = apiKeys[index];
    if (!key) {
      return refused("api_key_not_found", "That API key doesn't exist.", 404);
    }
    const revoked = { ...key, revokedAt: new Date().toISOString() };
    apiKeys[index] = revoked;
    return ok(revoked);
  },
  signature: (): Promise<Hex> => wait(hash(`signature-${Date.now()}`), 900),
};
