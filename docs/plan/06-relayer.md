# Relayer

The Relayer carries out everything for Providers except Payments: creating Agents and their names, setting up Receiving Addresses, and Withdrawals. Only the platform runs it. It can't move funds on its own: every Withdrawal needs the Signer's Approval, and the Operator contract checks it ([03-contracts.md](./03-contracts.md)).

## What it does

| Task              | Details                                                                                                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agent creation    | Checks the name, computes the Receiving Address with the factory's `predict`, and stores the Agent. No transaction ([integrations/ens.md](./integrations/ens.md))                                                                 |
| Name lookup       | Answers `accepts()` with an Agent's Receiving Address and chains, from D1                                                                                                                                                         |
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

1. The Provider picks one Agent, the source chains, the destination chain and token, and the recipient.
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

## Limits

The platform pays every cost and has no revenue yet, so it limits what it sponsors. All limits are admin settings.

| Limit                    | Default                                                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Minimum per Transfer     | $1                                                                                                             |
| Withdrawals per Agent    | 10 per 24 hours                                                                                                |
| Transfers per Withdrawal | 1 per chain, so at most 5                                                                                      |
| Agents per Provider      | 3                                                                                                              |
| Agent creation           | Turnstile, plus rate limits per IP and per Signer ([integrations/cloudflare.md](./integrations/cloudflare.md)) |

## Keys

The Relayer has one EVM key. It's the Broadcaster on every Receiving Address, and it's fixed in the factory, so its address is the same on every chain. Its nonce on each chain lives in its own Durable Object, separate from the Facilitator's keys. The ENS gateway signs with a separate key that holds no funds.
