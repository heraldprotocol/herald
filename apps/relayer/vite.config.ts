import { cloudflare } from "@cloudflare/vite-plugin";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

const migrationsDir = new URL("../../packages/db/migrations", import.meta.url).pathname;

export default defineConfig(async () => ({
  plugins: [
    cloudflare(),
    cloudflareTest({
      config: true,
      remoteBindings: false,
      miniflare: {
        bindings: {
          TURNSTILE_SECRET_KEY: "turnstile-test-secret",
          TEST_MIGRATIONS: await readD1Migrations(migrationsDir),
        },
      },
    }),
  ],
  test: { setupFiles: ["./test/apply-migrations.ts"] },
}));
