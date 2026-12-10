---
title: ADR-0023 Raise the core size budget to 35 KB
status: accepted
updated: 2026-12-08
deciders: project lead
related: [Q-014, NFR-010, NFR-012, ADR-0009, ADR-0022, specs/architecture]
---

# ADR-0023: Raise the core size budget to 35 KB, with the compiler still in core

## Context
- NFR-010 capped `@flecker/core` (runtime + compiler + WebGL2 backend) at 25 KB min+gzip.
- M3 took core from 13.45 to 20.0 KB: the particle compiler, `draw` passes, attribute buffers and position capture ([Q-014](open-questions.md#q-014)).
- M4 (pass graph, render targets, `simulate`, `density`, signals), M5 (tiers, present pass, adaptive downgrade) and M6 (scene swaps, presets) still have to land in core.
- Measured savings from trimming are small: position capture about 0.5 KB, error-message text about 0.8 KB.
- Every scene today is compiled in the browser, so splitting the compiler out would not shrink what a typical page loads until a build-time precompile step exists.

## Decision
We will raise NFR-010 to ≤ 35 KB min+gzip for `@flecker/core`, still counting runtime, compiler and WebGL2 backend together. We will not split the compiler into its own entry or package.

## Consequences
- Good: no refactor before M4; one import keeps working for every page; the budget still fails `pnpm verify` when exceeded.
- Bad / costs: every page pays for the compiler, about 40 % more than the old cap; precompiled scenes can't shed it.
- Follow-ups: if core passes about 30 KB before M6, reopen the split (a precompile step plus a runtime-only entry). Capture and production-message trimming stay available as small savings.

## Alternatives
| Option | Why not |
|---|---|
| Split the compiler into its own entry or package | Needs a precompile step to pay off, and about a day of refactoring in M4; not worth it yet |
| Trim only (capture entry, short messages) | Saves about 1.3 KB, not enough for M4–M6 |
| Decide after M4 | M4's code might land in the wrong place, and verify would fail mid-milestone |
