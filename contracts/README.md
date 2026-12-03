# Contracts

Foundry project for the factory and the Operator contract ([docs/plan/03-contracts.md](../docs/plan/03-contracts.md)). Solidity 0.8.35.

Dependencies come from [Soldeer](https://soldeer.xyz), not git submodules, because this repo uses SHA-256 git objects and cannot add SHA-1 submodules. `soldeer.lock` pins them and `dependencies/` is not committed.

```sh
forge soldeer install   # install the locked dependencies
forge build
forge test
```

From the repo root, `vp run contracts:test` installs the dependencies and runs `forge test`.
