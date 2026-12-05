# The Relayer rebroadcasts a dropped transaction once, then gives its nonce to the next send

The `RelayerChain` Durable Object keeps the next nonce in storage, unlike the Facilitator's `GasKey` ([ADR-0010](./0010-facilitator-sends-through-one-durable-object-per-chain.md)), and so a transaction the chain drops would leave every later send stuck behind the gap. It now also stores each transaction it sends (nonce, hash, raw signed form, time sent) until the chain's `latest` count passes that nonce. Before choosing a nonce it looks at those records. If the RPC hasn't known a record's hash for 60 seconds, it rebroadcasts the raw transaction once. If the RPC rejects the rebroadcast or still doesn't know the hash afterwards, it forgets the record and lowers the stored nonce to the chain's `pending` count, so the next send takes the dropped nonce. A transaction the RPC still knows is never rebroadcast or replaced, however slow it is.

## Considered Options

- **Replacing the dropped transaction at the same nonce with a fresh signature:** rejected. The Relayer would have to keep or rebuild the call, and a deploy, setup or Withdrawal run built minutes ago may no longer be valid. The raw transaction is already signed, and the Withdrawal waiting on its hash still sees it confirm.
- **Only resetting the stored nonce to the `pending` count:** rejected as the first step. The next send would take the dropped nonce, and the Withdrawal, deploy or setup behind the dropped hash would never confirm. It is the fallback when the rebroadcast fails.
- **Checking the records on an alarm instead of before each send:** rejected for now. A gap only matters when a later send waits behind it, and the next send is what reconciles. A dropped transaction with no later send on its chain waits until the next one.

## Consequences

- Each send with an unconfirmed earlier transaction costs one more `eth_getTransactionCount` (`latest`), and one `eth_getTransactionByHash` per record older than 60 seconds.
- A send within 60 seconds of a silent drop still takes a nonce above the gap. It mines once the gap is filled by the rebroadcast or by a later send.
- Slow transactions are not fee-bumped.
