---
name: delete-comment
description: "Sort every code comment into Tautology, Excuse, Stale or Decision Record, then delete it, file an issue for it, or move it into an ADR, and lower the comment baseline."
disable-model-invocation: true
---

Code in this repo carries no comments. The `herald/no-comments` lint rule (`tools/lint/no-comments.ts`) enforces that, above a per-file ratchet in `tools/lint/comment-baseline.json`. This skill clears comments and tightens the ratchet. Scope is the files or folders the user names, or the whole repo.

Read `GLOSSARY.md` and `docs/adr/` first: issues and ADRs use the glossary's terms.

## 1. Inventory

Tool directives are code, not comments, so leave them out: `@ts-check`, `@ts-expect-error`, `/** @type {…} */`, `eslint-`/`oxlint-` disable directives, `/// <reference …>` and `// SPDX-License-Identifier`.

- **TypeScript and JavaScript:** save `tools/lint/comment-baseline.json`, replace its contents with `{}`, and run `vp lint`. Every `herald(no-comments)` error is one comment. Restore the file afterwards.
- **Everything else:** `git grep -nE '^\s*(#|//)' -- '*.sol' '*.toml' '*.yaml' '*.yml' '.gitignore' '**/.gitignore'`, plus trailing comments in those files.
- **Out of scope:** vendored skills (`.agents/`, `.claude/`, `.kiro/skills/`), generated files (`routeTree.gen.ts`, `.cloudflare/`, `contracts/dependencies/`), and Markdown.

**Done when** you have a table with one row per comment, giving `file:line` and its text.

## 2. Categorise

Give each comment exactly one category:

- **Tautology:** repeats what the code, a name, a rule's message, `GLOSSARY.md` or a README already says.
- **Stale:** describes code, a template or a plan that no longer applies. Commented-out code counts too.
- **Excuse:** explains away a workaround or shortcut, such as "X can't do Y, so…", "fails under…", or "arrives with the … ticket". Fixing it would make the comment unnecessary.
- **Decision Record:** a non-obvious, deliberate choice that a reader would otherwise "fix": a deviation from the obvious path, a rejected alternative, or a constraint the code can't show.

Ask whether the comment goes away if the code improves. If it does, it's an Excuse. If the choice would still stand, it's a Decision Record.

**Done when** every row has a category and a one-line reason.

## 3. Act

- **Tautology and Stale:** delete the comment.
- **Excuse:** delete the comment, then track the fix.
  - Search open issues first: `gh issue list --search "<terms>"`. If an existing ticket already covers the fix, cite it instead of filing a duplicate.
  - Otherwise file an issue, following `docs/agents/issue-tracker.md`, with the label `needs-triage`. The body has three sections: **Problem** (the exact workaround, with file paths and any error text), **Fix**, and **Done when** (checkable).
  - Link each issue you file.
- **Decision Record:** move it into `docs/adr/`. Follow the format in `.agents/skills/domain-modeling/ADR-FORMAT.md` (next number, one short paragraph, Considered Options only when worth it).
  - If the decision is too small for an ADR of its own, add it as a Consequence of the closest existing ADR.
  - Add any new ADR to the Decisions table in `docs/plan/INDEX.md`.
  - If a README also explains the decision, replace that explanation with a link to the ADR.

Delete any blank lines a removed comment leaves behind. Change nothing but comments, so behaviour stays the same.

**Done when** each row's action is complete: the comment is gone, and any issue or ADR exists.

## 4. Ratchet

For every file you cleared, lower its count in `tools/lint/comment-baseline.json` to the comments that remain, and remove the entry once it reaches 0. Never raise a count or add an entry: a file at its baseline must not gain comments. Lint fails on any entry above the real count, and `tools/lint/tests/comment-baseline.test.ts` fails on entries for deleted files.

**Done when** `vp check` reports no `herald(no-comments)` errors.

## 5. Verify and report

Run `vp run ready`. Then report:

- the table of comments, each with its category and action;
- the issues and ADRs you created, as links;
- the lines shed, from `git diff --numstat` over the files you touched (deleted minus added), excluding the new ADRs and issues.
