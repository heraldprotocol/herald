# Relayer

The Relayer carries out everything for Providers except Payments: creating Agents and their names, setting up Receiving Addresses, and Withdrawals. Only the platform runs it. It can't move funds on its own: every Withdrawal needs the Signer's Approval, and the Operator contract checks it ([03-contracts.md](./03-contracts.md)).

## What it does

| Task              | Details                                                                                                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agent creation    | Checks the name, computes the Receiving Address with the factory's `predict`, and stores the Agent. No transaction ([integrations/ens.md](./integrations/ens.md))                                                                 |
| Name lookup       | Answers `accepts()` with an Agent's Receiving Address and chains per Environment, from D1, at the public `GET /names/<name>`                                                                                                      |
| ENS gateway       | Answers CCIP-Read lookups for `<name>.xhrld.eth` from D1 and signs each answer ([integrations/ens.md](./integrations/ens.md#how-agent-names-resolve))                                                                             |
| Account setup     | Deploys the account through the factory on a chain's first use, then submits the Signer's 3 setup meta-transactions as Broadcaster ([02-accounts-signers.md](./02-accounts-signers.md#setting-up-a-receiving-address-on-a-chain)) |
| Quotes and routes | Gets Uniswap Trading API quotes for every Transfer and shows the expected output                                                                                                                                                  |
| Withdrawals       | Builds the Withdrawal for the Signer to approve, then calls the Operator contract's `run` on each chain with that chain's route                                                                                                   |
| Tracking          | Follows each bridge until it fills or is refunded, then runs the final Transfer on the destination chain                                                                                                                          |
| Paying            | Gas for deploys, setup and every Transfer                                                                                                                                                                                         |

## Routing

Every route comes from the [Uniswap Trading API](./integrations/uniswap.md).

| Transfer                                             | Kind       | Trading API route                                                                |
| ---------------------------------------------------- | ---------- | -------------------------------------------------------------------------------- |
| Destination chain, stablecoin to the same stablecoin | `TRANSFER` | None, a direct transfer                                                          |
| Destination chain, stablecoin to another token       | `SWAP`     | `CLASSIC` with `swapSource: UNIVERSAL_ROUTER`, output to the recipient           |
| Any other source chain                               | `BRIDGE`   | `BRIDGE` to the Agent's own address on the destination chain (Across underneath) |

A Withdrawal always has the same shape: bridges from the other chains into the Agent's address on the destination chain, then one final `TRANSFER` or `SWAP` there. A source chain whose stablecoin isn't bridged as one asset, for example USDG on Robinhood to USDC on Base, may come back as a `CHAINED` route. Its exact shape is pinned in the first spike.

The dashboard shows the expected output and the fees, for example "≈ 0.000312 ETH after fees".

## Withdrawal lifecycle

1. The Provider picks one Agent, an amount of its Balance, the destination chain and token, and the recipient. The sources are the destination chain first, then other chains, each giving at least $1.
2. The Relayer gets quotes and builds the Withdrawal, with `maxAmount` per chain and a `minPrice` for the final swap. Status: `Awaiting approval`.
3. Chains not set up yet are deployed and set up first ([02-accounts-signers.md](./02-accounts-signers.md#setting-up-a-receiving-address-on-a-chain)).
4. The Signer signs the Approval. Status: `Processing (0/m)`.
5. The Relayer runs every `BRIDGE` Transfer in parallel, then waits for the bridges to fill.
6. When every bridge has filled, or the 30-minute deadline is close, the Relayer gets a fresh quote for what has arrived and runs the final Transfer on the destination chain. The signed `minPrice` still applies.
7. Anything that arrives after the final Transfer stays as stablecoin at the Agent's Receiving Address on the destination chain, and the Provider can withdraw it later.

### Statuses

| Withdrawal          | Meaning                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `Awaiting approval` | Built, waiting for the Signer                                                                                            |
| `Processing (n/m)`  | Approved. `n` of `m` Transfers have ended                                                                                |
| `Completed`         | Every Transfer was delivered, and the recipient got the output                                                           |
| `Completed (n/m)`   | The final Transfer ran, but some bridges arrived late or were refunded. Their funds are at the Agent's Receiving Address |
| `Failed`            | Nothing reached the recipient. The funds are still at the Agent's Receiving Addresses                                    |
| `Expired`           | Never approved in time                                                                                                   |

| Transfer    | Meaning                                                                                                                     |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| `Pending`   | Waiting to start                                                                                                            |
| `Submitted` | Sent on its chain                                                                                                           |
| `Bridging`  | Deposited, waiting for the fill on the destination chain                                                                    |
| `Delivered` | The funds arrived: at the Agent's address on the destination chain for a bridge, or at the recipient for the final Transfer |
| `Refunded`  | The bridge returned the funds to the Agent's Receiving Address on the source chain                                          |
| `Failed`    | Didn't happen. The funds are still at the Receiving Address                                                                 |

Transfers are independent. Making them all succeed or fail together is impossible across chains. If a Transfer fails, the Relayer retries it until the deadline.

### Direct Withdrawals

A Withdrawal of a chain's stablecoin to the same stablecoin on that chain is one `TRANSFER` ([#14](https://github.com/heraldprotocol/herald/issues/14)). Any other token on the same chain is one `SWAP` (see [Same-chain swaps](#same-chain-swaps)). Bridges come later.

- `GET /agents/:agentId/balances` reads the stablecoin balance of the Receiving Address on every enabled chain. A chain it can't read shows `null`.
- `POST /agents/:agentId/withdrawals` takes the chain, token and recipient. The Receiving Address must be set up on that chain. `maxAmount` is the whole balance at build time, and anything that arrives later stays with the Agent. The nonce is the Withdrawal's ID as a 128-bit integer.
- `POST /agents/:agentId/withdrawals/:id/approval` takes the signature. The Relayer checks it recovers to the Signer over the stored Withdrawal before it stores it, so the browser can't send different fields with it.
- One `WithdrawalRun` Durable Object per Withdrawal, named by its ID, drives the lifecycle with alarms. D1 holds the state; the Durable Object only decides when to look again. It wakes at the deadline to mark an unapproved Withdrawal `Expired`, and right after the Approval to start. Each wake does one step: estimate and send `run`, or read the receipt. A Transfer that fails shows `Failed` and is retried with a backoff from 2 seconds to 1 minute until the deadline. The Withdrawal is `Failed` once the deadline passes without a delivery, or 2 minutes after it if a sent `run` never confirms.
- The 24-hour limit counts every Withdrawal built in the last 24 hours except expired ones.

### Same-chain swaps

When the token in `POST /agents/:agentId/withdrawals` isn't the chain's stablecoin, the Relayer builds one `SWAP` ([#15](https://github.com/heraldprotocol/herald/issues/15)). `0x0` means the chain's native token, and any other address must be an ERC-20 on that chain.

- The chain must have a pinned Universal Router in `@hrld/core/environments`, the same table as the Operator contract. Otherwise the Relayer answers `400 swap_unavailable` without quoting. On testnet, only Base Sepolia has one.
- The Relayer reads the token's `decimals()` and `symbol()` from the chain. An address that answers neither is `422 unknown_token`.
- After the $1 minimum check, it asks the Trading API for a `human_mediated` quote of the whole balance: `swapSource: UNIVERSAL_ROUTER`, swapper the Receiving Address, recipient the Withdrawal's recipient, slippage 0.5%. `minPrice` is the quote's `minimumAmount` per whole stablecoin ([ADR-0012](../adr/0012-min-price-per-whole-input-token.md)). The quote's expected output, the destination token's symbol and decimals, and the minimum output the Operator contract will require are stored and returned with the Withdrawal, so the dashboard shows them before the Approval.
- `POST /agents/:agentId/withdrawals/quote` takes the same body and returns the same quote fields, per Transfer and for the destination token, without storing a Withdrawal or counting toward the 24-hour limit ([#48](https://github.com/heraldprotocol/herald/issues/48)). It refuses what the build refuses, except the 24-hour limit and `not_set_up`: a chain that isn't set up yet can be quoted. A burst rate limit of 30 quotes a minute per Signer answers `429 rate_limited`. The dashboard's Withdraw form calls it, debounced, to show the expected output of a swap while the Provider edits.
- Trading API failures map to `422 no_route`, `422 amount_too_small`, `503 quote_rate_limited` and `502 quote_failed`. A quote that isn't `CLASSIC` counts as no route.
- When it runs the `SWAP`, the Relayer reads the balance again, gets a fresh `autonomous` quote for `min(maxAmount, balance)`, calls `/swap`, and sends `run` with `abi.encode(to, data)` as the route. A `/swap` transaction that asks for native value is refused, because the Operator contract sends none. A quote failure counts as a failed attempt and is retried like a failed `run`. A swap that would pay less than the signed `minPrice` fails estimation with `BelowMinPrice`, which the Relayer decodes from the revert data and shows as the Transfer's error, then retries until the deadline.
- `UNISWAP_API_KEY` is a Relayer secret, never sent to the browser.

## Limits

The platform pays every cost and has no revenue yet, so it limits what it sponsors. All limits are admin settings.

| Limit                    | Default                                                                                        |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| Minimum per Transfer     | $1                                                                                             |
| Withdrawals per Agent    | 10 per 24 hours                                                                                |
| Transfers per Withdrawal | 1 per chain, so at most 5                                                                      |
| Agents per Provider      | 3                                                                                              |
| Agent creation           | Rate limits per IP and per Signer ([integrations/cloudflare.md](./integrations/cloudflare.md)) |
| Sign-ups per IP          | 5 new Providers per day, behind a rate limit per IP                                            |
| Withdrawal quotes        | 30 per minute per Signer, a rate limit                                                         |

## Keys

The Relayer has one EVM key. It's the Broadcaster on every Receiving Address, and it's fixed in the factory, so its address is the same on every chain. Its nonce on each chain lives in its own Durable Object, separate from the Facilitator's keys. The ENS gateway signs with a separate key that holds no funds.
