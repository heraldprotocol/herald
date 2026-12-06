export type Holding = { chainId: number; value: bigint };

export type Take = { chainId: number; take: bigint };

export function pickSources({
  holdings,
  destinationChainId,
  requested,
  minimum,
}: {
  holdings: ReadonlyArray<Holding>;
  destinationChainId: number;
  requested: bigint;
  minimum: bigint;
}): Array<Take> {
  const pool = holdings
    .filter((holding) => holding.value >= minimum)
    .toSorted(rank(destinationChainId));
  const preferred = combine(pool, requested, minimum);
  if (sum(preferred) === requested) {
    return preferred;
  }
  const whole = pool.find((holding) => holding.value >= requested);
  if (whole) {
    return [{ chainId: whole.chainId, take: requested }];
  }
  const largest = combine(pool.toSorted(rank(undefined)), requested, minimum);
  return sum(largest) === requested ? largest : preferred;
}

export function rankSources<Ranked extends Holding>(
  holdings: ReadonlyArray<Ranked>,
  destinationChainId: number | undefined,
): Array<Ranked> {
  return holdings.toSorted(rank(destinationChainId));
}

function sum(takes: ReadonlyArray<Take>): bigint {
  return takes.reduce((total, entry) => total + entry.take, 0n);
}

function combine(ordered: ReadonlyArray<Holding>, requested: bigint, minimum: bigint): Array<Take> {
  const takes: Array<Take> = [];
  let remaining = requested;
  for (const holding of ordered) {
    if (remaining === 0n) {
      break;
    }
    const take = holding.value < remaining ? holding.value : remaining;
    takes.push({ chainId: holding.chainId, take });
    remaining -= take;
  }
  const last = takes.at(-1);
  if (last === undefined || last.take >= minimum) {
    return takes;
  }
  const earlier = takes.slice(0, -1);
  let need = minimum - last.take;
  const spare = earlier.reduce((total, entry) => total + entry.take - minimum, 0n);
  if (spare < need) {
    return earlier;
  }
  const lent = [...earlier];
  for (let index = lent.length - 1; index >= 0 && need > 0n; index -= 1) {
    const entry = lent[index];
    if (entry === undefined) {
      continue;
    }
    const room = entry.take - minimum;
    const give = room < need ? room : need;
    lent[index] = { chainId: entry.chainId, take: entry.take - give };
    need -= give;
  }
  return [...lent, { chainId: last.chainId, take: minimum }];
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
