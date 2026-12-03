import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import baseline from "../comment-baseline.json" with { type: "json" };

const root = join(import.meta.dirname, "../../..");

test("every comment baseline entry names a file that still exists", () => {
  const missing = Object.keys(baseline).filter((file) => !existsSync(join(root, file)));

  expect(missing).toEqual([]);
});
