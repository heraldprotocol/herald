import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import { noComments } from "../no-comments.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: "ts" } } });
const root = "/repo";
const filename = "/repo/src/thing.ts";
const noBaseline = [{ root, baseline: {} }];
const baselineOfTwo = [{ root, baseline: { "src/thing.ts": 2 } }];

ruleTester.run("no-comments", noComments, {
  valid: [
    { code: "export const a = 1;", filename, options: noBaseline },
    { code: "// @ts-expect-error\nexport const a: number = '1';", filename, options: noBaseline },
    { code: "// @ts-check\nmodule.exports = {};", filename, options: noBaseline },
    {
      code: "/** @type {import('x').Config} */\nexport default {};",
      filename,
      options: noBaseline,
    },
    { code: '/// <reference types="node" />\nexport {};', filename, options: noBaseline },
    {
      code: "// oxlint-disable-next-line no-console\nconsole.log(1);",
      filename,
      options: noBaseline,
    },
    { code: "// one\n// two\nexport {};", filename, options: baselineOfTwo },
    {
      code: "// elsewhere\nexport {};",
      filename: "/repo/src/other.ts",
      options: [{ root, baseline: { "src/other.ts": 1 } }],
    },
  ],
  invalid: [
    {
      name: "a line comment in a file with no baseline",
      code: "// Adds one.\nexport const add = (n: number) => n + 1;",
      filename,
      options: noBaseline,
      errors: [{ messageId: "comment", line: 1 }],
    },
    {
      name: "a block comment and a trailing comment",
      code: "/** The answer. */\nexport const a = 42; // forty-two",
      filename,
      options: noBaseline,
      errors: [
        { messageId: "comment", line: 1 },
        { messageId: "comment", line: 2 },
      ],
    },
    {
      name: "a file above its baseline reports every comment",
      code: "// one\n// two\n// three\nexport {};",
      filename,
      options: baselineOfTwo,
      errors: [
        { messageId: "comment", line: 1 },
        { messageId: "comment", line: 2 },
        { messageId: "comment", line: 3 },
      ],
    },
    {
      name: "a file below its baseline asks to lower it",
      code: "// one\nexport {};",
      filename,
      options: baselineOfTwo,
      errors: [{ messageId: "staleBaseline", data: { count: "1", allowed: "2" } }],
    },
  ],
});
