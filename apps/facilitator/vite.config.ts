import { cloudflare } from "@cloudflare/vite-plugin";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { migrationsDir } from "@hrld/db/migrations";
import { defineConfig } from "vite-plus";

const rpcUrls = Object.fromEntries(
  [
    "BASE",
    "ARBITRUM",
    "ARC",
    "ROBINHOOD",
    "MONAD",
    "BASE_SEPOLIA",
    "ARBITRUM_SEPOLIA",
    "ARC_TESTNET",
  ].map((chain) => [
    `RPC_${chain}`,
    `https://rpc.${chain.toLowerCase().replaceAll("_", "-")}.test`,
  ]),
);

export default defineConfig(async () => ({
  plugins: [
    cloudflare(),
    cloudflareTest({
      config: true,
      remoteBindings: false,
      miniflare: {
        bindings: {
          ...rpcUrls,
          FACILITATOR_KEY: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
          TEST_MIGRATIONS: await readD1Migrations(migrationsDir),
        },
      },
    }),
  ],
  test: { setupFiles: ["./test/apply-migrations.ts"] },
}));
