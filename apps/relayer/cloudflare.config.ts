import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "herald-relayer",
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    exports: {
      RelayerChain: exports.durableObject({ storage: "sqlite" }),
      WithdrawalRun: exports.durableObject({ storage: "sqlite" }),
    },
    observability: {
      enabled: true,
      traces: { enabled: true },
    },
    env: {
      MAINNET_ENABLED: bindings.text("false"),
      ENS_PARENT: bindings.text("xhrld.eth"),
      FACTORY_ADDRESS: bindings.text("0x2369d1384bb96C4955b8C9A79AcE1aE6b346dF36"),
      OPERATOR_ADDRESS: bindings.text("0xef95636B41D284653d6b04307273c78ADfBfD587"),
      DB: bindings.d1({ name: "herald" }),
      RELAYER_CHAIN: bindings.durableObject({
        worker: "herald-relayer",
        exportName: "RelayerChain",
      }),
      WITHDRAWAL_RUN: bindings.durableObject({
        worker: "herald-relayer",
        exportName: "WithdrawalRun",
      }),
      AGENT_CREATION_IP_LIMITER: bindings.rateLimit({
        namespace: "1001",
        simple: { limit: 10, period: 60 },
      }),
      AGENT_CREATION_SIGNER_LIMITER: bindings.rateLimit({
        namespace: "1002",
        simple: { limit: 5, period: 60 },
      }),
      SIGN_UP_IP_LIMITER: bindings.rateLimit({
        namespace: "1003",
        simple: { limit: 10, period: 60 },
      }),
      WITHDRAWAL_QUOTE_SIGNER_LIMITER: bindings.rateLimit({
        namespace: "1004",
        simple: { limit: 30, period: 60 },
      }),
      ENS_GATEWAY_SIGNER_KEY: bindings.secret(),
      RELAYER_KEY: bindings.secret(),
      UNISWAP_API_KEY: bindings.secret(),
      RPC_BASE: bindings.secret(),
      RPC_ARBITRUM: bindings.secret(),
      RPC_ARC: bindings.secret(),
      RPC_ROBINHOOD: bindings.secret(),
      RPC_MONAD: bindings.secret(),
      RPC_BASE_SEPOLIA: bindings.secret(),
      RPC_ARBITRUM_SEPOLIA: bindings.secret(),
      RPC_ARC_TESTNET: bindings.secret(),
    },
  },
});
