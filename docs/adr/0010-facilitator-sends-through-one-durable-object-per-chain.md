# The Facilitator verifies in the Worker and only sends through one Durable Object per chain

The Facilitator runs the stock `x402Facilitator` with `exact` and `upto` in the Worker that handles the request. Its signer reads the chain directly over RPC. Only `writeContract` and `sendTransaction` go to the `GasKey` Durable Object for the Payment's network, which signs with `FACILITATOR_KEY`, picks the nonce and broadcasts. The Worker then waits for the receipt itself. `GasKey` sends one transaction at a time, keeps the next nonce in memory, and reads it again from the chain's `pending` count when it wakes up or when a send fails. After one nonce error (too low, too high, already known) it rereads the count and retries once.

## Considered Options

- **Running the whole settlement inside the Durable Object:** rejected. Verifying and waiting for receipts would queue every Payment on a chain behind the slowest one. Only picking the nonce and broadcasting need to be serialized.
- **Keeping the nonce in Durable Object storage:** rejected. A stored nonce is ahead of the chain after a transaction is dropped, and the chain's `pending` count is the truth anyway. Reading it once per wake-up costs one RPC call.
- **viem's nonce manager in the Worker:** rejected. Each Worker isolate would keep its own nonce, so concurrent requests on different isolates would collide.

## Consequences

- Throughput per chain is bounded by one broadcast at a time, about one RPC round trip per Payment.
- A transaction the chain drops silently without an error would leave a nonce gap. The Worker detects the drop while it waits for the receipt and tells `GasKey` to forget its nonce ([ADR-0021](./0021-facilitator-fails-a-dropped-settlement.md)).
- Arc's 20 gwei minimum base fee lives in the chain registry in `@hrld/core/environments`. `GasKey` never prices a transaction's `maxFeePerGas` below that floor plus the priority fee.
