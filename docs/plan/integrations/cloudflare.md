# Cloudflare

Every service runs on Cloudflare.

| Product                                                                                              | Used for                                                                                                              |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Workers                                                                                              | Facilitator, Relayer and dashboard, each its own Worker. Enable `nodejs_compat` for `@bloxchain/sdk`                  |
| Durable Objects                                                                                      | One per chain per role (Facilitator or Relayer) to hold that gas key and its nonce, so concurrent sends never collide |
| D1 + Drizzle                                                                                         | Providers, Agents, Payments, Withdrawals, Transfer statuses, daily counters                                           |
| [Turnstile](https://developers.cloudflare.com/turnstile/)                                            | Bot check on signup and Agent creation. Free, and usually no puzzle                                                   |
| [Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) | Burst limits keyed by IP and by Signer address                                                                        |

## Abuse limits

Each new Agent costs the platform Ethereum gas for its ENS records. Each account deploy costs about 16.2M gas on that chain, but only happens when a Withdrawal needs it, so signing up alone deploys nothing. Agent creation is protected three ways:

1. **Turnstile** on signup and Agent creation. The Relayer checks the token before writing ENS records.
2. **Rate Limiting binding** per IP and per Signer. Its windows are only 10 or 60 seconds, so it stops bursts, not daily totals.
3. **D1 counters** for caps: 3 Agents per Provider, Agent creations per IP per day, and 10 Withdrawals per Agent per 24 hours.

All limits are admin settings.
