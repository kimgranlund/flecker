---
title: ADR-0016 Biome for linting and formatting
status: accepted
updated: 2026-12-07
deciders: project lead
related: [Q-013, ADR-0011, NFR-052]
---

# ADR-0016: Lint and format with Biome

## Context
The build order puts linting in M0's CI, but [ADR-0011](ADR-0011-repo-tooling.md) named no
linter ([Q-013](open-questions.md#q-013)). The repo is on TypeScript 7, which has no
compiler API. typescript-eslint would need a TypeScript 6 compatibility package next to it,
the same workaround that already failed for tsup's declaration build.

## Decision
We will use Biome, pinned to an exact version, as the single linter and formatter for code
and config files. It uses the recommended rule set, 2-space indent, 100-column lines and
single quotes. Markdown, `docs/` and `.claude/` are excluded. CI runs `biome ci`
(`pnpm lint`); `pnpm lint:fix` applies safe fixes.

## Consequences
- Good: one fast tool with one config; no dependency on the TypeScript compiler API.
- Bad / costs: fewer rules than ESLint and limited type-aware checks. No built-in rule requires doc comments on exports.
- Follow-ups: NFR-052 (a doc comment and example on every public API) gets its own small check by M8, like `tools/check-core-deps.mjs`. Markdown stays under `tools/check_docs.py`, not Biome.

## Alternatives
| Option | Why not |
|---|---|
| ESLint + Prettier | Needs the TS 6 compiler API on TypeScript 7; two tools and several plugins to keep in step |
| TypeScript checks only until M8 | No consistent formatting; reformatting later means one large, noisy commit |
