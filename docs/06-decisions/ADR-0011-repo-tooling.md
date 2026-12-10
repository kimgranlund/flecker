---
title: ADR-0011 pnpm monorepo with tsup, Vitest, Playwright, size-limit and Changesets
status: accepted
updated: 2026-12-07
deciders: project lead
related: [Q-003, NFR-010, NFR-012, NFR-020, specs/architecture, 04-plans/build-order]
---

# ADR-0011: Repo shape and tooling

## Context
The engine ships as several packages (core, std, adapters, devtools), each with a strict
size budget (NFR-010, NFR-012), and must be tested across a browser matrix (NFR-020).
No tooling could be added until this was settled ([Q-003](open-questions.md#q-003)).

## Decision
We will use a pnpm workspace monorepo in TypeScript (ESM only), build packages with tsup,
unit-test with Vitest, run the browser matrix with Playwright, enforce size budgets with
size-limit in CI, and version and publish with Changesets.

## Consequences
- Good: strict workspace isolation and filtering; fast builds; size budgets fail CI, not reviews.
- Bad / costs: contributors need pnpm; tsup gives less control over output than raw Rollup.
- Follow-ups: M0 scaffolds this stack and the CI matrix. If tsup's output ever blocks a size budget, switch that package to Rollup under a new ADR.

## Alternatives
| Option | Why not |
|---|---|
| Rollup instead of tsup | More configuration for the same output at our scale |
| npm or Bun workspaces | Weaker filtering and isolation than pnpm |
| Jest | Slower and needs extra ESM configuration compared with Vitest |
