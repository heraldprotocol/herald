# Hackathon plan

**Event:** ETHGlobal **Agentic Markets**, an async hackathon from December 3 to 10. That's about one week, so the build order below is strict.

**Target, in order:** an ETHGlobal finalist prize, then the Uniswap, ENS and ParticleCS/Bloxchain prizes. The event's prize rules aren't published yet. Past Uniswap prizes, for example "Best Uniswap API Integration" at ETHGlobal Cannes 2026, required a Uniswap Developer Platform API key used for core features. Check the real prize text when it's out and adjust.

**Fit with the theme:** in an agentic market, Buyers are agents spread over many chains. This platform lets an API Provider reach all of them with one Agent name, one address and no new wallets, and take the earnings home with one signature.

## Repo layout

TypeScript monorepo on Vite+, plus one Foundry project.

| Path                   | What it is                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ |
| `contracts`            | Foundry: the factory and the Operator contract ([03-contracts.md](./03-contracts.md))                        |
| `apps/dashboard`       | TanStack Start + shadcn/ui on Cloudflare Workers                                                             |
| `apps/facilitator`     | Hono on Workers ([05-facilitator.md](./05-facilitator.md))                                                   |
| `apps/relayer`         | Hono on Workers, with Durable Objects per chain, plus the name lookup API ([06-relayer.md](./06-relayer.md)) |
| `packages/core`        | Shared logic: chains, tokens, Withdrawal encoding and hashing, route clients, ENS records                    |
| `packages/db`          | Drizzle tables and D1 migrations                                                                             |
| `packages/x402`        | `@hrld/x402` SDK ([04-sdk.md](./04-sdk.md))                                                                  |
| `examples/paid-api`    | Example Provider API using `accepts({ name })`                                                               |
| `examples/buyer-agent` | A Buyer agent paying the example API with OpenWallet (`ows pay request`)                                     |

## Build order

Each step ends with something that works on its own.

1. **Spike.** On Base Sepolia, and with small amounts on mainnet:
   - deploy a BasicAccount clone through our factory and measure gas against the 2^24 cap;
   - sign and submit the 3 setup meta-transactions;
   - run an Operator prototype with one chain-ID-free Approval, then pull and `TRANSFER`;
   - get a Trading API swap with `swapSource: UNIVERSAL_ROUTER`;
   - pin the `BRIDGE` target and deposit format, including Robinhood USDG to Base;
   - check that `ows pay request` pays x402 on Base and Arbitrum.

   This is the riskiest step, so do it first.

2. **ENS.** Register `xhrld.eth` on Sepolia and mainnet, deploy the offchain resolver and set it on `xhrld.eth`, serve one Agent from the Relayer's gateway, and resolve it per chain with viem.
3. **Signup and dashboard shell.** Connect a wallet, sign up, create an Agent, and show its name and Receiving Address.
4. **Facilitator and SDK.** `/supported`, `/verify` and `/settle` on the testnet chains, plus `accepts()` and `createFacilitator()`. The example API takes Payments from Base Sepolia, Arbitrum Sepolia and Arc testnet.
5. **Direct Withdrawals.** Account setup, the Approval, and the Operator contract's `TRANSFER`. Scenario 1 works end to end on testnet.
6. **Uniswap swaps.** `SWAP` with the minimum-output check. Scenario 2 works on Base Sepolia.
7. **Cross-chain.** `BRIDGE` to the Agent's own address, bridge tracking, then the final Transfer. Scenarios 3 to 5 on mainnet with small amounts.
8. **Mainnet chains and polish.** Turn on Arc, Robinhood and Monad, handling their quirks, then limits, Turnstile, statuses and the Uniswap attribution.

If time runs out, cut from the bottom. Keep step 2 (ENS), steps 5 and 6 (Bloxchain and Uniswap), and at least one cross-chain Withdrawal from step 7.

## Demo script (about 4 minutes)

1. **Problem (20 s).** An API Provider sells weather data to agents. The agents hold stablecoins on Base, Arbitrum and other chains. Today the Provider would need a wallet and a facilitator per chain, and would still miss Buyers on the rest.
2. **Publish (60 s).** The Provider connects MetaMask and creates `weather.xhrld.eth`. The name resolves to the same address on all five chains, with nothing deployed and no gas paid. The Provider adds one `accepts({ name })` call to its stock x402 server and publishes the API.
3. **Agents pay (60 s).** A Buyer agent using OpenWallet calls the API and pays with `ows pay request` from Base. A second Buyer pays from Arbitrum, through a route that lists Arbitrum first, because OpenWallet pays with the first option it can ([integrations/x402.md](./integrations/x402.md#paying-from-a-chosen-chain-in-the-demo)). Both show in the payment log, on their own chains.
4. **Withdraw (60 s).** The Provider withdraws everything into the chain and token it wants, for example ETH on Base. It sees the Uniswap quote and signs once. `Processing (1/2)` becomes `Completed`.
5. **Why it's safe (30 s).** On the explorer: the Bloxchain account controlled by the Provider's wallet, and the Operator contract checking the Signer's signature, the recipient and the minimum price. The platform never held the funds, and the Provider never managed a wallet per chain.

## Risks

| Risk                                                           | Effect                                                 | Plan                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One week for the plan                                          | Unfinished demo                                        | Strict build order, cut from the bottom                                                                                                                                                                                                                               |
| Account deploy over the 2^24 gas cap on Base or Arc            | Our factory can't deploy there                         | Measured on Base Sepolia: 16,090,111 gas, 687,105 under the cap, so no fallback. Still to measure on Arc. Fallback there: trim the factory to a bare clone-and-initialize, then the Signer sending the official BasicFactory deploy, with the Relayer funding its gas |
| Trading API `BRIDGE` calldata shape differs from the plan      | The Operator contract can't check the bridge recipient | Pin one format in the spike. If needed, build the Across deposit in the Operator contract from the quote's fields                                                                                                                                                     |
| Cross-chain Withdrawals can't be tested on testnet             | Late surprises on mainnet                              | Run scenario 3 on mainnet with $5 early in step 7                                                                                                                                                                                                                     |
| Uniswap API won't quote tiny amounts, or gas exceeds a $1 swap | Scenario 2 looks bad                                   | Demo with $5                                                                                                                                                                                                                                                          |
| Thin liquidity on Arc, Robinhood or Monad                      | Swaps there quote badly                                | Withdraw into Base or Arbitrum in the demo                                                                                                                                                                                                                            |
| ENSv2's Universal Resolver doesn't follow our wildcard lookup  | Agent names don't resolve                              | Do step 2 early on Sepolia. If the wildcard fails, register each Agent as a subname pointing at the same resolver, which costs gas per Agent again                                                                                                                    |
| Offchain names score lower with ENS prize judges               | Miss the ENS prize                                     | Re-read the ENS prize text on day one. If it wants onchain records, the measured cost is about $0.16 per Agent ([integrations/ens.md](./integrations/ens.md#costs))                                                                                                   |
| Unaudited contracts on mainnet                                 | Funds at risk                                          | Demo amounts only, banner on mainnet                                                                                                                                                                                                                                  |
| Prize rules change                                             | Wrong focus                                            | Re-read the rules on day one                                                                                                                                                                                                                                          |

## Out of scope

Jobs (ERC-8183), agent identity (ERC-8004), Additional Signers, changing or recovering the Signer, passkeys and smart-wallet Signers, Solana, a platform fee, primary (reverse) ENS names, upgrading the Operator contract, `batch-settlement` and `auth-capture`, Uniswap v4 hooks, Circle CCTP, production audits.
