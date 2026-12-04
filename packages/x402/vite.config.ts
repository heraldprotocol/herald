import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["index.ts"],
    dts: true,
    deps: { onlyBundle: ["viem"] },
  },
});
