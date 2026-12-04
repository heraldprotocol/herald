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
          ENS_GATEWAY_SIGNER_KEY:
            "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
          TEST_MIGRATIONS: await readD1Migrations(migrationsDir),
        },
      },
    }),
  ],
  test: { setupFiles: ["./test/apply-migrations.ts"] },
}));
