# Agent names resolve through our own CCIP-Read gateway

Each Agent gets `<label>.xhrld.eth`. `xhrld.eth` is registered on ENSv2 on Ethereum, with a Sepolia twin for testnet, and its resolver is an offchain resolver (ERC-3668, ENSIP-10 wildcard) that sends every lookup to a gateway route on the Relayer. The gateway answers from the Agents in D1 and signs each answer with a key used for nothing else, and the resolver checks that signature. The name returns one ENSIP-11 address record per chain in its Environment, all the same Receiving Address, and no default EVM record. Creating an Agent writes a D1 row and no transaction, so it costs no gas.

## Considered Options

- **Onchain ENSv2 records in a PermissionedResolver:** planned first, then dropped. A mainnet fork on 2026-12-04 measured 238k to 255k gas per Agent for 5 records, about $0.16 at 0.41 gwei and $1,554 per ETH, rising to about $8 at 20 gwei. That cost made the Relayer hold Ethereum gas for every Agent and put a transaction that can fail inside Agent creation.
- **ENSv1 onchain subnames:** rejected. v1 registration is closed for new names, and v1 subnames don't survive a v2 migration.
- **L2 subnames (Durin):** rejected. It's experimental, trusts a gateway we don't run, and its resolver has no default-coinType fallback.

## Consequences

- Names resolve only while the Relayer's gateway is up.
- Anyone holding the gateway signing key can sign any address for any Agent. Rotating the key, or moving the gateway URL, takes one transaction from the resolver's owner on each of Ethereum and Sepolia.
- There is no public history of records. "Records are written once and never edited" is a rule the Relayer keeps in D1, not something anyone can check onchain.
- The platform controls `xhrld.eth` and the gateway, so it could redirect an Agent's future Payments. That's a known trusted point for the hackathon, the same as with onchain records.
