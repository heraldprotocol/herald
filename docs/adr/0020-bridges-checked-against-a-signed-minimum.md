# A bridge is checked against a signed minimum output, and the final Transfer waits for the bridges

The Operator contract runs a `BRIDGE` only if Uniswap's Across deposit delivers enough. The route isn't part of the Approval, so without that check a Relayer whose key was taken could set the deposit's `outputAmount` close to zero, fill the deposit itself and keep the difference. The Approval stays the only thing that moves funds, as [ADR-0003](./0003-one-approval-per-withdrawal-via-operator.md) requires.

- **What the Operator contract checks.** The calldata is `depositV3` with an empty `message`, in its canonical layout of 13 words. The `depositor` (the refund address) and the `recipient` are the account. `destinationChainId` is the Withdrawal's destination chain and not the current chain. `inputToken` is the signed token. `outputToken` is the destination chain's stablecoin, from a table in the bytecode. `inputAmount` is at most `min(maxAmount, balance)`. `outputAmount` is at least `ceil(inputAmount × minPrice / 10^decimals)`, the same rule `SWAP` uses ([ADR-0012](./0012-min-price-per-whole-input-token.md)). The target is the chain's pinned Across SpokePool. The Operator contract pulls exactly `inputAmount`, approves the pool for it, calls it, resets the approval and sends anything left back to the account.
- **What the Relayer signs.** `minPrice` is the build quote's `minimumAmount` less 1%, per whole input token. A fresh quote at run time may be up to 1% worse and still run. A worse one fails estimation with `BelowMinPrice` and retries until the deadline, so the funds stay on the source chain.
- **When the final Transfer runs.** The Relayer runs every `BRIDGE` at once and asks Across's `/api/deposit/status` about each deposit. It runs the final `TRANSFER` or `SWAP` once every bridge has filled or been refunded, or 3 minutes before the deadline. A bridge that hasn't started by then fails and its funds stay on the source chain. A bridge that fills later stays at the Agent's Receiving Address on the destination chain. The Relayer keeps following it for 8 hours after the deadline, so it shows `Delivered` or `Refunded`. The Withdrawal records how many Transfers were delivered when it ended, and the dashboard shows `Completed (n/m)` from that count.

## Considered Options

- **Trust the route, since a bridge always delivers to the Agent's own address:** rejected. The recipient check alone doesn't protect the amount: a deposit with a near-zero `outputAmount` still delivers to the Agent, and whoever fills it keeps the rest.
- **Sign the exact bridge output:** rejected. The Relayer quotes again at run time, after the Approval, and Across fees move with gas prices, so an exact output would fail on any change.
- **Check only the deposit's `recipient` and `depositor`, and cap `fillDeadline` in the Operator contract:** not needed. The SpokePool already refuses a `fillDeadline` more than its `fillDeadlineBuffer` (6 hours on every chain here) ahead, so a deposit can't lock funds for longer before Across refunds the account.
- **Mark a late fill `Delivered` and count it in `Completed`:** rejected. The Withdrawal would read `Completed` when the recipient got less than the bridged part.

## Consequences

- The Operator contract pins five SpokePools and five stablecoins in its bytecode, keyed by chain ID: Base, Arbitrum, Arc, Robinhood and Monad. No testnet has one, so a `BRIDGE` there reverts `UnpinnedTarget`, and the Relayer draws only from the destination chain on testnet.
- The final Transfer's `maxAmount` is the destination chain's part plus each bridge's quoted output. If a bridge is late or refunded, the final Transfer can take part of what the Agent holds on the destination chain beyond its own part, up to `maxAmount`. The recipient never gets more than the amount asked for.
- A route to a new bridge, or a deposit format other than `depositV3`, needs a new Operator version.
