# Payments are bounded by a date range, paged per Agent and summed in two parts, without a new index

`GET /payments` and `GET /payments/totals` run on the existing `payments (agent_id, settled_at)` index, with no migration. Both take a range `[from, to)` of at most 30 days, as ISO 8601 dates or timestamps, and default to the last 30 UTC days up to the end of today. The list runs one query per Agent in one D1 batch, each with `agent_id = ? AND settled_at >= from`, an upper bound on `settled_at`, ordered by `(settled_at, id)` newest first and cut at 26 rows, then merges them in the Worker and keeps 25. The first page's upper bound is `settled_at < to`. A later page's is the cursor, written as `settled_at <= ? AND (settled_at < ? OR id < ?)`, so SQLite searches the index as a range, `(agent_id=? AND settled_at>? AND settled_at<?)`, and starts at the cursor. Each page then reads about 26 rows per Agent at any depth. The earlier cursor, `settled_at < ? OR (settled_at = ? AND id < ?)`, searched on `agent_id` alone and skipped every newer row, so page k read about 25·k rows. A cursor carries the range it was issued for and its position inside it, and a request whose range differs is refused with `400`, so a cursor can't reach past `to`.

A single query over all of a Provider's Agents would have SQLite sort every Payment of the Provider in the range on each page, while one query per Agent reads at most 26 rows from the index, and a Provider has at most 3 Agents. The totals sum amounts in SQL, grouped by UTC day, chain and token, because reading every Payment of a range into the Worker grows with the Provider's traffic. Amounts are decimal strings of up to uint256, and SQLite sums integers in 64 bits, so each amount is summed as two integers, the last 9 digits and the digits before them, and the Worker adds the two sums together as a `bigint`. Both sums leave SQL as text, because D1 returns a number past 2^53 as an inexact float.

The dashboard picks whole UTC days, sends the day after the last one as `to`, and uses the same range for the list, its summary line and the chart, so all three describe one range.

## Considered Options

- **A `provider_id` column on `payments` with a `(provider_id, settled_at, id)` index:** rejected for now. It needs a migration and a backfill, and it pays off only when a Provider can have many more Agents.
- **`sum(cast(amount as integer))`:** rejected. One day of an 18-decimal token passes 2^63 after about 9 whole tokens, and SQLite then fails the query with an integer overflow.
- **Paging the whole history with no range:** rejected. Totals over an unbounded period grow with the Provider's history, and a list with no lower bound gives the Provider no way to reach older Payments except by paging through every newer one.

## Consequences

- A single Payment of more than about 28 digits (10^10 whole tokens at 18 decimals) caps at the 64-bit limit in the upper part, and a day's upper sum past 2^63 fails the request with a 503.
- Raising the Agent cap adds one query per Agent to each page.
- Payments older than 30 days are reached by picking an older range, not by paging.
- A client that pages with the default range across midnight UTC gets a `400` for its cursor, because the default range moved. The dashboard always sends its range.
