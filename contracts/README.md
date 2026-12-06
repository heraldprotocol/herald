# Contracts

Foundry project for the factory and the Operator contract ([docs/plan/03-contracts.md](../docs/plan/03-contracts.md)), and the offchain resolver behind Agent names ([docs/plan/integrations/ens.md](../docs/plan/integrations/ens.md)). Solidity 0.8.35.

Dependencies come from [Soldeer](https://soldeer.xyz), not git submodules, because this repo uses SHA-256 git objects and cannot add SHA-1 submodules. `soldeer.lock` pins them and `dependencies/` is not committed.

```sh
forge soldeer install   # install the locked dependencies
forge build
forge test
```

From the repo root, `vp run contracts:test` installs the dependencies and runs `forge test`. The tests fork Base Sepolia at a pinned block, through `BASE_SEPOLIA_RPC_URL` or `https://sepolia.base.org` when it isn't set. `OperatorSwap.t.sol` forks Base mainnet at the block of the recorded Trading API quote, through `BASE_RPC_URL`, which must serve historical state. It replays `packages/core/tests/fixtures/trading-api/swap-classic-base-usdc-eth.json`. `OperatorBridge.t.sol` forks Base the same way, at the block after `swap-bridge-base-arbitrum-usdc.json` was recorded, and replays its Across deposit.

## Deploying

The scripts read `contracts/.env`, which is gitignored:

```sh
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org
BASE_RPC_URL=https://...     # an archive RPC for Base, for the SWAP and BRIDGE fork tests
ARBITRUM_RPC_URL=https://... # mainnet deploys on Arbitrum
ARC_RPC_URL=https://...      # mainnet deploys on Arc
ROBINHOOD_RPC_URL=https://... # mainnet deploys on Robinhood
MONAD_RPC_URL=https://...    # mainnet deploys on Monad
DEPLOYER_PRIVATE_KEY=0x...   # pays for the factory deploy
RELAYER_ADDRESS=0x...        # fixed in the factory as every account's broadcaster
RELAYER_PRIVATE_KEY=0x...    # deploys accounts and submits setup meta-transactions
SIGNER_PRIVATE_KEY=0x...     # a test Signer, signs only
FACTORY_ADDRESS=0x...
OPERATOR_ADDRESS=0x...       # the Operator contract that each account approves
SEPOLIA_RPC_URL=https://...  # deploys the offchain resolver and checks Agent names
ENS_GATEWAY_SIGNER_ADDRESS=0x...   # the address of the Relayer's ENS_GATEWAY_SIGNER_KEY
```

```sh
forge script script/DeployFactory.s.sol --rpc-url base_sepolia --broadcast    # factory through CreateX
forge script script/DeployOperator.s.sol --rpc-url base_sepolia --broadcast   # Operator contract through CreateX
vpx script/setup-account.ts                                                    # deploy an account, then the 3 setup meta-transactions
AGENT_INDEX=1 vpx script/run-transfer.ts                                       # one Approval, then a TRANSFER of the account's whole USDC balance
```

The same two scripts deploy on every mainnet chain, with `--rpc-url base`, `arbitrum`, `arc`, `robinhood` or `monad`. Monad charges for the whole gas limit, not the gas used, so the deployer pays for Forge's estimate plus its 30% margin there.

`run-cross-chain.ts` drives a local Relayer Worker with `MAINNET_ENABLED` on as the test Signer: `setup` deploys and sets up `RECEIVING_ADDRESS` on Base and Arbitrum, `base-to-arbitrum` withdraws 2 USDC to USDC on Arbitrum at the Agent's own address, `scenario-3` withdraws the whole Balance to ETH on Base at `RECIPIENT`, `setup-arc` sets it up on Arc, `scenario-5` withdraws the whole Balance to USDC on Arc at `RECIPIENT`, `setup-robinhood` sets it up on Robinhood, and `scenario-4` withdraws the whole Balance, USDC on Arbitrum and Base plus USDG on Robinhood, to ETH on Base at `RECIPIENT`. It refuses to approve a Withdrawal whose Transfers aren't the expected ones, in any order of bridges.

Both TypeScript scripts are spike scripts for one test Signer, using `AGENT_INDEX` (default 0). `setup-account.ts` approves `OPERATOR_ADDRESS`. Agent index 0 of the test Signer approved a placeholder before the Operator contract existed, so the live `TRANSFER` uses index 1. `run-transfer.ts` signs the Approval with a wallet client set to Ethereum mainnet and pays the Signer's own wallet.

The Withdrawal digest tests read the shared fixtures in `packages/core/tests/fixtures/withdrawals/`, which the TypeScript tests in `@hrld/core` also check. `AccountSetupMessages.t.sol` reads `packages/core/tests/fixtures/account-setup/`: on the Base Sepolia fork, the account must compute the same 3 setup digests as `@hrld/core`, and the Relayer's calldata from `@hrld/core` must set the account up.

## The offchain resolver

The offchain resolver is deployed once per Environment, with the gateway URL for that Environment. The deployer becomes its owner. Then the owner of `xhrld.eth` points the name at it through ENSv2's ETHRegistry, and `resolve-agent.ts` checks an Agent name through the Universal Resolver:

```sh
ENS_GATEWAY_URL='https://herald-relayer.luckzivanius.workers.dev/ens/testnet/{sender}/{data}.json' \
  forge script script/DeployOffchainResolver.s.sol --rpc-url sepolia --broadcast
cast send 0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4 'setResolver(uint256,address)' \
  $(cast call 0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4 'findTokenId(string)(uint256)' xhrld --rpc-url sepolia) \
  <resolver address> --rpc-url sepolia --account <owner of xhrld.eth>
AGENT_NAME=test-agent.xhrld.eth RECEIVING_ADDRESS=0x... vpx script/resolve-agent.ts
```

Set `ENVIRONMENT=mainnet` to check the mainnet chains through Ethereum's Universal Resolver, using `ETHEREUM_RPC_URL`. Set `RESOLVER_ADDRESS` to check a resolver through the Universal Resolver's `resolveWithResolver` before `xhrld.eth` points at it.

The resolver tests read the gateway answers signed by `@hrld/core` in `packages/core/tests/fixtures/ens-gateway/`, so the contract and the gateway must agree on the signature.
