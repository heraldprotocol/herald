# `minPrice` is the output per whole input token

A `SWAP`'s signed `minPrice` is the least the recipient must receive, in the destination token's smallest units, for one whole input token. The Operator contract reads the input token's `decimals()` onchain and requires `ceil(amountIn × minPrice / 10^decimals)`. For 1 USDC to ETH, `minPrice` is the wei per USDC, for example `628345136893046` (0.000628 ETH per USDC), so the number in the Signer's wallet reads as a price.

The Relayer signs `floor(minimumAmount × 10^decimals / amountIn)` from the quote it shows the Provider, so the signed minimum never asks for more than the quote's own minimum.

## Considered Options

- **18-decimal fixed point (`amountIn × minPrice / 1e18`):** rejected. It works for every pair, but USDC to ETH comes out as about `6.28e26`, which no one can check in a wallet.
- **Output per smallest input unit, unscaled:** rejected. It reads as wei per micro-USDC, and a price below one unit, such as ETH to USDC, rounds to zero.
- **A signed `minOutput` instead of a price:** rejected. A Transfer after a bridge doesn't know its exact input in advance, so the Approval must fix a rate ([ADR-0003](./0003-one-approval-per-withdrawal-via-operator.md)).

## Consequences

- The Operator contract trusts `decimals()` of the signed input token, which is always the chain's stablecoin.
- The same stablecoin can have different decimals on different chains, so the rate means the same thing on each without the Relayer scaling it.
