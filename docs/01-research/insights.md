---
title: Insights — patterns to adopt and avoid
status: final
updated: 2026-12-07
related: [01-research/reference-hero-notes]
---

# Insights

Each insight has an ID (`I-nn`) so requirements and ADRs can cite it.

## Adopt

| ID | Insight | Where it lands |
|---|---|---|
| I-01 | **Position as a pure function of (attributes, time).** No CPU per-particle work; enables seek and posters. | [ADR-0002](../06-decisions/ADR-0002-stateless-position.md), FR-010 |
| I-02 | **State only where interaction needs it**, in a ping-pong texture, and let it sleep when idle. | FR-030, [pass-graph](../03-specs/pass-graph.md) |
| I-03 | **Low-discrepancy (Halton) surface coordinates** give even coverage at any count. | FR-012, attribute generators |
| I-04 | **Separate direction/radius interpolation** for morphs avoids centre collapse. | `polarLerp` morph, FR-015 |
| I-05 | **Density splat → log brightness** gives glow for the cost of one tiny pass. | FR-041 |
| I-06 | **Fake depth via size/alpha** removes the need for a depth buffer with points. | `depthPoint` look |
| I-07 | **Per-particle random impulse angle** reads as "scatter", which looks better than radial push. | `scatter` simulation |
| I-08 | **Staged start-up + parallel shader compile** keeps the main thread smooth. | [scheduler](../03-specs/scheduler.md), NFR-004 |
| I-09 | **Snapshot to `<img>` on pagehide** prevents blank frames on bfcache/tab return. | FR-053 |
| I-10 | **Persist elapsed time across context restore** so intros don't replay. | FR-054 |
| I-11 | **Signal `ready` with a timeline timestamp** so page copy can sync its reveal. | FR-050 |
| I-12 | **Gate interaction on `(hover: hover) and (pointer: fine)`**. | [signals](../03-specs/signals.md) |
| I-13 | **CSS-pixel world units** with an ortho camera make layout and shader maths share coordinates. | [ADR-0005](../06-decisions/ADR-0005-css-pixel-units.md) |

## Avoid

| ID | Problem in the reference | Our answer |
|---|---|---|
| I-20 | Position code duplicated across 4 programs | GLSL linker emits one `position()` chunk reused by every pass ([ADR-0004](../06-decisions/ADR-0004-glsl-codegen.md)) |
| I-21 | ~60 magic constants in closure scope | Typed params with defaults, ranges, UI ([ADR-0006](../06-decisions/ADR-0006-params-single-source.md)) |
| I-22 | Shape set fixed by `if (shape == n)` | Codegen per scene; optional "live" branching mode |
| I-23 | Lifecycle code inside a React effect | Runtime owns lifecycle; adapters are thin ([ADR-0001](../06-decisions/ADR-0001-runtime-first-core.md)) |
| I-24 | Linear colours written to sRGB canvas without output transform | Explicit colour pipeline ([ADR-0007](../06-decisions/ADR-0007-color-pipeline.md)) |
| I-25 | Silent blank canvas on missing extensions | Tiered fallback incl. poster image ([quality-tiers](../03-specs/quality-tiers.md)) |
| I-26 | `Math.random()` for attributes | Seeded RNG for determinism ([ADR-0008](../06-decisions/ADR-0008-seeded-determinism.md)) |
| I-27 | Dead uniform (`uTargetColor`) | Linker warns on params that no chunk reads |
