# Uniswap

The platform uses the [Uniswap Trading API](https://developers.uniswap.org/docs/trading/swapping-api/getting-started) for every Withdrawal route: same-chain swaps, and cross-chain bridges, which Uniswap runs through Across. No v4 hooks.

Research date: early December 2026, from the live OpenAPI spec (`https://trade-api.gateway.uniswap.org/v1/api.json`), the docs and onchain reads. No live quotes yet, because quotes need a key.

## Trading API

- Base URL `https://trade-api.gateway.uniswap.org/v1`. Every request needs an `x-api-key`. Keys are free from the Developer Platform. The default limit is 6 requests per second.
- Endpoints used: `/quote`, `/swap`, and `/plan` for `CHAINED` routes.
- Routing types used: `CLASSIC` (same-chain swap), `BRIDGE` (same asset, across chains) and `CHAINED` (several steps, for example a swap then a bridge).
- **Chains:** Base, Arbitrum, Arc (Universal Router 2.1.2 at `0x8702463e73f74d0b6765aBceb314Ef07aCb92650`), Robinhood and Monad are all supported. Liquidity on Arc, Robinhood and Monad is unverified.
- **Testnets:** only Unichain Sepolia, Base Sepolia and Sepolia. Arbitrum Sepolia and Arc testnet can't be quoted at all. There's no cross-chain testnet.
- Set the `x-universal-router-version` header explicitly. Send `X-Agent-Info` to tag agent traffic.

## Cross-chain routes

- The bridge underneath is Across.
- **Send `x-chained-actions-enabled` on `/quote` and `/plan`.** It's undocumented, but Uniswap's own web app sends it, and cross-chain quotes reportedly return 404 without it.
- Cross-chain routes are **exact-input only**.
- `CHAINED` plans run one step at a time. A step's transaction only exists once the previous step has finished.
- `recipient` sets where the output goes, if it isn't the swapper. Withdrawals always bridge to the Agent's own address on the destination chain ([03-contracts.md](../03-contracts.md)).
- Expired Across deposits refund the depositor, so the deposit's depositor must be the Receiving Address.

## Swapping from a contract that can't sign

Bloxchain accounts can't sign Permit2 messages (they have no ERC-1271). The Operator contract does the swapping, using **`swapSource: "UNIVERSAL_ROUTER"`**:

- The caller sends the input token into the Universal Router and calls the returned calldata in the same transaction. No approval and no signature are needed.
- Limits: exact-input, same chain only, AMM routes only. `slippageTolerance` is required.

Other ways that exist but aren't used:

- **An onchain Permit2 allowance** (`Permit2.approve`, with no signature). `/swap` then needs no `permitData`.
- **The no-Permit2 proxy flow** (`x-permit2-disabled: true`). The swapper approves the proxy and calls `SwapProxy.execute`. The current proxy `0x0000000085E102724e78eCd2F45DC9cA239Affad` has code on all five mainnets and Arc testnet, but **not on Base Sepolia or Arbitrum Sepolia**. The SDK still points most chains at the legacy proxy `0x02E5be68…b2a9`.

UniswapX needs a signature, so it's unavailable to contract swappers. Withdrawals of a few dollars route through AMM pools anyway.

## Terms that matter

- §4.2: the API key may not be embedded in open-source projects. Keep it server-side and out of the repo.
- §2.5: show "Powered by Uniswap Labs".
- §2.6: never modify the API's calldata. The Operator contract forwards `to`, `data` and `value` unchanged, and checks the result instead.
- §2.1: end users must accept Uniswap's terms, or terms of ours that protect as much.
- **Fees:** the API is free. `integratorFees` can add a platform fee later: up to 4 recipients, at most 500 bips in total, exact-input only. There's no platform fee for the hackathon.

## Prizes

- ETHGlobal Cannes 2026: "Best Uniswap API Integration", $10k. It required a valid Developer Platform API key used for core features. Every Withdrawal route here comes from the Trading API.
- Check this event's prize page when it's published.

## Agent tooling

[Uniswap/uniswap-ai](https://github.com/Uniswap/uniswap-ai) has coding-agent skills, installed with `npx skills add Uniswap/uniswap-ai`, for example `swap-integration`. They're build-time guides, not a runtime service.
