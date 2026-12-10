---
title: Build order
status: draft
updated: 2026-12-08
owner: project lead
related: [04-plans/milestones, 02-requirements/traceability]
---

# Build order

## Goal
Reach a v1 that rebuilds the reference hero from a scene file ([reference plan](reference-scene-plan.md)),
built bottom-up so each phase leaves something that runs and is tested.

## Principles
1. **Vertical slices over layers in isolation.** Each phase ends with a demo page.
2. **The runtime shell comes first.** Lifecycle bugs are the most expensive to retrofit.
3. **Hard-code, then generalise.** Phase 3 starts with one hand-written shader, then moves it behind the linker.
4. **The reference scene is the acceptance test** from M3 on; it gets more faithful each phase.

## Phases

| # | Phase | Deliverables | Exit criteria | Reqs |
|---|---|---|---|---|
| 0 | **Foundations** | Repo ([ADR-0011](../06-decisions/ADR-0011-repo-tooling.md)), TS config, local checks (lint, types, unit, size-limit, Playwright matrix), docs in repo | `pnpm verify` green on an empty package; size budget enforced | NFR-010–012, NFR-020 |
| 1 | **Runtime shell** | `createPlayer`, state machine, frame loop, sizing/DPR, visibility, reduced motion, context loss/restore, snapshot, reveal + `ready`, clock (elapsed/scene time), minimal WebGL2 backend, `raw` pass | A raw pass draws a full-screen gradient; all lifecycle tests pass; leak test passes | FR-001–004, 020–022, 024, 044, 050–055, NFR-030–032, 041 |
| 2 | **Params, linker, IR** | `p.*` builders, param store, `define*` + registry, GLSL tokenizer/linker with namespacing + helpers + source maps, IR types, scheduler with parallel compile | Two instances of one test plugin link without collisions; `params.set` updates without recompile; broken shader yields annotated `error` | FR-017, 060, 061, 064, 070–073, NFR-004, 040, 050, 053 |
| 3 | **Particles and shapes** | Attribute generators (seeded), particle sets, pipes, `shape`, `sequence` + `polarLerp`, `scale`, `intro` + `screenField`, `draw` pass, `flatPoint` and `depthPoint` looks, sRGB encode per draw (the present pass and ADR-0007 acceptance are phase 5) | Reference shapes morph on a 26 s cycle with intro; golden images stable | FR-010–012, 014–017, 042 (`glowPoint` in 5), 043, 045, NFR-011, NFR-042 |
| 4 | **State, signals, graph** | Pass graph ordering + targets + ping-pong, `simulate`, `scatter` sim with `sleepWhen`, `density` pass, `pointerTrail`/`pointer`/`viewport`/`scroll` signals, `displace`, `repel` | Pointer scatter matches reference feel; sim sleeps after 3 s idle | FR-030–035, 040, 041, NFR-005 |
| 5 | **Reference parity and performance** | Sparks set (`emitFrom`, `drift`, `glowPoint`), present pass (ADR-0007), tier probe + tables + fallback + poster, perf pass (uniform diffing, zero-alloc loop), adaptive downgrade (on by default, ADR-0015) | Reference scene meets NFR-001/002; parity checklist signed off | FR-013, 018, 056, NFR-001–003, 005, 006 |
| 6 | **Integration** | Vanilla/element/React adapters, JSON scenes + presets, `setScene`, background recompile with atomic swap | Next.js example with SSR; JSON scene loads with custom plugin; structural edit causes no long task | FR-005, 062, 063, 080–082, NFR-023 |
| 7 | **Showcase** | A gallery page of original scenes as JSON, the `@flecker/std` plugins they need (sampled text, flow, galaxy, colour ramps), scene switching by background swap ([showcase plan](showcase-plan.md)) | Every gallery scene loads from JSON, swaps without a long task and passes the browser matrix | FR-100 – FR-103 |
| 8 | **Tooling and polish** | Devtools panels, live mode, timeline keyframes, posters | Edit every reference param live; export/import preset; poster PNG | FR-023, 090–093, NFR-052 |
| 9 | **Docs site** | API reference from doc comments, std plugin catalogue with params from schemas, live examples, guide pages ([docs-site plan](docs-site-plan.md), [ADR-0036](../06-decisions/ADR-0036-docs-site-built-in-repo.md)) | Every public export documented; every std plugin in a live example that reaches `ready`; `pnpm verify` green | FR-110 – FR-113 |

## Dependency graph
```
0 ─► 1 ─► 2 ─► 3 ─► 4 ─► 5 ─► 6 ─► 7 ─► 8 ─► 9
               │         ▲
               └── colour pipeline ADR-0007 must be accepted before 5
```
Phases 7 and 8 can overlap: the showcase needs no devtools, and devtools can edit any gallery scene.

## Risks
| Risk | Mitigation |
|---|---|
| GLSL linker grows complex | Keep the placeholder set small; tokenizer only, no parser; golden tests on linked output |
| Safari half-float quirks | Phase 1 backend tests on iOS from day one (NFR-021) |
| Perf regressions from generality | Benchmark the reference scene in `pnpm verify` from phase 3 (GPU timer where available) |
| Scope creep into a general 3D engine | Non-goals in [vision](../00-overview/vision.md); new features need an FR |
