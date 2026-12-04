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
      FACTORY_ADDRESS: bindings.text("0x7FEd8668A3Af9abE2039C111A25f69dfdE1dE392"),
      DB: bindings.d1({ name: "herald" }),
      AGENT_CREATION_IP_LIMITER: bindings.rateLimit({
        namespace: "1001",
        simple: { limit: 10, period: 60 },
      }),
      AGENT_CREATION_SIGNER_LIMITER: bindings.rateLimit({
        namespace: "1002",
        simple: { limit: 5, period: 60 },
      }),
      TURNSTILE_SECRET_KEY: bindings.secret(),
      ENS_GATEWAY_SIGNER_KEY: bindings.secret(),
    },
  },
});
