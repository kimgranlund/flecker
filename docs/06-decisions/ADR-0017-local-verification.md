---
title: ADR-0017 Local verification is the gate; no PRs or hosted CI
status: accepted
updated: 2026-12-07
deciders: project lead
related: [ADR-0011, ADR-0016, NFR-010, NFR-020, 04-plans/milestones]
---

# ADR-0017: Verify locally with `pnpm verify`

## Context
The milestones and build order assumed hosted CI (GitHub Actions) and pull requests as the
gate for "done". The project lead works alone and locally and prefers not to use PRs or
hosted CI. Edge isn't installed on the development machine.

## Decision
We will treat one local command, `pnpm verify`, as the gate for every milestone. It runs
lint, types, build, unit tests, the size budget, the zero-dependency check, the browser
smoke tests and the docs check. Work happens on local branches, with no pull requests.
The workflows in `.github/workflows/` stay in the repo for a future remote but are not relied on.
The Edge browser project runs only with `PP_EDGE=1`.

## Consequences
- Good: no dependency on a remote; one command gives the same answer every time.
- Bad / costs: nothing forces the checks to run, so run `pnpm verify` before every commit that claims a milestone. The Ubuntu/Linux paths and Edge are not exercised until Edge is installed or a remote CI is added.
- Follow-ups: install Edge locally (then `PP_EDGE=1 pnpm verify`) before NFR-020 is claimed for any milestone. Mobile Safari (iOS) needs a device or simulator plan by M1.

## Alternatives
| Option | Why not |
|---|---|
| Hosted CI with pull requests | The project lead's choice not to use them |
| Git pre-commit hook running `pnpm verify` | Slows every commit; can be added later if checks get skipped |
