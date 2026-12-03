import { relative } from "node:path";
import { definePlugin, defineRule } from "vite-plus/lint/plugins";

const directive =
  /^(?:\s*@ts-(?:check|nocheck|expect-error|ignore)\b|\s*(?:eslint|oxlint)-(?:disable|enable)|\/\s*<reference\s|\*\s*@type\s*\{.*\}\s*$)/s;

function parseOptions(options: ReadonlyArray<unknown>) {
  const [first] = options;
  if (
    typeof first !== "object" ||
    first === null ||
    !("root" in first) ||
    typeof first.root !== "string"
  ) {
    throw new TypeError("herald/no-comments needs { root, baseline } options.");
  }
  const baseline = new Map<string, number>();
  if ("baseline" in first && typeof first.baseline === "object" && first.baseline !== null) {
    for (const [file, count] of Object.entries(first.baseline)) {
      if (typeof count === "number") {
        baseline.set(file, count);
      }
    }
  }
  return { root: first.root, baseline };
}

export const noComments = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Ban code comments, except tool directives, above a per-file baseline." },
    messages: {
      comment:
        "Comments are banned ({{count}} in this file, baseline {{allowed}}). Put a decision in docs/adr/ and a known shortcut in a GitHub issue; the delete-comment skill walks through it.",
      staleBaseline:
        "This file has {{count}} comments, below its baseline of {{allowed}}. Lower its entry in tools/lint/comment-baseline.json to {{count}}, and remove the entry once it reaches 0.",
    },
    schema: [
      {
        type: "object",
        properties: {
          root: { type: "string" },
          baseline: { type: "object", additionalProperties: { type: "integer", minimum: 1 } },
        },
        required: ["root", "baseline"],
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { root, baseline } = parseOptions(context.options);
    return {
      Program(node) {
        const comments = context.sourceCode
          .getAllComments()
          .filter((comment) => !directive.test(comment.value));
        const allowed = baseline.get(relative(root, context.filename)) ?? 0;
        const data = { count: String(comments.length), allowed: String(allowed) };
        if (comments.length > allowed) {
          for (const comment of comments) {
            context.report({ loc: comment.loc, messageId: "comment", data });
          }
        } else if (comments.length < allowed) {
          context.report({ node, messageId: "staleBaseline", data });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "herald" },
  rules: { "no-comments": noComments },
});
