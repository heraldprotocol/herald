# A Payment D1 refuses at settlement is retried from one Durable Object per chain

When `/settle` lands a Payment onchain but the insert into `payments` fails, the Worker hands the finished row to the `UnrecordedPayments` Durable Object for the Payment's network and still answers `success: true`. The object keeps the row in its storage and retries every row it holds from an alarm, 10 seconds after the first failure, then with the wait doubling up to once an hour, until D1 accepts it. The row keeps the ID it was given at settlement and the insert ignores a conflict on `(chain_id, transaction_hash)`, so a retry after a write that did land stores no second row. A row still refused 24 hours after settlement is logged once as an error with its chain, transaction and Agent, then dropped.

## Considered Options

- **A Queue with a consumer that inserts:** rejected. It needs a Queue, a consumer and a dead-letter Queue for one rare failure, and the Facilitator has no Queue today. The Vitest integration also drives an alarm directly, so the test runs the retry without waiting.
- **Retrying from `GasKey`:** rejected. It would put D1 writes in the object that serialises broadcasts for the chain ([ADR-0010](./0010-facilitator-sends-through-one-durable-object-per-chain.md)), so a slow D1 would hold up sends.
- **Answering `/settle` before the insert, with `waitUntil`:** rejected. A Payment would be lost if the Worker stopped after answering and before the row reached D1 or the Durable Object. The response waits for one D1 insert, or for the handoff when D1 fails.
- **Sending every Payment through the Durable Object:** rejected. Each settlement would pay a Durable Object round trip to cover a failure that rarely happens.

## Consequences

- One backoff per chain: a row kept during an outage is retried on the chain's next alarm, not on its own schedule.
- If the Worker can't reach the Durable Object either, the Payment is only logged, as before.
- The tests make D1 refuse the `payments` insert by wrapping the request's `DB` binding and by stubbing `prepare` on the D1 binding's prototype. This is the one place they fake a Cloudflare binding against [ADR-0006](./0006-worker-tests-run-in-the-workers-runtime.md), because a local D1 can't be made to fail on demand. Every other query, and every retry that succeeds, uses the real D1.
