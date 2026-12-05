import type { Chain, Environment } from "@hrld/core/environments";
import { getAddress, isAddress } from "viem";
import type { Address } from "viem";
import { fromScaled, oneDollar, parseUsd, toScaled, usd } from "@/components/withdraw/money";
import { comingSoon, flags } from "@/lib/flags";
import { listedTokens } from "@/lib/marks";
import type { TokenMark } from "@/lib/marks";
import type { Balance, ChainSetup, WithdrawalPlan } from "@/lib/relayer";

export type TokenChoice = "stable" | "native" | "pasted";

export type Draft = {
  amount: string | undefined;
  destination: number | undefined;
  token: TokenChoice;
  pasted: string;
  recipient: string | undefined;
};

export const emptyDraft: Draft = {
  amount: undefined,
  destination: undefined,
  token: "stable",
  pasted: "",
  recipient: undefined,
};

export type Gate = { available: boolean; reason: string };

export function crossChainGate(environment: Environment): Gate {
  return {
    available: flags.crossChain && environment === "mainnet",
    reason: environment === "testnet" ? "Mainnet only" : comingSoon,
  };
}

export type Holding = { chainId: number; decimals: number; value: bigint };

export function holdingsOf(balances: Array<Balance>): Array<Holding> {
  return balances.flatMap((balance) =>
    balance.amount === null
      ? []
      : [
          {
            chainId: balance.chainId,
            decimals: balance.token.decimals,
            value: toScaled(balance.amount, balance.token.decimals),
          },
        ],
  );
}

function sum(values: Array<bigint>): bigint {
  return values.reduce((total, value) => total + value, 0n);
}

function movableOn(holdings: Array<Holding>, chainId: number): bigint {
  const value = holdings.find((holding) => holding.chainId === chainId)?.value ?? 0n;
  return value >= oneDollar ? value : 0n;
}

export function defaultDestination(
  holdings: Array<Holding>,
  chains: ReadonlyArray<Chain>,
): number | undefined {
  const largest = holdings.reduce<Holding | undefined>(
    (best, holding) => (best === undefined || holding.value > best.value ? holding : best),
    undefined,
  );
  return largest && largest.value > 0n ? largest.chainId : chains[0]?.chainId;
}

export function destinationOf(
  draft: Draft,
  holdings: Array<Holding>,
  chains: ReadonlyArray<Chain>,
): number | undefined {
  return draft.destination ?? defaultDestination(holdings, chains);
}

export type ChainOption = {
  chain: Chain;
  available: bigint | undefined;
  disabled: boolean;
  note: string | undefined;
};

export function chainOptions(
  chains: ReadonlyArray<Chain>,
  balances: Array<Balance>,
  gate: Gate,
): Array<ChainOption> {
  const holdings = holdingsOf(balances);
  return chains.map((chain) => {
    if (gate.available) {
      return { chain, available: undefined, disabled: false, note: undefined };
    }
    const read = balances.find((balance) => balance.chainId === chain.chainId);
    if (read !== undefined && read.amount === null) {
      return { chain, available: undefined, disabled: true, note: "Balance unavailable" };
    }
    const available = movableOn(holdings, chain.chainId);
    return available === 0n
      ? { chain, available, disabled: true, note: "Under $1 here" }
      : { chain, available, disabled: false, note: `${usd(available)} available` };
  });
}

export type Funding = {
  total: bigint;
  movable: bigint;
  moving: bigint;
  requested: bigint | undefined;
  sources: Array<{ chainId: number; amount: bigint | undefined }>;
  unread: boolean;
  error: string | undefined;
};

type Take = { holding: Holding; take: bigint };

function allocate(ordered: Array<Holding>, requested: bigint): Array<Take> {
  const takes: Array<Take> = [];
  let remaining = requested;
  for (const holding of ordered) {
    if (remaining === 0n) {
      break;
    }
    const take = holding.value < remaining ? holding.value : remaining;
    takes.push({ holding, take });
    remaining -= take;
  }
  const last = takes.at(-1);
  if (last === undefined || last.take >= oneDollar) {
    return takes;
  }
  const earlier = takes.slice(0, -1);
  let need = oneDollar - last.take;
  const spare = sum(earlier.map((entry) => entry.take - oneDollar));
  if (spare < need) {
    return earlier;
  }
  const lent = [...earlier];
  for (let index = lent.length - 1; index >= 0 && need > 0n; index -= 1) {
    const entry = lent[index];
    if (entry === undefined) {
      continue;
    }
    const room = entry.take - oneDollar;
    const give = room < need ? room : need;
    lent[index] = { holding: entry.holding, take: entry.take - give };
    need -= give;
  }
  return [...lent, { holding: last.holding, take: oneDollar }];
}

function rank(destination: number | undefined) {
  return (a: Holding, b: Holding) => {
    if (a.chainId === destination) {
      return -1;
    }
    if (b.chainId === destination) {
      return 1;
    }
    return a.value === b.value ? 0 : a.value > b.value ? -1 : 1;
  };
}

export function fundingOf(input: {
  balances: Array<Balance>;
  destination: number | undefined;
  gate: Gate;
  amount: string | undefined;
}): Funding {
  const { balances, destination, gate, amount } = input;
  const holdings = holdingsOf(balances);
  const total = sum(holdings.map((holding) => holding.value));
  const unread = balances.some((balance) => balance.amount === null);
  const pool = holdings
    .filter((holding) => holding.value >= oneDollar)
    .filter((holding) => gate.available || holding.chainId === destination)
    .toSorted(rank(destination));
  const movable = sum(pool.map((holding) => holding.value));
  const base = { total, movable, unread };

  if (amount === undefined) {
    return {
      ...base,
      moving: movable,
      requested: undefined,
      sources: pool.map((holding) => ({ chainId: holding.chainId, amount: undefined })),
      error: undefined,
    };
  }

  const requested = parseUsd(amount);
  const refuse = (error: string): Funding => ({
    ...base,
    moving: 0n,
    requested,
    sources: [],
    error,
  });
  if (requested === undefined) {
    return refuse("Enter an amount in dollars, like 2.50.");
  }
  if (requested < oneDollar) {
    return refuse("Withdraw at least $1.00.");
  }
  if (requested > movable) {
    return refuse(`That’s more than the ${usd(movable)} that can move.`);
  }
  const takes = allocate(pool, requested);
  return {
    ...base,
    moving: sum(takes.map((entry) => entry.take)),
    requested,
    sources: takes.map(({ holding, take }) => ({
      chainId: holding.chainId,
      amount: take === holding.value ? undefined : fromScaled(take, holding.decimals),
    })),
    error: undefined,
  };
}

export function staysNote(funding: Funding, gate: Gate): string | undefined {
  const stays = funding.total - funding.movable;
  if (!gate.available || stays <= 0n) {
    return undefined;
  }
  return `${usd(stays)} stays with the Agent. Herald moves only $1 or more from each place the Balance is held.`;
}

export function partNote(
  funding: Funding,
  destination: Chain | undefined,
  gate: Gate,
): string | undefined {
  if (gate.available || destination === undefined || funding.movable >= funding.total) {
    return undefined;
  }
  const later =
    gate.reason === comingSoon
      ? "Withdrawals that combine chains are coming soon."
      : "Withdrawals that combine chains are mainnet only.";
  return `${usd(funding.movable)} of ${usd(funding.total)} can move to ${destination.name}. ${later}`;
}

export function roundedNote(funding: Funding): string | undefined {
  if (
    funding.error !== undefined ||
    funding.requested === undefined ||
    funding.moving >= funding.requested
  ) {
    return undefined;
  }
  return `Herald moves ${usd(funding.moving)}, the closest amount it can, because it takes $1 or more from each place the Balance is held.`;
}

export type SetupNeed = "none" | "some" | "all";

export function setupNeed(chainIds: Array<number>, setups: Array<ChainSetup>): SetupNeed {
  const touched = new Set(chainIds);
  const missing = setups.some((setup) => touched.has(setup.chainId) && setup.status !== "set_up");
  if (!missing) {
    return "none";
  }
  return setups.every((setup) => setup.status !== "set_up") ? "all" : "some";
}

export function setupHint(need: SetupNeed): string | undefined {
  if (need === "none") {
    return undefined;
  }
  if (need === "all") {
    return "This is the Agent’s first Withdrawal, so your wallet asks for 3 extra signatures per chain to set it up. Herald pays the gas.";
  }
  return "Some chains in this Withdrawal need setup first, so your wallet asks for 3 extra signatures per chain. Herald pays the gas.";
}

export function swappable(chain: Chain): boolean {
  return chain.universalRouter !== undefined;
}

export function tokenChoiceFor(chain: Chain, choice: TokenChoice): TokenChoice {
  if (!swappable(chain)) {
    return "stable";
  }
  if (choice === "native") {
    return listedTokens(chain).length > 1 ? "native" : "stable";
  }
  return choice;
}

export function listedFor(chain: Chain, choice: TokenChoice): TokenMark | undefined {
  const [stable, native] = listedTokens(chain);
  if (choice === "native") {
    return native;
  }
  return choice === "stable" ? stable : undefined;
}

export type Recipient = { text: string; address: Address | undefined; error: string | undefined };

export function recipientOf(draft: Draft, fallback: string | undefined): Recipient {
  const text = (draft.recipient ?? fallback ?? "").trim();
  if (text === "") {
    return { text, address: undefined, error: "Enter the address to pay." };
  }
  if (!isAddress(text, { strict: false })) {
    return {
      text,
      address: undefined,
      error: "That isn’t an EVM address. It starts with 0x and has 40 more characters.",
    };
  }
  return { text, address: getAddress(text), error: undefined };
}

export function planOf(input: {
  funding: Funding;
  destination: number | undefined;
  token: TokenMark | undefined;
  recipient: Recipient;
}): WithdrawalPlan | undefined {
  const { funding, destination, token, recipient } = input;
  if (
    funding.sources.length === 0 ||
    funding.error !== undefined ||
    destination === undefined ||
    token === undefined ||
    recipient.address === undefined
  ) {
    return undefined;
  }
  return {
    sources: funding.sources,
    destination: { chainId: destination, token: token.address },
    recipient: recipient.address,
  };
}

export function isSwap(chain: Chain | undefined, token: TokenMark | undefined): boolean {
  if (!chain || !token) {
    return false;
  }
  return token.address.toLowerCase() !== chain.token.address.toLowerCase();
}
