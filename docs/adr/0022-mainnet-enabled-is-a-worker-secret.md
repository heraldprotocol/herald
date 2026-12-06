# `MAINNET_ENABLED` is a Worker secret, not a text variable

The Facilitator and the Relayer declare `MAINNET_ENABLED` with `bindings.secret()` in their `cloudflare.config.ts`. It isn't sensitive. As a text variable set in `cloudflare.config.ts`, every `cf deploy` reset it to the value in the file, because `cf` uploads text variables with each deploy and doesn't keep the ones set in the Cloudflare dashboard. A secret stays across deploys, and `cf workers secrets update MAINNET_ENABLED --worker herald-facilitator --text false --type secret_text` (and `herald-relayer`) changes it in a few seconds with no build or code upload. Mainnet is on only when the value is `true`, so an unset secret, in dev or in a test, means off.

## Considered Options

- **A text variable edited in the Cloudflare dashboard:** rejected. It turns mainnet off without a build, but the next deploy puts back whatever `cloudflare.config.ts` says, so a running mainnet would need the file changed, or the dashboard edited again after every deploy.
- **A row in D1, like the abuse limits:** rejected for now. It would need an admin route or SQL to change, and every request would read it.

## Consequences

- Turning mainnet off stops new mainnet Payments at once. Withdrawals on mainnet can't be built or set up, and an approved one sends nothing more: each run attempt fails with "mainnet is paused" and retries until its deadline, and a Transfer already sent keeps waiting until the Relayer can read its chain again. If mainnet is back on before the deadline, the rest runs.
- After the first deploy with this change, set the secret on both Workers. Until then mainnet is off.
