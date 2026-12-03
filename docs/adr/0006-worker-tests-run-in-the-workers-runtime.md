# Worker tests run in the Workers runtime under `vp test`

The Facilitator and Relayer are tested through their HTTP APIs inside the Workers runtime with `@cloudflare/vitest-plugin`. Each Worker is its own Vitest project with its own `vite.config.ts`, which adds `cloudflareTest({ config: true, remoteBindings: false })` and so reads that Worker's `cloudflare.config.ts`. Miniflare simulates D1, Durable Objects with alarms, and the Rate Limiting binding locally, so tests use the real bindings instead of fakes that could disagree with the runtime. Services outside Cloudflare (chain RPCs, the Trading API, ENS, Turnstile) are faked at adapter interfaces in `@hrld/core`.

## Considered Options

- **Calling the Hono apps directly with local fakes for D1 and Durable Objects:** rejected. It was the spec's fallback in case the Workers pool didn't run under `vp test`, but the plugin supports the Vitest 5 that Vite+ ships, and the fakes would be code to maintain.
- **`@cloudflare/vitest-pool-workers`:** the deprecated earlier name of the same integration. It only supports Vitest 4 and reads Wrangler configuration.
