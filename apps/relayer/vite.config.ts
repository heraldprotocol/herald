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
        bindings: {
          TURNSTILE_SECRET_KEY: "turnstile-test-secret",
          TEST_MIGRATIONS: await readD1Migrations(migrationsDir),
        },
      },
    }),
  ],
  test: { setupFiles: ["./test/apply-migrations.ts"] },
}));
