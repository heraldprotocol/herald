# Workers are configured with `cf` and `cloudflare.config.ts`, not Wrangler

The Facilitator, Relayer and dashboard Workers are each configured by a typed `cloudflare.config.ts` and run through Cloudflare's `cf` CLI (`cf dev`, `cf build`, `cf deploy`), on the Cloudflare Vite plugin 2.0. Bindings are declared once in TypeScript, `cf workers types` derives `Env` from that file, and the Vitest integration reads the same file, so no Wrangler configuration is kept in step.

## Considered Options

- **Wrangler with `wrangler.jsonc`:** rejected. It is the stable path, but it keeps bindings in JSON beside a separate generated `Env`, and `cf` would then be limited to resource commands in this repo.

## Consequences

- `cf`, `@cloudflare/vite-plugin` 2.0 and its Miniflare are prereleases, so `pnpm-workspace.yaml` exempts them from the minimum release age.
- Each `cloudflare.config.ts` imports its entrypoint as `import * as entrypoint from "./src/index.ts" with { type: "cf-worker" }`, which is how `cf` types the Worker's exports, such as Durable Object namespaces. Lint turns off `import/no-namespace` for `cloudflare.config.ts` only.
- Generated Worker types live in `.cloudflare/types` and are not committed. Each Worker's `postinstall` runs `cf workers types`.
- Commands `cf` doesn't support yet, such as `wrangler tail` and `wrangler secret put`, run through `npx wrangler` with the Worker's name.
