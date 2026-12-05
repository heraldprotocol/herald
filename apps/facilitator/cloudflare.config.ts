import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "herald-facilitator",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    observability: {
      enabled: true,
      traces: { enabled: true },
    },
    env: {
      MAINNET_ENABLED: bindings.text("false"),
      DB: bindings.d1({ name: "herald" }),
      FACILITATOR_KEY: bindings.secret(),
      RPC_BASE: bindings.secret(),
      RPC_ARBITRUM: bindings.secret(),
      RPC_ARC: bindings.secret(),
      RPC_ROBINHOOD: bindings.secret(),
      RPC_MONAD: bindings.secret(),
      RPC_BASE_SEPOLIA: bindings.secret(),
      RPC_ARBITRUM_SEPOLIA: bindings.secret(),
      RPC_ARC_TESTNET: bindings.secret(),
    },
    exports: {
      GasKey: exports.durableObject({ storage: "sqlite" }),
      UnrecordedPayments: exports.durableObject({ storage: "sqlite" }),
    },
  },
});
