# Index

Plan for the ETHGlobal **Agentic Markets** async hackathon (December 3 to 10): a platform that helps API Providers reach Buyers on any chain, without managing a wallet per chain.

A Provider signs up with its EVM wallet and creates an Agent, for example `agent001.xhrld.eth`. The Agent gets one Receiving Address, the same on every chain. It's a Bloxchain smart account that the Provider's wallet controls, and its address is known before anything is deployed. The Provider adds one SDK call, `accepts()`, to its stock x402 server. Buyers and their agents keep their stock x402 clients and pay on their own chain. Later the Provider withdraws everything into the chain and token it wants, with one signature, through the Uniswap Trading API. The platform pays all gas.

**Goal, in order:** an ETHGlobal finalist prize, then the Uniswap, ENS and ParticleCS/Bloxchain prizes. The event's prize rules aren't published yet, so this is a plan, not a build log.

## Read in this order

| File                                               | What it covers                                                                                             |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [GLOSSARY.md](../../GLOSSARY.md)                   | The terms every other file uses. Read it first.                                                            |
| [01-product.md](./01-product.md)                   | Problem, who it's for, the main flows and the Withdrawal scenarios                                         |
| [02-accounts-signers.md](./02-accounts-signers.md) | The Signer, signup, Agents and Agent names, setting up a Receiving Address, the Approval                   |
| [03-contracts.md](./03-contracts.md)               | Our contracts: the account factory, the account setup on each chain, the Operator contract, security rules |
| [04-sdk.md](./04-sdk.md)                           | `@hrld/x402`: `accepts()`, `createFacilitator()`, schemes, Environments                                    |
| [05-facilitator.md](./05-facilitator.md)           | Settling Payments: chains, schemes, gas, the payment log                                                   |
| [06-relayer.md](./06-relayer.md)                   | Agent creation, account setup, Withdrawals: routing, gas, statuses, limits                                 |
| [07-environments.md](./07-environments.md)         | Mainnet and testnet, config, what works where                                                              |
| [08-competitors.md](./08-competitors.md)           | Products with a similar idea, and the gap this one fills                                                   |
| [09-hackathon-plan.md](./09-hackathon-plan.md)     | Repo layout, build order, demo script, risks                                                               |

## Third-party integrations

| File                                                       | What it covers                                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [integrations/bloxchain.md](./integrations/bloxchain.md)   | Bloxchain accounts: roles, meta-transactions, limits, addresses, audit status         |
| [integrations/ens.md](./integrations/ens.md)               | ENSv2: `xhrld.eth`, the CCIP-Read gateway, records per chain, name rules              |
| [integrations/uniswap.md](./integrations/uniswap.md)       | Trading API: swaps, cross-chain routes, swapping from a contract, terms, prize notes  |
| [integrations/x402.md](./integrations/x402.md)             | Schemes, default tokens per chain, `/supported`, how stock servers check facilitators |
| [integrations/cloudflare.md](./integrations/cloudflare.md) | Workers, Durable Objects, D1, rate limiting                                           |

## Decisions

| ADR                                                                    | Decision                                                                                       |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [adr/0001](../adr/0001-receiving-addresses-are-bloxchain-accounts.md)  | Receiving Addresses are Bloxchain accounts deployed by our own factory, lazily per chain       |
| [adr/0002](../adr/0002-accepts-filtered-by-facilitator.md)             | `accepts()` looks up the Agent by name and lists only what the Provider's facilitators support |
| [adr/0003](../adr/0003-one-approval-per-withdrawal-via-operator.md)    | One Approval per Withdrawal, carried out by our Operator contract                              |
| [adr/0005](../adr/0005-workers-configured-with-cf.md)                  | Workers are configured with `cf` and `cloudflare.config.ts`, not Wrangler                      |
| [adr/0006](../adr/0006-worker-tests-run-in-the-workers-runtime.md)     | Worker tests run in the Workers runtime under `vp test`                                        |
| [adr/0007](../adr/0007-deep-modules-enforced-by-dependency-cruiser.md) | Package boundaries are enforced by dependency-cruiser                                          |
| [adr/0008](../adr/0008-agent-names-resolve-through-ccip-read.md)       | Agent names resolve through our own CCIP-Read gateway                                          |
| [adr/0009](../adr/0009-factory-address-is-chain-independent.md)        | The factory's address depends only on its init code and a fixed salt                           |
| [adr/0013](../adr/0013-no-turnstile.md)                                | No Turnstile on sign-up or Agent creation; rate limits and caps remain                         |
| [adr/0014](../adr/0014-one-dashboard-per-environment.md)               | One dashboard per Environment, one Facilitator and Relayer for both                            |

## Decided at a glance

- **Users:** Providers of payment-gated APIs and MCP servers, selling through Agents. Buyers change nothing.
- **Login:** one EVM wallet, the Signer. No passkeys, no backup signer, no social login.
- **Agents:** up to 3 per Provider. Each has an Agent name under `xhrld.eth` and its own Receiving Address. Names never change.
- **Receiving Address:** a Bloxchain BasicAccount at the same address on every chain, deployed by the platform's factory the first time a chain is needed. Payments arrive before that.
- **Chains:** Base, Arbitrum, Arc, Robinhood and Monad on mainnet. Base Sepolia, Arbitrum Sepolia and Arc testnet on testnet. USDC everywhere except Robinhood, which uses USDG.
- **SDK:** `await accepts({ name, price, env, facilitator?, scheme? })` and `createFacilitator({ apiKey })`. `env` is required.
- **Schemes:** `exact` by default, `upto` where a facilitator supports it.
- **Withdrawals:** one Approval, a single EIP-712 signature valid for 30 minutes on every chain it touches. Each source chain bridges to the Agent's own address on the destination chain, then one final transfer or swap pays the recipient. Our Operator contract checks the signature, the recipient and the minimum price onchain.
- **Routes:** Uniswap Trading API only, for direct transfers, swaps and cross-chain bridges (Across underneath).
- **Gas:** the Facilitator pays for Payments. The Relayer pays for account deploys, account setup and Withdrawals. Agent names cost no gas.
- **Revenue:** none for the hackathon. Uniswap's `integratorFees` is the lever for later.
- **Limits:** $1 minimum per Transfer, 10 Withdrawals per Agent per day, one Transfer per chain, 3 Agents per Provider, Agent creation behind rate limits.
- **Dashboard:** one per Environment, showing one Balance per Agent with no split by chain.
- **Stack:** TypeScript and Vite+. Hono on Cloudflare Workers, Durable Objects, D1 with Drizzle, TanStack Start with shadcn/ui, Foundry for the factory and the Operator contract, viem and `@bloxchain/sdk`.
- **Out of scope for the hackathon:** Jobs (ERC-8183), agent identity (ERC-8004), Additional Signers, changing or recovering the Signer, passkeys, Solana, a platform fee, primary (reverse) ENS names, upgrading the Operator contract.
