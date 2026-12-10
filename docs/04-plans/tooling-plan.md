---
title: Tooling plan — devtools, keyframes and posters (M8)
status: accepted
updated: 2026-12-08
owner: project lead
related: [04-plans/milestones, 04-plans/build-order, specs/devtools, specs/clock-timeline]
---

# Tooling plan (M8)

> Approved 2026-12-08. The requirements are FR-023 and FR-090 – FR-093 in
> [functional](../02-requirements/functional.md), and NFR-052 in
> [non-functional](../02-requirements/non-functional.md). No open question blocks M8.

## Goal
Edit any scene live, see what it costs, and take its state out of the browser: a devtools
overlay generated from the data the runtime already has, preset export, posters and timeline
keyframes. The milestone's demo edits every reference-hero param live, round-trips a preset
and saves a poster PNG.

## Order of work

| # | Task | Requirements | Acceptance check |
|---|---|---|---|
| 1 ✓ | Devtools hooks in core ([ADR-0034](../06-decisions/ADR-0034-devtools-inspection-hooks.md)): read the compiled scene and param schemas, per-pass GPU timing, an event when a new compile becomes current | FR-090, FR-091 | Core stays ≤ 35 KB (aim ≤ 1 KB added); no timer query is made while timing is off; e2e reads programs, passes and params and gets GPU times where the extension exists |
| 2 ✓ | `player.poster(t, { width, height, dpr })` | FR-093 | e2e decodes the PNG and matches the frame after `seek(t)` within a tolerance; the canvas keeps drawing during and after |
| 3 ✓ | `timeline: { path: [[t, value, ease?], …] }` on the scene ([ADR-0035](../06-decisions/ADR-0035-timeline-keyframes.md)) | FR-023 | Unit test of values at given times; a colour animates over 5 s with no `compileShader` call; the allocation budget holds |
| 4 ✓ | `@flecker/devtools`: Params, Timeline and Presets panels | FR-090, FR-092 | e2e edits every reference-hero param live with no errors; export → load round-trips |
| 5 ✓ | Graph, Perf and GLSL panels | FR-091 | Shown in the example; GPU ms in `chromium-gpu`; GLSL lines marked by plugin |
| 6 ✓ | `tools/check-api-docs.mjs` in `pnpm verify` | NFR-052 | Verify fails on an export without a doc comment and an `@example` |
| 7 ✓ | Devtools in the gallery behind `?devtools`; close M8 | — | `pnpm verify` green; specs `implemented` |

## Decisions taken with the plan
- **Devtools styles itself.** Panels are plain DOM in a shadow root with their own small
  stylesheet. Nowind stays page-only: library packages never import it
  ([ADR-0025](../06-decisions/ADR-0025-nowind-for-ui.md)), and page CSS doesn't reach into a
  shadow root.
- **No live mode in M8.** [ADR-0004](../06-decisions/ADR-0004-glsl-codegen.md)'s live mode
  (every shape behind a branch) would grow core, and shape changes already rebuild in the
  background without dropped frames since M6 (FR-062). It stays available for later.
- **Out of scope:** a docs site (no requirement asks for one), and the params features marked
  *not yet* in [params](../03-specs/params.md) (`alias`, `perFrame`, `migrate`, the zod
  bridge). Keyframes write through existing param paths.
- **Spec fix:** the keyframe example in [clock-timeline](../03-specs/clock-timeline.md)
  animated `scene.timeScale`, which isn't a param; it uses a look param instead.
