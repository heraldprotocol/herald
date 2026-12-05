# A Payment D1 refuses at settlement is retried from one Durable Object per chain

When `/settle` lands a Payment onchain but the insert into `payments` fails, the Worker hands the finished row to the `UnrecordedPayments` Durable Object for the Payment's network and still answers `success: true`. The object keeps the row in its storage and retries every row it holds from an alarm, 10 seconds after the first failure, then with the wait doubling up to once an hour, until D1 accepts it. The row keeps the ID it was given at settlement and the insert ignores a conflict on `(chain_id, transaction_hash)`, so a retry after a write that did land stores no second row. A row still refused 24 hours after settlement is logged once as an error with its chain, transaction and Agent, then dropped.

## Considered Options

- **A Queue with a consumer that inserts:** rejected. It needs a Queue, a consumer and a dead-letter Queue for one rare failure, and the Facilitator has no Queue today. The Vitest integration also drives an alarm directly, so the test runs the retry without waiting.
- **Retrying from `GasKey`:** rejected. It would put D1 writes in the object that serialises broadcasts for the chain ([ADR-0010](./0010-facilitator-sends-through-one-durable-object-per-chain.md)), so a slow D1 would hold up sends.
- **Sending every Payment through the Durable Object:** rejected. Each settlement would pay a Durable Object round trip to cover a failure that rarely happens.

## Consequences

- One backoff per chain: a row kept during an outage is retried on the chain's next alarm, not on its own schedule.
- If the Worker can't reach the Durable Object either, the Payment is only logged, as before.
