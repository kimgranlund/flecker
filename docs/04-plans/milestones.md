---
title: Milestones
status: draft
updated: 2026-12-10
owner: project lead
related: [04-plans/build-order, 02-requirements/traceability]
---

# Milestones

Each milestone = one phase of the [build order](build-order.md), ending in a demo. Only the latest milestone's demo stays in `examples/`; earlier ones are in git history.
Mark `done` with the date when the exit criteria pass in `pnpm verify` ([ADR-0017](../06-decisions/ADR-0017-local-verification.md)).

| M | Name | Demo | Open questions to close | Status |
|---|---|---|---|---|
| M0 | Foundations | Empty package builds; `pnpm verify` green | — (Q-002, Q-003, Q-013 answered; Q-001 deferred to first publish) | done 2026-12-07 (Edge not yet run, see ADR-0017) |
| M1 | Runtime shell | Full-screen raw-pass gradient that pauses off-screen, survives `WEBGL_lose_context`, respects reduced motion, snapshots on hide | — (answered) | done 2026-12-07; signed off without Edge or real iOS Safari, which stay untested (NFR-020, ADR-0017) |
| M2 | Params + linker | Two namespaced test shapes; param slider changes colour without recompiling; annotated compile error | — (answered) | done 2026-12-07; shapes checked at linker level (drawn from M3); NFR-004 measured in Chromium only; Edge and real iOS Safari untested |
| M3 | Particles + shapes | 70k particles cycling shell → braid → saddle → lemniscate with intro | — (answered) | done 2026-12-07; parity 1–4 and 8 automated with our tolerances; `glowPoint` moved to M5; ADR-0021/0022 still proposed; Q-014 (core size) open for M4; Edge and real iOS Safari untested |
| M4 | State + signals | Pointer scatter and density glow | — | done 2026-12-07; `spring` deferred; density cost on a mid phone measured with Q-012 in M5; the density glow doesn't show on white particles, which waits for `glowPoint` in M5; Edge and real iOS Safari untested |
| M5 | Reference parity | Full reference hero rebuild at 60 fps on mid laptop; tier fallback with poster | Q-012; ADR-0007 accepted (after the present-pass measurement) | done 2026-12-08, signed off after the side-by-side review; Q-012 deferred to M6 with a trigger (no bake in M5); ADR-0007 accepted 2026-12-08 from the [M5 profile](../01-research/m5-profile.md). Measured on this Mac only (Apple M5 Max, CPU throttled 4×/6×, emulated viewports), so NFR-001/002 and ADR-0007 are confirmed on a mid laptop and a mid phone in M6 |
| M6 | Integration | Next.js page with `<Stage>`, web component page, JSON scene with custom plugin | — (Q-012, Q-015 deferred to the device traces) | done 2026-12-08. iOS Safari's engine checked in the iOS Simulator (NFR-020). The device traces (mid phone, mid laptop, a Low Power Mode iPhone, Edge) were deferred on 2026-12-08 to put the showcase first: Q-012 and Q-015 stay open, and NFR-001/002 and ADR-0007 stay unconfirmed on real devices until they run ([m6-device-traces](../01-research/m6-device-traces.md)) |
| M7 | Showcase | A gallery of original scenes, each a JSON scene, with new `@flecker/std` plugins where a scene needs them ([showcase plan](showcase-plan.md)) | — | done 2026-12-08: Galaxy, Currents, Tide, Attractor and Wordmark with the reference hero and tint sphere, switched with a fade; checked in `pnpm verify`'s browsers and on the iPhone simulator. No phone frame rates are claimed (the device traces are still deferred) |
| M8 | Tooling | Devtools editing the reference live; preset export; poster export ([tooling plan](tooling-plan.md)) | — | done 2026-12-08: `@flecker/devtools` (Params, Timeline, Presets, Graph, Perf, GLSL) edits every reference-hero param live and is in the gallery behind `?devtools`; presets export and load; `player.poster`; timeline keyframes; `pnpm check:api`. ADR-0004's live mode is not built |
| M9 | Docs site | A local site: API reference from doc comments, the std plugin catalogue with real params tables, live examples and guide pages ([docs-site plan](docs-site-plan.md)) | — (Q-020 only before publishing) | done 2026-12-08: `pnpm site` builds `site/dist/` in `pnpm verify`: an API page per package, the catalogue of 58 std plugins with params tables and a description per param, 11 live examples that between them use every plugin, and 5 guides whose code is tested files. Hosting is Q-020 |
| M10 | Sources | Particles from the author's own images and SVG drawings: a picture that assembles out of a cloud and a drawing drawn on stroke by stroke ([sources plan](sources-plan.md)) | — (Q-021, Q-022 answered by ADR-0038) | done 2026-12-10: `std/imagePoints`, `std/pathPoints`, `std/image`, `std/path` and `loadSources` from `@flecker/std/sources`; the catalogue at 62 std plugins; site examples `13-image`, `14-path` and `15-dandelion`; the gallery scene Dandelion from two original drawings |
| M11 | Pointer physics | Dandelion thrown, settling and swept by the pointer: springs with inertia and overshoot, a wake along the pointer's path, seeded masses ([pointer-physics plan](pointer-physics-plan.md)) | — (Q-023 answered by ADR-0041) | done 2026-12-10: `std/spring` (exact damped spring, path force, seeded mass, settle-aware sleep) with the helper `std/oscillate`; `pointerTrail` ages and `every`; `displace`'s `speedHighlight`; the catalogue at 64 std plugins; site example `16-pointer-physics`; Galaxy, Portrait, Wordmark and Dandelion on the spring |
| M12 | First publish | The docs site live on GitHub Pages and the repository public; the packages stay off npm ([first-publish plan](first-publish-plan.md)) | — (Q-020 answered by ADR-0042) | done 2026-12-10: the repository public as one fresh commit after the release audit; `tools/publish-site.mjs` builds, checks under `/flecker/` and pushes `gh-pages`; the site live at https://kimgranlund.github.io/flecker/; README.md and llms.txt link it |
| M13 | Mesh sources | Particles sampled from the surface of an original glTF model, turned by `rotate` and morphed into from a shape ([mesh sources plan](mesh-sources-plan.md)) | — | done 2026-12-10: `std/meshPoints` and `std/mesh` (glTF read with node transforms, sampled by area, the normal packed in `w`), `loadMesh` in its own entry `@flecker/std/sources/mesh`; the catalogue at 66 std plugins; site example `17-mesh`; gallery scene Seashell |
| M14 | Mesh shading | Seashell lit by a light that stays fixed while the shell turns: a normal carried through the pipe and turned by `rotate` ([mesh shading plan](mesh-shading-plan.md)) | — | done 2026-12-10: `Extra.normal`; `std/meshNormals` (lined up with `meshPoints` by a `src` + `seed` stream); `mesh` and `rotate` carry and turn the normal; `std/light`; the catalogue at 68 std plugins; Seashell lit from the upper left |

## Definition of done (every milestone)
- All requirements mapped to the milestone in [traceability](../02-requirements/traceability.md) pass their acceptance checks.
- Specs touched are `implemented` with package paths filled in.
- Size budgets pass.
- INDEX, traceability and this table updated.
- "Current state" in the repo's `AGENTS.md` updated.
