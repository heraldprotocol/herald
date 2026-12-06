import { bindings, defineConfig } from "cf/config";

const environment = process.env.DASHBOARD_ENVIRONMENT === "mainnet" ? "mainnet" : "testnet";

export default defineConfig({
  worker: {
    name: environment === "mainnet" ? "herald-dashboard" : "herald-dashboard-testnet",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/react-start/server-entry",
    observability: {
      enabled: true,
      traces: { enabled: true },
    },
    env: {
      ENVIRONMENT: bindings.text(environment),
      RELAYER: bindings.worker({ worker: "herald-relayer" }),
    },
  },
});
