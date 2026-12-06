# The Facilitator answers a dropped settlement as failed and gives its nonce to the next one

Robinhood's sequencer drops screened transactions without an error: `eth_sendRawTransaction` returns a hash, and the transaction never lands. Arc drops a transaction priced under its 20 gwei minimum base fee the same way. The Facilitator's signer no longer uses viem's `waitForTransactionReceipt`. It polls the receipt every second, and from 15 seconds after the send it also asks the RPC for the transaction. If the RPC doesn't know the hash, the settlement is dropped: `/settle` answers `success: false` with `errorReason: "transaction_dropped"`, the dropped hash as `transaction` and a message naming the chain, records no Payment, and logs the hash, chain and Agent. The Worker then tells the chain's `GasKey` to forget its nonce, so the next send rereads the chain's `pending` count and takes the dropped nonce. A transaction the RPC still knows keeps waiting until the 60-second receipt timeout, as before.

## Considered Options

- **Waiting for the 60-second timeout only:** rejected. The Buyer waits a minute for a failure, the answer's `errorReason` is viem's timeout message, and `GasKey` keeps a nonce ahead of the chain, so the next settlement on Robinhood waits behind the gap.
- **Rebroadcasting once, as the Relayer does ([ADR-0016](./0016-relayer-rebroadcasts-dropped-transactions-once.md)):** rejected. Robinhood drops screened transactions on purpose, so the same raw transaction is dropped again, and the Buyer's request stays open longer.
- **Recording failed settlements in D1:** not done. Failed settlements move no money, and the Payments log lists only Payments. The Worker log keeps the hash, chain and Agent.

## Consequences

- The check applies to every chain, not only Robinhood. An RPC that forgets a transaction it accepted, for 15 seconds or more, makes the Facilitator answer failed for a settlement that may still land. If it does, the Buyer paid for a request it never got, the Agent's Balance holds the funds, and Payments received misses that one Payment.
- Once the next settlement takes the dropped nonce, the dropped transaction can never land.
