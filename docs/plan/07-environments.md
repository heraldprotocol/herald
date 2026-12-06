# Environments

There are two Environments: mainnet and testnet. One Facilitator and one Relayer serve both. The dashboard is deployed once per Environment: `dashboard.heraldprotocol.xyz` for mainnet and `dashboard-testnet.heraldprotocol.xyz` for testnet, each set by its `ENVIRONMENT` variable. A Provider's Agents, their Agent names and Receiving Addresses, and its API keys are the same in both, and it signs in to each dashboard separately. The Receiving Address depends only on the Signer's wallet and the Agent's number, so it's the same on every chain, test or not.

## Chains

|        | mainnet                               | testnet                                     |
| ------ | ------------------------------------- | ------------------------------------------- |
| Chains | Base, Arbitrum, Arc, Robinhood, Monad | Base Sepolia, Arbitrum Sepolia, Arc testnet |
| Token  | USDC, and USDG on Robinhood           | USDC (test)                                 |
| ENS    | `xhrld.eth` on Ethereum               | `xhrld.eth` on Sepolia                      |

Robinhood and Monad have no testnet here. Bloxchain has no Monad testnet deployment, and Robinhood's testnet has no official stablecoin and no facilitator.

## What works where

|                                                   | mainnet                                                      | testnet                               |
| ------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------- |
| Payments                                          | Every chain                                                  | Every chain                           |
| Direct Withdrawal (`TRANSFER`)                    | Yes                                                          | Yes                                   |
| Same-chain swap (Uniswap)                         | Every chain. Liquidity on Arc, Robinhood and Monad to verify | Base Sepolia only, thin liquidity     |
| Cross-chain Withdrawal (Uniswap `BRIDGE`, Across) | Yes                                                          | No. Neither has a cross-chain testnet |

The Withdraw screen shows routes that don't exist in the current Environment as "mainnet only". When `MAINNET_ENABLED` is off, the mainnet dashboard shows one "Mainnet is paused" notice in place of every page.

**Warning:** Bloxchain is in beta, the deployed core has changed since its audit, and the factory, the Operator contract and BasicAccount are unaudited. The mainnet dashboard shows an "unaudited contracts, demo amounts only" banner, and the demo uses $5 or less.

## Config

Each Worker reads these from env vars and secrets:

| Variable                              | Meaning                                                                                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAINNET_ENABLED`                     | Turns mainnet off without a redeploy. A Worker secret, off unless set to `true` ([ADR-0022](../adr/0022-mainnet-enabled-is-a-worker-secret.md)) |
| `RPC_<CHAIN>`                         | RPC URL per chain, for example `RPC_BASE`, `RPC_ARC`, `RPC_ROBINHOOD`, plus `RPC_ETHEREUM` and `RPC_SEPOLIA` for ENS checks                     |
| `FACTORY_ADDRESS`, `OPERATOR_ADDRESS` | The platform's contracts, the same on every chain                                                                                               |
| `ENS_PARENT`                          | `xhrld.eth`                                                                                                                                     |
| `ENS_GATEWAY_SIGNER_KEY`              | The Relayer's key for signing ENS gateway answers. Holds no funds. Server-side only                                                             |
| `UNISWAP_API_KEY`                     | Trading API key. Server-side only, never in the repo                                                                                            |
| Gas keys                              | One secret per role (Facilitator per chain, Relayer)                                                                                            |

In the SDK, the only Environment setting is the required `env` argument of `accepts()`. See [04-sdk.md](./04-sdk.md).
