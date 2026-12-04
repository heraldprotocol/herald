import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

export default defineConfig(({ mode }) => ({
  plugins: [
    mode === "test"
      ? cloudflareTest({
          config: true,
          remoteBindings: false,
          main: fileURLToPath(import.meta.resolve("@tanstack/react-start/server-entry")),
        })
      : cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart(),
    react(),
  ],
  test: { passWithNoTests: true },
}));
