import { cloudflare } from "@cloudflare/vite-plugin";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [cloudflare(), cloudflareTest({ config: true, remoteBindings: false })],
  test: { passWithNoTests: true },
});
