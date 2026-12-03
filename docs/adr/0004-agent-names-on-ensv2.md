# Agent names are onchain ENSv2 records under `xhrld.eth`

Each Agent gets `<label>.xhrld.eth`, stored as onchain records in an ENSv2 resolver on Ethereum, with a Sepolia twin for testnet. The name holds one ENSIP-11 address record per supported chain, all pointing to the same Receiving Address, and no default EVM record. The Relayer writes the records once, when the Agent is created, and pays the Ethereum gas. Names never change. ENSv2 is where new `.eth` names live now, and onchain records need no gateway of ours to stay online.

## Considered Options

- **Offchain names through our own CCIP-Read gateway:** kept as the fallback. It costs $0 per name, but resolution would trust the platform's gateway key and its uptime.
- **ENSv1 onchain subnames:** rejected. v1 registration is closed for new names, and v1 subnames don't survive a v2 migration.
- **L2 subnames (Durin):** rejected. It's experimental, trusts a gateway we don't run, and its resolver has no default-coinType fallback.

## Consequences

- The platform controls `xhrld.eth`, so it could redirect an Agent's future Payments. That's a known trusted point for the hackathon.
- Each Agent costs Ethereum gas, so Agent creation is capped and rate limited.
- No primary (reverse) names: an undeployed account can't set one.
