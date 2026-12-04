import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "herald-relayer",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    observability: {
      enabled: true,
      traces: { enabled: true },
    },
    env: {
      MAINNET_ENABLED: bindings.text("false"),
      ENS_PARENT: bindings.text("xhrld.eth"),
      DB: bindings.d1({ name: "herald" }),
      TURNSTILE_SECRET_KEY: bindings.secret(),
      ENS_GATEWAY_SIGNER_KEY: bindings.secret(),
    },
  },
});
