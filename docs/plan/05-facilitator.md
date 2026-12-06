# Facilitator

The Facilitator checks and settles Buyers' Payments and pays their gas. It only handles Payments. Everything else is the Relayer's job ([06-relayer.md](./06-relayer.md)).

## Endpoints

Standard x402 facilitator API, built on the stock `@x402/core` facilitator and its `exact` and `upto` mechanisms (`@x402/evm` 2.31.0 or later, for Robinhood):

| Endpoint         | Auth    | What it does                                                 |
| ---------------- | ------- | ------------------------------------------------------------ |
| `GET /supported` | API key | Lists every network and scheme, mainnet and testnet together |
| `POST /verify`   | API key | Checks a Payment without sending it                          |
| `POST /settle`   | API key | Sends the Payment, pays the gas, records it                  |
| `GET /health`    | None    | Liveness                                                     |

The API key travels as `Authorization: Bearer <key>`. A missing or unknown key gets `401`. A Payment the rules below refuse gets a stock x402 answer with `isValid: false` or `success: false`, and `invalidReason` or `errorReason` set to `pay_to_not_a_receiving_address` or `unsupported_network`.

## Rules

- **Only for the key's own Provider.** The Facilitator settles a Payment only if its `payTo` is the Receiving Address of one of the Agents of the Provider that owns the API key. Nobody can use the platform's gas to settle Payments to other addresses.
- **Environment from the network ID.** Each Payment's network tells the Facilitator whether it's mainnet or testnet. The API key is the same for both.
- **Every settled Payment is recorded** in D1, with its Agent, chain, Buyer, amount and transaction hash. That is the dashboard's payment log.
- **Undeployed addresses are fine.** EIP-3009 and Permit2 transfers to an address with no code succeed, so Payments land before the Receiving Address is deployed on that chain.

## Chains

| Environment | Chain                                       | Token                                            |
| ----------- | ------------------------------------------- | ------------------------------------------------ |
| mainnet     | Base, Arbitrum, Arc, Monad                  | USDC                                             |
| mainnet     | Robinhood                                   | USDG (Paxos Global Dollar, 6 decimals, EIP-3009) |
| testnet     | Base Sepolia, Arbitrum Sepolia, Arc testnet | USDC (test)                                      |

## Gas

| Scheme  | How the Facilitator pays                                                      |
| ------- | ----------------------------------------------------------------------------- |
| `exact` | Submits the Buyer's EIP-3009 `transferWithAuthorization` from its own gas key |
| `upto`  | Submits the Permit2 transfer through x402's upto proxy from its gas key       |

| Chain          | Gas token | Notes                                                                                                                                                                                                                                                                                                                                                          |
| -------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base, Arbitrum | ETH       |                                                                                                                                                                                                                                                                                                                                                                |
| Robinhood      | ETH       | The sequencer silently drops screened transactions, and raising the fee doesn't move a transaction ahead. A settlement the RPC no longer knows 15 seconds after it was sent answers `success: false` with `errorReason: "transaction_dropped"` and its transaction, and records no Payment ([ADR-0021](../adr/0021-facilitator-fails-a-dropped-settlement.md)) |
| Arc            | USDC      | USDC is the native gas token. The minimum base fee is 20 gwei, and transactions below it are dropped silently                                                                                                                                                                                                                                                  |
| Monad          | MON       | Gas is charged on the gas limit, not on gas used. `GasKey` always sends with the chain's own estimate, never x402's fixed 300,000 limit for Permit2 settlements                                                                                                                                                                                                |

## Gas keys

One Durable Object per network holds that network's gas key and nonce, so concurrent Payments never collide. These keys belong to the Facilitator only. The Relayer has its own, so the two never fight over nonces, a leak of one doesn't expose the other, and their costs show up separately.
