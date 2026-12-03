# Packages

Every package here is a deep module: a lot of behaviour behind a small interface. [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) enforces the boundaries with the rules in [`.dependency-cruiser.cjs`](../.dependency-cruiser.cjs).

```
packages/
  <name>/
    environments.ts   ← an entry point (public). Import it from outside.
    withdrawals.ts    ← another entry point. A package may expose several.
    lib/              ← implementation, private to the package.
    tests/            ← tests and fixtures, private to the package.
```

A package's root files are its entry points, and `package.json` `exports` lists them as TypeScript source (`"./environments": "./environments.ts"`), not build output. That way workspace imports such as `@hrld/core/environments` resolve to the entry point itself, and dependency-cruiser can check them. `@hrld/x402` is published, so it builds with `vp pack` and swaps in its `dist` exports through `publishConfig`.

**Use small entry points, not barrels.** Expose several entry points, each for one concern, instead of re-exporting a whole package from one `index.ts`.

## Rules

**Entry points only.** Code outside a package (apps, examples, other packages) imports only the package's root files, never anything in a subfolder.

**Freedom inside a package.** A package's own files import each other freely.

**Tests go through entry points.** Files in `<package>/tests/` import entry points (their own package's or others') and their own fixtures, never any package's `lib/`, not even their own.

**No cycles.** No dependency cycles anywhere. The one exception is a cycle through TanStack Router's generated `routeTree.gen.ts`, which only imports the router's type back.

Apps and examples keep their framework layouts. The same rules apply to them as importers.

## Run the check

```sh
vp run lint:boundaries   # dependency-cruiser over packages, apps and examples
vp run check             # vp check, then lint:boundaries
```

dependency-cruiser parses with swc, because it cannot read TypeScript 7.0's API. If it reports `0 modules cruised`, it found no parser and the check proved nothing.

## Tests

Tests import Vitest from `vite-plus/test` and never use `as`. Partial fixtures use `@total-typescript/shoehorn` (`fromPartial`, `fromAny`), which lint forbids outside test files.

### Worker integration tests

The Facilitator and Relayer test through their HTTP APIs inside the Workers runtime, with [`@cloudflare/vitest-plugin`](https://developers.cloudflare.com/workers/testing/vitest-integration/) under `vp test`. Each Worker's `vite.config.ts` adds `cloudflareTest({ config: true, remoteBindings: false })`, which reads that Worker's `cloudflare.config.ts`. Tests call the Worker with `exports.default.fetch()` from `cloudflare:workers`. See `apps/relayer/test/health.test.ts`.

Why this setup, and not the fallback of calling the Hono apps directly with local fakes for D1 and Durable Objects:

- It runs under `vp test` today. The plugin supports Vitest 5, the version Vite+ 1.9 ships, and it reads `cloudflare.config.ts` directly, so there is no Wrangler configuration to keep in step.
- Tests get the bindings declared in `cloudflare.config.ts`. Miniflare simulates D1, Durable Objects (alarms included) and the Rate Limiting binding locally ([Cloudflare docs](https://developers.cloudflare.com/workers/testing/vitest-integration/)), so later tickets can test against them without hand-written fakes that could disagree with the real runtime. Today the Relayer's only binding is the `MAINNET_ENABLED` text value.
- Services outside Cloudflare (chain RPCs, the Trading API, ENS, Turnstile) are to sit behind adapter interfaces in `@hrld/core`, so tests can replace them with fakes and run offline.

`@cloudflare/vitest-pool-workers` is the old name of the same integration and is deprecated.

`vp test` at the root runs each Worker as its own Vitest project with its own `vite.config.ts`, and runs every `packages/*/tests/**/*.test.ts` in one Node project. The dashboard is left out: it has no automated tests, and the Cloudflare Vite plugin cannot start its SSR environment under Vitest.
