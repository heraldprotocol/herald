# Contracts

Foundry project for the factory and the Operator contract ([docs/plan/03-contracts.md](../docs/plan/03-contracts.md)). Solidity 0.8.35.

Dependencies come from [Soldeer](https://soldeer.xyz), not git submodules, because this repo uses SHA-256 git objects and cannot add SHA-1 submodules. `soldeer.lock` pins them and `dependencies/` is not committed.

```sh
forge soldeer install   # install the locked dependencies
forge build
forge test
```

From the repo root, `vp run contracts:test` installs the dependencies and runs `forge test`. The tests fork Base Sepolia at a pinned block, through `BASE_SEPOLIA_RPC_URL` or `https://sepolia.base.org` when it isn't set.

## Deploying

The scripts read `contracts/.env`, which is gitignored:

```sh
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org
DEPLOYER_PRIVATE_KEY=0x...   # pays for the factory deploy
RELAYER_ADDRESS=0x...        # fixed in the factory as every account's broadcaster
RELAYER_PRIVATE_KEY=0x...    # deploys accounts and submits setup meta-transactions
SIGNER_PRIVATE_KEY=0x...     # a test Signer, signs only
FACTORY_ADDRESS=0x...
OPERATOR_ADDRESS=0x...       # the Operator contract that each account approves
```

```sh
forge script script/DeployFactory.s.sol --rpc-url base_sepolia --broadcast    # factory through CreateX
forge script script/DeployOperator.s.sol --rpc-url base_sepolia --broadcast   # Operator contract through CreateX
vpx script/setup-account.ts                                                    # deploy an account, then the 3 setup meta-transactions
AGENT_INDEX=1 vpx script/run-transfer.ts                                       # one Approval, then a TRANSFER of the account's whole USDC balance
```

Both TypeScript scripts are spike scripts for one test Signer, using `AGENT_INDEX` (default 0). `setup-account.ts` approves `OPERATOR_ADDRESS`. Agent index 0 of the test Signer approved a placeholder before the Operator contract existed, so the live `TRANSFER` uses index 1. `run-transfer.ts` signs the Approval with a wallet client set to Ethereum mainnet and pays the Signer's own wallet.

The Withdrawal digest tests read the shared fixtures in `packages/core/tests/fixtures/withdrawals/`, which the TypeScript tests in `@hrld/core` also check.
