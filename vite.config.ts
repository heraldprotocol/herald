import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";
import commentBaseline from "./tools/lint/comment-baseline.json" with { type: "json" };

const vendoredSkills = [".agents/**", ".claude/**", ".kiro/skills/**"];

const vendoredComponents = ["apps/dashboard/src/components/ui/**"];

const generated = [
  "**/.cloudflare/**",
  "**/routeTree.gen.ts",
  "contracts/dependencies/**",
  "packages/db/migrations/**",
];

export default defineConfig({
  fmt: {
    ignorePatterns: [...vendoredSkills, ...generated],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      ...vendoredSkills,
      ...vendoredComponents,
      ...generated,
    ],
    options: { typeCheck: true },
    jsPlugins: [
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
      { name: "herald", specifier: "./tools/lint/no-comments.ts" },
    ],
    rules: {
      "no-console": ["error", { allow: ["error"] }],
      "typescript/no-non-null-assertion": "off",
      "vite-plus/prefer-vite-plus-imports": "error",
      "herald/no-comments": ["error", { root: import.meta.dirname, baseline: commentBaseline }],
    },
    overrides: [
      {
        files: ["**/cloudflare.config.ts"],
        rules: { "import/no-namespace": "off" },
      },
      {
        files: ["**/*.ts", "**/*.tsx"],
        excludeFiles: ["**/tests/**", "**/test/**", "**/*.test.ts", "**/*.test.tsx"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              paths: [
                { name: "@total-typescript/shoehorn", message: "shoehorn is for tests only." },
              ],
            },
          ],
        },
      },
    ],
  },
  test: {
    projects: [
      "apps/*/vite.config.ts",
      { test: { name: "packages", include: ["packages/*/tests/**/*.test.ts"] } },
      { test: { name: "tools", include: ["tools/*/tests/**/*.test.ts"] } },
    ],
  },
  run: {
    cache: true,
  },
});
