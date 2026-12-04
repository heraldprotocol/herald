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
```

```sh
forge script script/DeployFactory.s.sol --rpc-url base_sepolia --broadcast   # factory through CreateX
vpx script/setup-account.ts                                                   # deploy an account, then the 3 setup meta-transactions
```

`setup-account.ts` is a spike script for one test Signer, using `AGENT_INDEX` (default 0). It approves a placeholder spender until the Operator contract exists.
