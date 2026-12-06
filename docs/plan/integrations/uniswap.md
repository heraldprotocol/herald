# Uniswap

The platform uses the [Uniswap Trading API](https://developers.uniswap.org/docs/trading/swapping-api/getting-started) for every Withdrawal route: same-chain swaps, and cross-chain bridges, which Uniswap runs through Across. No v4 hooks.

Research date: early December 2026, from the live OpenAPI spec (`https://trade-api.gateway.uniswap.org/v1/api.json`), the docs and onchain reads. Live quotes were recorded on 2026-12-04: see [Recorded routes](#recorded-routes).

## Trading API

- Base URL `https://trade-api.gateway.uniswap.org/v1`. Every request needs an `x-api-key`. Keys are free from the Developer Platform. The default limit is 6 requests per second.
- Endpoints used: `/quote`, `/swap`, and `/plan` for `CHAINED` routes.
- Routing types used: `CLASSIC` (same-chain swap), `BRIDGE` (same asset, across chains) and `CHAINED` (several steps, for example a swap then a bridge).
- **Chains:** Base, Arbitrum, Arc, Robinhood and Monad are all supported. Robinhood and Monad quote same-chain USDC (USDG) swaps at $1 and $5. Arc's same-chain liquidity is unmeasured, because its native token is USDC.
- **Testnets:** only Unichain Sepolia, Base Sepolia and Sepolia. Arbitrum Sepolia and Arc testnet can't be quoted at all. There's no cross-chain testnet. **Base Sepolia has no usable route either** (see [Base Sepolia](#base-sepolia)).
- The client pins `x-universal-router-version: 2.1.2`, which is deployed on every chain here, and sends `X-Agent-Info` on every call. Its `decision_origin` is a required setting: `human_mediated` for the quote a Provider approves, `autonomous` for the Relayer's later quotes after a bridge lands.

## Cross-chain routes

- The bridge underneath is Across.
- **Send `x-chained-actions-enabled` on `/quote` and `/plan`.** It's undocumented, but Uniswap's own web app sends it. A plain `BRIDGE` quote also came back without it on 2026-12-04, but `CHAINED` routes need it.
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
- §2.1: end users must accept Uniswap's terms, or terms of ours that protect as much. The dashboard's review of a `SWAP` links the Uniswap Labs Terms of Service and keeps Approve disabled until the Provider ticks that it accepts them, next to "Powered by Uniswap Labs".
- **Fees:** the API is free. `integratorFees` can add a platform fee later: up to 4 recipients, at most 500 bips in total, exact-input only. There's no platform fee for the hackathon.

## Prizes

- ETHGlobal Cannes 2026: "Best Uniswap API Integration", $10k. It required a valid Developer Platform API key used for core features. Every Withdrawal route here comes from the Trading API.
- Check this event's prize page when it's published.

## Agent tooling

[Uniswap/uniswap-ai](https://github.com/Uniswap/uniswap-ai) has coding-agent skills, installed with `npx skills add Uniswap/uniswap-ai`, for example `swap-integration`. They're build-time guides, not a runtime service.

## Recorded routes

The Trading API client in `@hrld/core/trading-api` was built against responses recorded on 2026-12-04. They're committed as test fixtures in `packages/core/tests/fixtures/trading-api/`, with no API key in them. To re-record, run `UNISWAP_API_KEY=… vpx tools/trading-api/record.ts`, or add a name filter such as `bridge-base-arbitrum` to re-record only the fixtures whose names contain it. `swap-bridge-base-arbitrum-usdc.json` was recorded that way for the `BRIDGE` fork test, with the swapper as its own recipient, as a Withdrawal bridges. The script refuses to write a fixture that contains the key. The fixtures cover the issue's four routes plus a `CHAINED` route and the error cases. The other rows below, the $1 bridges, and the Base, Arc and Monad SpokePools come from manual `curl` probes on the same day.

| Route                                                                                              | Routing                 | $1        | $5  |
| -------------------------------------------------------------------------------------------------- | ----------------------- | --------- | --- |
| USDC to ETH on Base, `swapSource: UNIVERSAL_ROUTER`                                                | `CLASSIC`               | Yes       | Yes |
| USDC Arbitrum to USDC Base, recipient not the swapper                                              | `BRIDGE`                | Yes       | Yes |
| USDG Robinhood to USDC Base                                                                        | `BRIDGE`, not `CHAINED` | Yes       | Yes |
| USDC Arbitrum to ETH Base                                                                          | `CHAINED`               | Not tried | Yes |
| USDC Base to USDC Arbitrum                                                                         | `BRIDGE`                | Yes       | Yes |
| USDC Arc, Monad to USDC Base                                                                       | `BRIDGE`                | Yes       | Yes |
| USDC to native on Arbitrum, USDG to ETH on Robinhood, USDC to MON on Monad, all `UNIVERSAL_ROUTER` | `CLASSIC`               | Yes       | Yes |
| USDC to ETH on Base Sepolia                                                                        | None                    | No        | No  |

A 1-unit amount (0.000001 USDC) gets `404 QuoteAmountTooLowError`. A pair with no liquid pool gets `404 NoRouteFoundError`.

### Universal Router 2.1.2

From `/supported_chains`:

| Chain        | Universal Router 2.1.2                       |
| ------------ | -------------------------------------------- |
| Base         | `0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40` |
| Arbitrum     | `0x2d01411773c8C24805306E89A41F7855C3c4Fe65` |
| Arc          | `0x8702463e73f74d0b6765aBceb314Ef07aCb92650` |
| Robinhood    | `0x204FAca1764B154221e35c0d20aBb3c525710498` |
| Monad        | `0xa6CE4F10d83dBdDAc17E68e1837ca9cE6a1b596e` |
| Base Sepolia | `0x8702463e73f74d0b6765aBceb314Ef07aCb92650` |

### `UNIVERSAL_ROUTER` calldata

Send `swapSource: "UNIVERSAL_ROUTER"` on `/swap` as well as on `/quote`. Without it on `/swap`, the same quote returns calldata whose swap has `payerIsUser = true` and pulls the exact amount from the swapper through Permit2 (seen on a V3 route). With it, the input amount is the Universal Router's `CONTRACT_BALANCE` sentinel (2^255) and `payerIsUser = false`, so the router swaps whatever it holds. In this mode the `/quote` response has `permitData: null`, and the `/swap` transaction has no `from`. The client sends `swapSource` on `/swap` whenever the quote was asked for with it.

### Bridge targets

Every `BRIDGE` came back with `provider: ACROSS` (the client calls this field `bridge`, because Provider is a Party in the glossary). The quote's `approvalSpender` and the `/swap` transaction's `to` are the same address, the Across SpokePool of the source chain. Each matches Across's [`deployed-addresses.json`](https://github.com/across-protocol/contracts/blob/master/broadcast/deployed-addresses.json):

| Chain     | Across SpokePool                             |
| --------- | -------------------------------------------- |
| Base      | `0x09aea4b2242abC8bb4BB78D537A67a245A7bEC64` |
| Arbitrum  | `0xe35e9842fceaCA96570B734083f4a58e8F7C5f2A` |
| Arc       | `0x9b4A302A548c7e313c2b74C461db7b84d3074A84` |
| Robinhood | `0xD29C85F15DF544bA632C9E25829fd29d767d7978` |
| Monad     | `0xd2ecb3afe598b746F8123CaE365a598DA831A449` |

### Deposit format

`/swap` on a `BRIDGE` quote returns a call to `depositV3`, selector `0x7b939232`, with `value` 0 for an ERC-20 input:

```solidity
depositV3(
  address depositor,          // the quote's swapper; refunded if the deposit expires
  address recipient,          // the quote's recipient on the destination chain
  address inputToken,         // source-chain token, pulled from msg.sender
  address outputToken,        // destination-chain token
  uint256 inputAmount,        // exactly the quoted input
  uint256 outputAmount,       // the quote's output.amount (equal to minimumAmount)
  uint256 destinationChainId,
  address exclusiveRelayer,
  uint32 quoteTimestamp,
  uint32 fillDeadline,        // quoteTimestamp + 7200 in both recordings
  uint32 exclusivityParameter,// 3, an offset in seconds
  bytes message               // empty
)
```

The calldata is 429 bytes: the selector, 13 words of arguments, then 9 bytes `0x1dc0de0041940ec621`, Across's integrator tag, which the SpokePool doesn't decode. Every recording has it.

Decoded from the Arbitrum-to-Base recording (swapper `0x1111…`, recipient `0x2222…`): depositor `0x1111…`, recipient `0x2222…`, USDC Arbitrum in, USDC Base out, 5000000 in, 4996746 out, destination 8453. Across's [`SpokePool._depositV3`](https://github.com/across-protocol/contracts/blob/master/contracts/spoke-pools/SpokePool.sol) pulls `inputAmount` from `msg.sender` with `safeTransferFrom`, and an expired deposit refunds `depositor`. So the Operator contract can hold the tokens and call the SpokePool itself. Its `BRIDGE` check reads `depositor` (the refund address) and `recipient` (both must be the account), `destinationChainId`, `inputToken` and `inputAmount` from these fixed offsets.

### `CHAINED`

A cross-chain route that changes token (USDC Arbitrum to ETH Base) comes back `CHAINED`, with steps `APPROVAL_TXN`, `APPROVAL_PERMIT`, `CLASSIC`, `BRIDGE`. Step 1 is a Permit2 signature, which a Bloxchain account can't give. Withdrawals therefore `BRIDGE` the stablecoin, then `SWAP` on the destination chain. `/plan` checks the swapper's balance and answers `400 InputValidationError: Insufficient balance` for an empty wallet. The recording uses a funded public Arbitrum address as the swapper, and nothing was signed or sent.

### Base Sepolia

On 2026-12-04 Base Sepolia had no route for USDC to ETH or WETH, or back, at $0.10, $1 or $5:

- `swapSource: UNIVERSAL_ROUTER`: `422 UnprocessableEntity`, "no balance-swap route available for this pair", for every protocol set, V2, V3 or V4 alone.
- Wallet mode: `404 UpstreamTimeoutError` on every retry, and `404 NoRouteFoundError` with V2 only.

Scenario 2 (USDC to ETH on Base Sepolia) has no route until that changes. Re-run the recorder before step 6.

Checked again on 2026-12-05 for [#15](https://github.com/heraldprotocol/herald/issues/15), with the same results: `422` "no balance-swap route available for this pair" for USDC to ETH and to WETH at $1 and $5 with `UNIVERSAL_ROUTER`, and `404 UpstreamTimeoutError` in wallet mode for every protocol set. Base mainnet quoted USDC to ETH in the same minute.

### Errors

The client returns `better-result` Results. It maps responses to tagged errors:

| Response                                                                                     | Error                                                                 |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `/quote` `404 NoRouteFoundError`, or `/quote` `422`                                          | `NoRouteError`                                                        |
| `/quote` `404 QuoteAmountTooLowError`                                                        | `AmountTooSmallError`                                                 |
| `429` on any endpoint                                                                        | `TradingApiRateLimitedError`                                          |
| Any other status, a network failure, or a body that doesn't parse (including empty calldata) | `TradingApiError`, with status, `errorCode`, `detail` and `requestId` |

`404 UpstreamTimeoutError` is a `TradingApiError`. The API says it may succeed on retry. A reply whose body isn't JSON keeps its status, so a gateway `429` is still `TradingApiRateLimitedError`.
