# The factory's address depends only on its init code and a fixed salt

The Receiving Address factory is deployed through CreateX with `deployCreate2` and a salt whose first 21 bytes are zero (`0x000000000000000000000000000000000000000000686572616c642d72637631`). CreateX then adds neither the sender nor the chain ID, so the factory's address depends only on that salt and its init code. The init code is the factory's bytecode plus the Relayer's address. `foundry.toml` pins the compiler, optimizer and EVM version, and leaves out the metadata hash, so recompiling the same source gives the same bytes. Every Receiving Address is a CREATE2 clone from the factory, so it's the same on every chain where the factory and the BasicAccount template exist.

## Considered Options

- **A permissioned CreateX salt (deployer address in the first 20 bytes):** rejected. Only our deployer key could put the factory on a new chain, and losing that key would cut the platform off from new chains. An unpermissioned deploy can't be abused, because anyone deploying that salt and init code gets the same immutable factory.
- **A salt with cross-chain redeploy protection (byte 21 = `0x01`):** rejected. It adds the chain ID, so each chain would get a different factory and different Receiving Addresses.
- **Keeping Solidity's metadata hash:** rejected. Editing a comment, a file path or an unrelated source in the same build would move the factory and every Receiving Address.

## Consequences

- Any change to the factory's source, the compiler settings or the Relayer's address moves the factory and every Receiving Address. Changes must ship before real Agents exist, or as a new factory version that existing Agents never use.
- The Relayer's key can't be rotated without new addresses. [#27](https://github.com/heraldprotocol/herald/issues/27) replaces the spike key before launch.
