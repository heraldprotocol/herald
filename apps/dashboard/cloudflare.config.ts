import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "herald-dashboard",
    compatibilityDate: "2026-12-01",
    entrypoint: "@tanstack/react-start/server-entry",
    observability: {
      enabled: true,
      traces: { enabled: true },
    },
  },
});
