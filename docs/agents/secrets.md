# Secrets and config

Where each value lives and the variable it's read as. Names only: no values belong in the repo. Every file below is gitignored.

Each Worker reads the same names locally from its `.dev.vars` and when deployed from Cloudflare Worker secrets (`cf workers secrets list --worker <name>`). A Worker reads a secret only once its `cloudflare.config.ts` declares it with `bindings.secret()`. `MAINNET_ENABLED` is a secret too, though it isn't sensitive, so a deploy never resets it ([ADR-0022](../adr/0022-mainnet-enabled-is-a-worker-secret.md)). Flip it with `cf workers secrets update MAINNET_ENABLED --worker <worker> --text true --type secret_text`.

`<CHAIN>` is one of `BASE`, `ARBITRUM`, `ARC`, `ROBINHOOD`, `MONAD`, `BASE_SEPOLIA`, `ARBITRUM_SEPOLIA` or `ARC_TESTNET`.

## Facilitator: `apps/facilitator/.dev.vars`, Worker `herald-facilitator`

| Variable          | Value                                                      |
| ----------------- | ---------------------------------------------------------- |
| `MAINNET_ENABLED` | `true` to settle mainnet Payments. Unset or else, it's off |
| `RPC_<CHAIN>`     | RPC URL for each Payment chain                             |
| `FACILITATOR_KEY` | The Facilitator's gas key, the same on every chain         |

## Relayer: `apps/relayer/.dev.vars`, Worker `herald-relayer`

| Variable                      | Value                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| `MAINNET_ENABLED`             | `true` to run mainnet setups and Withdrawals. Unset or else, it's off               |
| `RPC_<CHAIN>`                 | RPC URL for each Payment chain                                                      |
| `RPC_ETHEREUM`, `RPC_SEPOLIA` | RPC URLs for ENS checks                                                             |
| `RELAYER_KEY`                 | The Relayer's gas key, the same on every chain, fixed in the factory as broadcaster |
| `UNISWAP_API_KEY`             | Uniswap Developer Platform Trading API key                                          |
| `ENS_GATEWAY_SIGNER_KEY`      | Signs ENS gateway answers. Holds no funds                                           |

## Dashboard

| File                             | Variable                        | Value                                                           |
| -------------------------------- | ------------------------------- | --------------------------------------------------------------- |
| `apps/dashboard/.env`            | `VITE_WALLETCONNECT_PROJECT_ID` | WalletConnect project ID                                        |
| `apps/dashboard/.env.production` | `VITE_WALLETCONNECT_PROJECT_ID` | WalletConnect project ID                                        |
| `apps/dashboard/.env.production` | `VITE_FLAG_API_KEY_MANAGEMENT`  | `true`, so Providers list, create and revoke API keys           |
| `apps/dashboard/.env.production` | `VITE_FLAG_CROSS_CHAIN`         | `true`, so the mainnet dashboard offers cross-chain Withdrawals |

They are public and end up in the browser bundle.

## Contracts: `contracts/.env`

| Variable                                                      | Value                                                                              |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `DEPLOYER_PRIVATE_KEY`                                        | Pays for contract deploys, including the offchain resolver on Ethereum and Sepolia |
| `RELAYER_PRIVATE_KEY`, `RELAYER_ADDRESS`                      | The Relayer's key and address, used by the spike scripts                           |
| `SIGNER_PRIVATE_KEY`                                          | A test Signer. Signs only                                                          |
| `BASE_SEPOLIA_RPC_URL`, `SEPOLIA_RPC_URL`, `ETHEREUM_RPC_URL` | RPC URLs for deploys and fork tests                                                |
| `BASE_RPC_URL`                                                | An archive RPC for Base, for the `SWAP` and `BRIDGE` fork tests                    |
| `ARBITRUM_RPC_URL`, `ARC_RPC_URL`                             | RPC URLs for mainnet deploys on Arbitrum and Arc                                   |
| `ROBINHOOD_RPC_URL`, `MONAD_RPC_URL`                          | RPC URLs for mainnet deploys on Robinhood and Monad                                |
| `FACTORY_ADDRESS`, `OPERATOR_ADDRESS`                         | The platform's contracts                                                           |
| `ENS_GATEWAY_SIGNER_ADDRESS`                                  | The address of `ENS_GATEWAY_SIGNER_KEY`, set as the resolver's signer              |

## Shell

`UNISWAP_API_KEY` is exported in the shell only to re-record Trading API fixtures with `vpx tools/trading-api/record.ts`.
