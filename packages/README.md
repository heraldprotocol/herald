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

**No cycles.** No dependency cycles anywhere. The one exception is a cycle through TanStack Router's generated `routeTree.gen.ts` ([ADR-0007](../docs/adr/0007-deep-modules-enforced-by-dependency-cruiser.md)).

Apps and examples keep their framework layouts. The same rules apply to them as importers.

## Run the check

```sh
vp run lint:boundaries   # dependency-cruiser over packages, apps and examples
vp run check             # vp check, then lint:boundaries
```

dependency-cruiser parses with swc, because it cannot read TypeScript 7.0's API ([#19](https://github.com/heraldprotocol/herald/issues/19)). If it reports `0 modules cruised`, it found no parser and the check proved nothing.

## Tests

Tests import Vitest from `vite-plus/test` and never use `as`. Partial fixtures use `@total-typescript/shoehorn` (`fromPartial`, `fromAny`), which lint forbids outside test files.

One package's fixtures are read from outside it: the Foundry tests in `contracts/` read `packages/core/tests/fixtures/withdrawals/`, `ens-gateway/`, `receiving-addresses/`, `account-setup/` and `trading-api/`, so the Solidity and TypeScript code must agree on Withdrawal digests, gateway signatures, predicted Receiving Addresses, the setup messages a Receiving Address checks and the swap calldata the Operator contract forwards. Core owns the encoding, so it owns the fixtures. Foundry reads them through `fs_permissions` in `contracts/foundry.toml`, which dependency-cruiser doesn't see. Don't import them from another package.

### Worker integration tests

The Facilitator and Relayer test through their HTTP APIs inside the Workers runtime, with [`@cloudflare/vitest-plugin`](https://developers.cloudflare.com/workers/testing/vitest-integration/) under `vp test`. Each Worker's `vite.config.ts` adds `cloudflareTest({ config: true, remoteBindings: false })`, which reads that Worker's `cloudflare.config.ts`. Tests call the Worker with `exports.default.fetch()` from `cloudflare:workers`. See `apps/relayer/test/health.test.ts`. A test that needs a different text binding than `cloudflare.config.ts` sets, such as `MAINNET_ENABLED`, imports the Worker's default export and calls its `fetch(request, { ...env, NAME: value })`, so D1 and Durable Objects stay real. See `apps/facilitator/test/environments.test.ts`.

[ADR-0006](../docs/adr/0006-worker-tests-run-in-the-workers-runtime.md) records why this setup was chosen over calling the Hono apps directly with local fakes for D1 and Durable Objects.

`vp test` at the root runs each Worker as its own Vitest project with its own `vite.config.ts`, and runs every `packages/*/tests/**/*.test.ts` in one Node project. The dashboard swaps `cloudflare()` for `cloudflareTest()` in `test` mode, because `cloudflare()` cannot start its SSR environment under Vitest (see ADR-0006).
