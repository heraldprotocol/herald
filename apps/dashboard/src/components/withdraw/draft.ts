import type { Chain, Environment } from "@hrld/core/environments";
import { pickSources, rankSources } from "@hrld/core/withdrawals";
import { formatUnits, getAddress, isAddress } from "viem";
import type { Address } from "viem";
import { fromScaled, oneDollar, parseUsd, scale, toScaled, usd } from "@/components/withdraw/money";
import { comingSoon, fixtureMode, flags } from "@/lib/flags";
import { listedTokens } from "@/lib/marks";
import type { TokenMark } from "@/lib/marks";
import type { Balance, WithdrawalPlan } from "@/lib/relayer";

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
    available: flags.crossChain && (environment === "mainnet" || fixtureMode),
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

export type Funding = {
  total: bigint;
  movable: bigint;
  moving: bigint;
  requested: bigint | undefined;
  sources: Array<{ chainId: number; amount: bigint | undefined }>;
  unread: boolean;
  capped: boolean;
  error: string | undefined;
};

export function fundingOf(input: {
  balances: Array<Balance>;
  destination: Chain | undefined;
  gate: Gate;
  amount: string | undefined;
}): Funding {
  const { balances, destination, gate, amount } = input;
  const holdings = holdingsOf(balances);
  const total = sum(holdings.map((holding) => holding.value));
  const unread = balances.some((balance) => balance.amount === null);
  const sendable = holdings.filter((holding) => holding.value >= oneDollar);
  const pool = sendable.filter(
    (holding) => gate.available || holding.chainId === destination?.chainId,
  );
  const ranked = rankSources(pool, destination?.chainId);
  const movable = sum(pool.map((holding) => holding.value));
  const limited = !gate.available && sum(sendable.map((holding) => holding.value)) > movable;
  const base = { total, movable, unread };

  if (amount === undefined) {
    return {
      ...base,
      moving: movable,
      requested: undefined,
      sources: ranked.map((holding) => ({ chainId: holding.chainId, amount: undefined })),
      capped: limited,
      error: undefined,
    };
  }

  const requested = parseUsd(amount);
  const refuse = (error: string, capped = false): Funding => ({
    ...base,
    moving: 0n,
    requested,
    sources: [],
    capped,
    error,
  });
  if (requested === undefined) {
    return refuse("Enter an amount in dollars, like 2.50.");
  }
  if (requested < oneDollar) {
    return refuse("Withdraw at least $1.00.");
  }
  if (requested > movable) {
    return limited
      ? refuse(capLine(movable, destination), true)
      : refuse(`Up to ${usd(movable)} can move.`);
  }
  const takes = pickSources({
    holdings: pool,
    destinationChainId: destination?.chainId ?? 0,
    requested,
    minimum: oneDollar,
  }).flatMap(({ chainId, take }) => {
    const holding = pool.find((candidate) => candidate.chainId === chainId);
    return holding ? [{ holding, take }] : [];
  });
  return {
    ...base,
    moving: sum(takes.map((entry) => entry.take)),
    requested,
    sources: takes.map(({ holding, take }) => ({
      chainId: holding.chainId,
      amount: take === holding.value ? undefined : fromScaled(take, holding.decimals),
    })),
    capped: false,
    error: undefined,
  };
}

export function capLine(movable: bigint, destination: Chain | undefined): string {
  const name = destination?.name ?? "this chain";
  return movable < oneDollar
    ? `Less than $1 can go to ${name} for now.`
    : `Up to ${usd(movable)} can go to ${name} for now.`;
}

export function staysNote(funding: Funding, gate: Gate): string | undefined {
  const stays = funding.total - funding.movable;
  if (!gate.available || stays <= 0n) {
    return undefined;
  }
  return `${usd(stays)} stays with the Agent. Parts under $1 can’t move.`;
}

export function roundedNote(funding: Funding): string | undefined {
  if (
    funding.error !== undefined ||
    funding.requested === undefined ||
    funding.moving >= funding.requested
  ) {
    return undefined;
  }
  return `Herald moves ${usd(funding.moving)}, since each part must be at least $1.`;
}

export const setupNote = "Setting up a new chain takes 3 extra signatures.";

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
      error: "That isn’t an EVM address. It’s 0x and 40 hex characters.",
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
    amount: funding.requested === undefined ? undefined : formatUnits(funding.requested, scale),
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
