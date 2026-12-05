# Payments are paged per Agent and summed in two parts, without a new index

`GET /payments` and `GET /payments/totals` run on the existing `payments (agent_id, settled_at)` index, with no migration. The list runs one query per Agent in one D1 batch, each ordered by `(settled_at, id)` newest first and cut at 26 rows after the cursor, then merges them in the Worker and keeps 25. A single query over all of a Provider's Agents would have SQLite sort every older Payment of the Provider on each page, while one query per Agent reads at most 26 rows from the index, and a Provider has at most 3 Agents. The totals sum amounts in SQL, grouped by UTC day, chain and token, because reading every Payment of a 90-day period into the Worker grows with the Provider's traffic. Amounts are decimal strings of up to uint256, and SQLite sums integers in 64 bits, so each amount is summed as two integers, the last 9 digits and the digits before them, and the Worker adds the two sums together as a `bigint`. Both sums leave SQL as text, because D1 returns a number past 2^53 as an inexact float.

## Considered Options

- **A `provider_id` column on `payments` with a `(provider_id, settled_at, id)` index:** rejected for now. It needs a migration and a backfill, and it pays off only when a Provider can have many more Agents.
- **`sum(cast(amount as integer))`:** rejected. One day of an 18-decimal token passes 2^63 after about 9 whole tokens, and SQLite then fails the query with an integer overflow.

## Consequences

- A single Payment of more than about 28 digits (10^10 whole tokens at 18 decimals) caps at the 64-bit limit in the upper part, and a day's upper sum past 2^63 fails the request with a 503.
- Raising the Agent cap adds one query per Agent to each page.
