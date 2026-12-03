# One Approval per Withdrawal, carried out by our Operator contract

The Signer signs one EIP-712 message for the whole Withdrawal. Its domain has no chain ID, so the wallet accepts it on any network, and each Transfer names its own chain inside the message. Each Receiving Address gives the platform's Operator contract a standing allowance on its stablecoin, once per chain. On each chain, the Operator contract checks that the signature comes from the account's owner. It then pulls at most the signed amount, runs the Uniswap route unchanged, and checks the result: a bridge must deliver to the same Agent address on the destination chain, and a swap must give the recipient at least the signed minimum price. The Relayer submits but can't change anything that was signed.

## Considered Options

- **One Bloxchain meta-transaction per Transfer, signed by the Signer:** rejected. It needs one signature and a network switch per chain, because Bloxchain's signed domain includes the chain ID and MetaMask refuses typed data for a chain other than the active one. Nothing onchain checks the recipient either, because Bloxchain can't check arguments.
- **Giving the Relayer a Bloxchain role that can call the Universal Router or `transfer`:** rejected. Bloxchain can't limit recipients or amounts, so the Relayer could pay itself.
- **An upgradeable Operator contract:** rejected. Whoever holds the upgrade key could take every allowance at once. New features ship as new Operator versions that each Agent opts into.

## Consequences

- The Operator contract is unaudited. A bug in it would expose every allowance given to it.
- Every Withdrawal has the same shape: bridges to the Agent's own address on the destination chain, then one final transfer or swap there. Late bridge funds stay at the Agent's address.
- An Approval is valid for 30 minutes, to cover bridge fills.
- The Operator contract pins each chain's Universal Router and bridge contract, so the format of the bridge deposit must be pinned against the real Trading API output.
