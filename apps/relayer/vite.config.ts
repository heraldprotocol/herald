import { cloudflare } from "@cloudflare/vite-plugin";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { migrationsDir } from "@hrld/db/migrations";
import { defineConfig } from "vite-plus";

export default defineConfig(async () => ({
  plugins: [
    cloudflare(),
    cloudflareTest({
      config: true,
      remoteBindings: false,
      miniflare: {
        d1Databases: ["PRE_MULTIPLE_KEYS_DB"],
        bindings: {
          ENS_GATEWAY_SIGNER_KEY:
            "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
          RELAYER_KEY: "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba",
          UNISWAP_API_KEY: "uniswap-test-key",
          RPC_BASE: "https://base.rpc.test/",
          RPC_ARBITRUM: "https://arbitrum.rpc.test/",
          RPC_ARC: "https://arc.rpc.test/",
          RPC_ROBINHOOD: "https://robinhood.rpc.test/",
          RPC_MONAD: "https://monad.rpc.test/",
          RPC_BASE_SEPOLIA: "https://base-sepolia.rpc.test/",
          RPC_ARBITRUM_SEPOLIA: "https://arbitrum-sepolia.rpc.test/",
          RPC_ARC_TESTNET: "https://arc-testnet.rpc.test/",
          TEST_MIGRATIONS: await readD1Migrations(migrationsDir),
        },
      },
    }),
  ],
  test: { setupFiles: ["./test/apply-migrations.ts"] },
}));
