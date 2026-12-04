import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "herald-dashboard",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/react-start/server-entry",
    observability: {
      enabled: true,
      traces: { enabled: true },
    },
    env: {
      RELAYER: bindings.worker({ worker: "herald-relayer" }),
    },
  },
});
