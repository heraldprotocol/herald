# Cloudflare

Every service runs on Cloudflare.

| Product                                                                                              | Used for                                                                                                              |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Workers                                                                                              | Facilitator, Relayer and dashboard, each its own Worker. Enable `nodejs_compat` for `@bloxchain/sdk`                  |
| Durable Objects                                                                                      | One per chain per role (Facilitator or Relayer) to hold that gas key and its nonce, so concurrent sends never collide |
| D1 + Drizzle                                                                                         | Providers, Agents, Payments, Withdrawals, Transfer statuses, daily counters                                           |
| [Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) | Burst limits keyed by IP and by Signer address                                                                        |

## Abuse limits

Each new Agent costs nothing onchain, but it claims a name forever. Each account deploy costs about 16.2M gas on that chain, but only happens when a Withdrawal needs it, so signing up alone deploys nothing. Sign-up creates a Provider and an API key. Sign-up and Agent creation are protected two ways:

1. **Rate Limiting binding** per IP and per Signer for Agent creation, per IP for sign-ups, and per Signer for Withdrawal quotes. Its windows are only 10 or 60 seconds, so it stops bursts, not daily totals.
2. **D1 counters** for caps: 3 Agents per Provider, Agent creations per IP per day, 5 sign-ups per IP per day, and 10 Withdrawals per Agent per 24 hours.

Sign-up limits apply only when a sign-in would create a new Provider. A returning Provider always signs in.

All limits are admin settings.
