# Receiving Addresses are Bloxchain accounts, deployed by our own factory, lazily per chain

Each Agent's Receiving Address is a Bloxchain BasicAccount, cloned from the official template by the platform's own factory with CREATE2. The salt is the Signer's wallet plus the Agent's number. The Signer is owner and recovery, and the Relayer is broadcaster. Every setting is fixed in the factory, so the address is the same on every chain and known before anything is deployed. The Relayer deploys it on a chain only when a Withdrawal first needs that chain, and pays for it. Bloxchain gives an audited core for owner-signed, relayer-submitted calls, and the Provider keeps control with its existing wallet.

## Considered Options

- **Bloxchain's official BasicFactory:** rejected. It only deploys when the caller is the owner, so the Signer would have to send a 16.2M-gas transaction on every chain, or the Relayer would have to send it ETH first.
- **Deploying on every chain at signup:** rejected. It costs about 16.2M gas per chain per Agent before any Payment exists, and Payments arrive at an undeployed address anyway.
- **A custom account template that's set up at deploy:** deferred. It would remove the one-time setup signatures on each chain, but it's more unaudited contract code.

## Consequences

- Signers must be EOAs: Bloxchain checks signatures with `ecrecover` only. Smart-contract wallets and passkeys can't be Signers.
- The factory and BasicAccount are outside Bloxchain's audit.
- The first Withdrawal touching a chain needs 3 one-time setup signatures on that chain.
- Rotating the Relayer's broadcaster key needs a transaction from each Signer.
- A lost Signer key means the Agents' funds are lost. There's no recovery flow for the hackathon.
