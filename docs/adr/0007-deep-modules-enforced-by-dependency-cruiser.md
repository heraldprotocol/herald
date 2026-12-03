# Package boundaries are enforced by dependency-cruiser

Each package under `packages/` is a deep module: its root files are its entry points, and every subfolder is private. `.dependency-cruiser.cjs` enforces this across `packages`, `apps` and `examples`, and `vp run check` runs it next to `vp check`. Internal packages export their TypeScript source, so workspace imports resolve to entry points, not to build output the check would treat as a subfolder. `packages/README.md` lists the rules.

## Consequences

- The no-cycles rule exempts cycles that pass through TanStack Router's generated `routeTree.gen.ts`. That file imports the router's type back with `import type`, so the cycle never exists at runtime, and the file is regenerated on every build, so it can't be edited. Exempting all type-only cycles would also let hand-written cycles through.
- Packages are flat: a package can't contain another package.
