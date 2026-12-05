# The Relayer picks a Withdrawal's sources

A Provider withdraws an amount of an Agent's Balance into one token on one chain. It doesn't say which chains the amount comes from: the Relayer picks them ([#47](https://github.com/heraldprotocol/herald/issues/47)). `POST /agents/:agentId/withdrawals` takes `{ chainId, token, recipient, amount? }`, where `amount` is a decimal string in the stablecoin's units with at most 6 decimals, such as `"2.50"`. Without `amount`, everything the Agent holds on the chain moves.

The Relayer reads the chain balances, picks the sources, and sets each Transfer's `maxAmount` from the part it takes there. Today a Withdrawal has one Transfer, on the destination chain, so `maxAmount` is the amount and a swap is quoted for it. The Relayer refuses an amount under the $1 minimum per Transfer (`below_minimum`) or above what the chains it can draw from hold (`amount_too_large`), and stores nothing.

Since cross-chain Withdrawals ([#16](https://github.com/heraldprotocol/herald/issues/16), [ADR-0020](./0020-bridges-checked-against-a-signed-minimum.md)), the same `amount` is drawn from the Agent's whole Balance on mainnet: the destination chain first, then other chains, each giving at least $1. Without `amount`, every chain holding at least $1 moves its whole balance.

## Considered Options

- **The Provider names an amount per source chain (`sources: [{ chainId, amount }]`):** rejected. The dashboard would have to repeat the $1 minimum per Transfer and the ordering rules, and it reads balances that can be stale by the time the Relayer builds. Since [#51](https://github.com/heraldprotocol/herald/issues/51) the Provider sees one Balance, so chains aren't its choice to make.
- **The dashboard splits the amount and the Relayer checks the split:** rejected. Two copies of one rule drift apart, and a refused split gives the Provider an error about chains it never picked.

## Consequences

- The $1 minimum per Transfer and the chain balances are read in one place, the Relayer, at build time.
- The dashboard's own split of an amount over chains is only a preview. What the Approval signs is what the Relayer built.
- The Operator contract still moves `min(maxAmount, balance)`, so a Transfer moves less than the amount if the chain's balance drops between the build and the run.
