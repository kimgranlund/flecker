---
title: Traceability matrix
status: draft
updated: 2026-12-10
related: [02-requirements/functional, 02-requirements/non-functional, 04-plans/milestones]
---

# Traceability

Every *must* requirement maps to a spec and a milestone. Update this file in the same
change as any requirement, spec scope or milestone edit.

## Functional

| Requirement | Spec | Milestone |
|---|---|---|
| FR-001 – FR-004 | runtime-lifecycle | M1 (`setScene` as a full re-prepare; background swap in M6); `warn` event M2 |
| FR-005 | scheduler; `e2e/m6.spec.ts` | M6 |
| FR-010, FR-011 | scene-api | M3 |
| FR-012 | plugin-api | M3 |
| FR-013 | quality-tiers | M5 |
| FR-014 | plugin-api | M3 |
| FR-015 | clock-timeline | M3 |
| FR-016 | scene-api | M3 |
| FR-017 | glsl-linker | M2 (linker), M3 (shared by every pass of a set) |
| FR-018 | scene-api | M5 |
| FR-020 – FR-022, FR-024 | clock-timeline, runtime-lifecycle | M1 |
| FR-023 | clock-timeline, [ADR-0035](../06-decisions/ADR-0035-timeline-keyframes.md); `packages/core/test/timeline.test.ts`, `e2e/m8-timeline.spec.ts`, allocation in `e2e/m5-perf.spec.ts` | M8 |
| FR-030 – FR-032 | pass-graph, scene-api, [ADR-0024](../06-decisions/ADR-0024-state-buffers-signals-density.md) | M4 |
| FR-033 – FR-035 | signals, plugin-api | M4 |
| FR-036 – FR-039 | [pointer-physics plan](../04-plans/pointer-physics-plan.md), signals, pass-graph, plugin-api | M11 |
| FR-040, FR-041 | pass-graph | M4 (draw in M3) |
| FR-042 | plugin-api | M3 (`depthPoint`, `flatPoint`), M5 (`glowPoint`) |
| FR-043, FR-045 | color-and-blending, scene-api | M3 (sRGB per draw; present pass M5) |
| FR-044 | pass-graph | M1 |
| FR-046, FR-047 | [mesh shading plan](../04-plans/mesh-shading-plan.md), [ADR-0044](../06-decisions/ADR-0044-normals-in-extra.md), plugin-api, scene-api, glsl-linker; `packages/std/test/mesh.test.ts`, `scene.test.ts`, `json.test.ts`, `e2e/m14-light.spec.ts`; M14 done 2026-12-10 | M14 |
| FR-050 – FR-055 | runtime-lifecycle | M1 |
| FR-056 | quality-tiers | M5 |
| FR-060, FR-061, FR-064 | params | M2; FR-060 literal lint on `@flecker/std` from M3 |
| FR-062 | scheduler, [ADR-0030](../06-decisions/ADR-0030-background-swaps-warm-off-screen.md); `e2e/m6.spec.ts`, `e2e/m6-perf.spec.ts` | M6 |
| FR-063 | params, scene-api; `packages/std/test/json.test.ts`, `packages/core/test/presets.test.ts`, `e2e/m6.spec.ts` | M6 |
| FR-070 – FR-073 | plugin-api, glsl-linker | M2 |
| FR-080 – FR-082 | adapters; `e2e/adapters.spec.ts`, `e2e/next.spec.ts`, `packages/react/test/ssr.test.tsx`, `e2e/demo.spec.ts` | M6 |
| FR-090 – FR-093 | devtools, clock-timeline, runtime-lifecycle; [tooling plan](../04-plans/tooling-plan.md); `e2e/m8-hooks.spec.ts` (ADR-0034: `player.debug` and the scene event; also on `chromium-gpu`), `e2e/m8-poster.spec.ts` (FR-093), `e2e/m8-devtools.spec.ts` (`@flecker/devtools` Params, Timeline and Presets panels: FR-090, FR-092; Graph, Perf and GLSL panels: FR-091, GPU times on `chromium-gpu`) | M8 |
| FR-094 – FR-095 | [ADR-0037](../06-decisions/ADR-0037-scene-authoring-loop.md), the `particle-scene` skill; `tools/bake-preset.mjs` (`tools/lib/bake.test.mjs`), `tools/check-scene.mjs` (`tools/lib/check.test.mjs`); the lit-pixel helper `e2e/lit.ts` is shared with `e2e/m9-site.spec.ts`; built 2026-12-10 after M10 | — |
| FR-096 | [ADR-0040](../06-decisions/ADR-0040-front-door.md); `README.md`, `llms.txt`, `AGENTS.md` (140-line budget; history in `docs/04-plans/milestone-notes.md`), `tools/check-front-door.mjs` (`pnpm check:front`, in verify; `tools/lib/front-door.test.mjs`); built 2026-12-10 | — |
| FR-100 – FR-103 | [showcase plan](../04-plans/showcase-plan.md), plugin-api, scheduler; `packages/std/test/scene.test.ts`, `packages/std/test/json.test.ts`, `e2e/m7.spec.ts`, `e2e/demo.spec.ts` (gallery), `e2e/m7-perf.spec.ts` (FR-100 swaps on the GPU), `e2e/m7-flow.spec.ts` (FR-103: `flow` against a CPU reference), `e2e/m7-tide.spec.ts` (grid, ripples, drops on touch), `e2e/m7-attractor.spec.ts` (FR-103: attractors against a CPU reference), `e2e/m7-text.spec.ts` (FR-101: points on the font's ink, same across loads); all five showcase scenes built; M7 done 2026-12-08 | M7 |
| FR-104 – FR-106 | [sources plan](../04-plans/sources-plan.md), [ADR-0038](../06-decisions/ADR-0038-sources-loaded-by-std.md), plugin-api, scene-api; `packages/std/test/sources.test.ts`, `packages/std/test/load-sources.test.ts`, `packages/std/test/scene.test.ts`, `packages/std/test/json.test.ts`, `e2e/m10-sources.spec.ts`, `e2e/m9-site.spec.ts` (examples), `e2e/demo.spec.ts` (Dandelion); M10 done 2026-12-10 | M10 |
| FR-107 – FR-109 | [mesh sources plan](../04-plans/mesh-sources-plan.md), [ADR-0043](../06-decisions/ADR-0043-mesh-sources.md), plugin-api, scene-api; `packages/std/test/mesh.test.ts`, `scene.test.ts`, `json.test.ts`, `e2e/m13-mesh.spec.ts` | M13 |
| FR-110 – FR-113 | [docs-site plan](../04-plans/docs-site-plan.md), [ADR-0036](../06-decisions/ADR-0036-docs-site-built-in-repo.md) | M9 |
| FR-114 | [ADR-0042](../06-decisions/ADR-0042-docs-site-on-github-pages.md), [first-publish plan](../04-plans/first-publish-plan.md); `tools/publish-site.mjs`, tested in `tools/lib/publish.test.mjs` and by its dry run (`e2e/m9-site.spec.ts` under `/flecker/`) | M12 |

## Non-functional

| Requirement | Verified in | Milestone |
|---|---|---|
| NFR-001, NFR-003 | `e2e/m5-perf.spec.ts` on the reference scene: per-frame JS (all browsers), GPU timer queries (`chromium-gpu` project); throttled profile in M5 task 9 | M5 |
| NFR-002 | Trace on a mid phone (`examples/m7/trace.html`) | deferred from M6 (2026-12-08) |
| NFR-005 | `e2e/player.spec.ts` (off-screen, hidden, reduced motion: no frames) and `e2e/m4-nfr.spec.ts` (idle pointer: no simulate pass) | M4, M5 |
| NFR-004 | scheduler tests; `e2e/m5-perf.spec.ts` (70k + 4k reference start-up) | M2 (harness), M5 (budget) |
| NFR-006 | `e2e/m5-perf.spec.ts` sampling heap profile ([ADR-0027](../06-decisions/ADR-0027-frame-loop-allocation-budget.md)); `PP_SOAK=1` for 60 s | M5 |
| NFR-010 – NFR-012 | size-limit in `pnpm verify` | M0, every milestone; NFR-011 per plugin from M3 |
| NFR-013 | size-limit in `pnpm verify` (one entry per adapter) | M6 |
| NFR-020 – NFR-023 | Playwright browser matrix (Edge with `PP_EDGE=1`; iOS by WebKit emulation plus a Simulator check, ADR-0017); NFR-023 by `examples/m7/element.html` (import map, no bundler) in `e2e/demo.spec.ts` | M1 onward; CDN page M6 |
| NFR-030 – NFR-033 | a11y checks | M1 |
| NFR-040, NFR-041 | Failure + leak tests | M1 (lifecycle), M2 (shaders) |
| NFR-042 | Position capture compared bit-exact, plus small golden images per browser | M3 |
| NFR-050, NFR-051, NFR-053 | Types, lint, error tests | M2 onward |
| NFR-052 | `pnpm check:api` in `pnpm verify` (`tools/check-api-docs.mjs`: every export of a package entry has a doc comment, and every value an `@example`; its `--self-test` shows it fails on each kind of gap) | M8 |
