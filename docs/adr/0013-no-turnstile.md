# No Turnstile on sign-up or Agent creation

Sign-up and Agent creation take no Turnstile check, for a smoother sign-up and Agent creation for now; we may bring it back later. A Provider already needs an EOA wallet and a Sign-In with Ethereum signature to sign up, and Agent creation keeps its burst rate limits per IP and per Signer, its daily caps per IP in D1, and the cap of 3 Agents per Provider. Those limits are what stop bots squatting Agent names, which are never reused.

## Considered Options

- **Turnstile on sign-up and Agent creation:** what the spec first asked for. Dropped for now to cut the extra step and the widget from both flows. Reconsider if bot sign-ups or name squatting show up.

## Consequences

- `POST /session` has a burst rate limit per IP and a daily cap per IP on new Providers, so a script with fresh wallets can't create Providers and API keys without limit. Each Provider still gets at most 3 Agents, under the same limits as everyone else.
