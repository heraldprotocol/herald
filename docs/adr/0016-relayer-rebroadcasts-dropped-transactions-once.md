# The Relayer rebroadcasts a dropped transaction once, then gives its nonce to the next send

The `RelayerChain` Durable Object keeps the next nonce in storage, unlike the Facilitator's `GasKey` ([ADR-0010](./0010-facilitator-sends-through-one-durable-object-per-chain.md)), so a transaction the chain drops would leave every later send stuck behind the gap. It now also stores each transaction it sends (nonce, hash, raw signed form, time sent) until the chain's `latest` count passes that nonce. Before choosing a nonce it checks those records. If a transaction was sent at least 60 seconds ago and the RPC doesn't know its hash, it rebroadcasts the raw transaction once. If the RPC still doesn't know the hash afterwards, the Durable Object forgets the record and sets the stored nonce to the chain's `pending` count, so the next send takes the dropped nonce. A transaction the RPC still knows is never rebroadcast or replaced, however slow it is, and a new send skips the nonce of any record it hasn't given up on. A gap at a nonce with no record, such as one left from before records were kept or from a broadcast whose record was never written, is caught by comparing the stored nonce with the `pending` count: if the stored nonce stays ahead and no record covers the `pending` nonce for 60 seconds, the stored nonce falls back to the `pending` count.

## Considered Options

- **Replacing the dropped transaction at the same nonce with a fresh signature:** rejected. The Relayer would have to keep or rebuild the call, and a deploy, setup or Withdrawal run built minutes ago may no longer be valid. The raw transaction is already signed, and the Withdrawal waiting on its hash still sees it confirm.
- **Only resetting the stored nonce to the `pending` count:** rejected as the first step. The next send would take the dropped nonce, and the deploy, setup or Transfer behind the dropped hash would never confirm. It is the fallback when the rebroadcast doesn't stick.
- **Checking the records on an alarm instead of before each send:** rejected for now. A gap only matters when a later send waits behind it, and the next send is what checks. A dropped transaction with no later send on its chain waits until the next one.

## Consequences

- Each send with an unconfirmed earlier transaction costs one more `eth_getTransactionCount` (`latest`), plus one `eth_getTransactionByHash` per record older than 60 seconds and one more per rebroadcast. If any of these calls fails, the send fails.
- A send within 60 seconds of a silent drop still takes a nonce above the gap. It mines once the gap is filled by the rebroadcast or by a later send.
- When the fallback gives a dropped nonce to another transaction, whatever waited on the dropped hash ends as unconfirmed: a deploy or setup when the dashboard stops waiting 5 minutes after it was sent ([ADR-0017](./0017-account-setup-answers-once-sent.md)), a Transfer at its Withdrawal's deadline.
- Slow transactions are not fee-bumped.
