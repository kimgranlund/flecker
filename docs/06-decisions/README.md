---
title: Decision log
status: living
updated: 2026-12-08
---

# Decision log

One line per Architecture Decision Record. Newest at the bottom. Never delete a row;
superseded ADRs stay, marked with the ADR that replaces them.

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0001](ADR-0001-runtime-first-core.md) | Runtime-first, framework-agnostic core; thin adapters | accepted | 2026-12-07 |
| [0002](ADR-0002-stateless-position.md) | Stateless position by default; state only in simulations | accepted | 2026-12-07 |
| [0003](ADR-0003-webgl2-first.md) | WebGL2 only for v1; backend-agnostic IR | accepted | 2026-12-07 |
| [0004](ADR-0004-glsl-codegen.md) | Link GLSL from plugin chunks; live mode for editing | accepted | 2026-12-07 |
| [0005](ADR-0005-css-pixel-units.md) | CSS-pixel units; orthographic default camera | accepted | 2026-12-07 |
| [0006](ADR-0006-params-single-source.md) | Param schemas are the single source of truth | accepted | 2026-12-07 |
| [0007](ADR-0007-color-pipeline.md) | sRGB in, linear maths, premultiplied, explicit output encode | accepted (M6 phone check) | 2026-12-08 |
| [0008](ADR-0008-seeded-determinism.md) | All randomness seeded | accepted | 2026-12-07 |
| [0009](ADR-0009-no-3d-library-dependency.md) | No third-party GL/3D library in core | accepted | 2026-12-07 |
| [0010](ADR-0010-mit-licence.md) | MIT licence | accepted | 2026-12-07 |
| [0011](ADR-0011-repo-tooling.md) | pnpm monorepo; tsup, Vitest, Playwright, size-limit, Changesets | accepted | 2026-12-07 |
| [0012](ADR-0012-own-param-builders.md) | Own param builders in core; optional zod bridge | accepted | 2026-12-07 |
| [0013](ADR-0013-cancel-loop-when-hidden.md) | Cancel the frame loop when hidden; resume on visible | accepted | 2026-12-07 |
| [0014](ADR-0014-snapshot-copy-on-hide.md) | Snapshot by copying on hide; no `preserveDrawingBuffer` | accepted | 2026-12-07 |
| [0015](ADR-0015-adaptive-tier-default-on.md) | Adaptive tier downgrade on by default, with hysteresis | accepted | 2026-12-07 |
| [0016](ADR-0016-biome-lint-format.md) | Biome for linting and formatting | accepted | 2026-12-07 |
| [0017](ADR-0017-local-verification.md) | Local verification (`pnpm verify`) is the gate; no PRs or hosted CI | accepted | 2026-12-07 |
| [0018](ADR-0018-skip-failing-pass.md) | A pass that throws during a frame is skipped, not fatal | accepted | 2026-12-07 |
| [0019](ADR-0019-dot-paths-and-compile-failures.md) | Dot paths everywhere; `warn` events; a shader that fails to compile skips its pass | accepted | 2026-12-07 |
| [0020](ADR-0020-scheduler-tasks-warm-draws-per-pass-uniforms.md) | Prepare on macrotasks; warm programs before first draw; uniform values per pass | accepted | 2026-12-07 |
| [0021](ADR-0021-child-plugins-extra-channel-frame-hooks.md) | Child plugins, an `Extra` channel and per-frame operator hooks | accepted | 2026-12-08 |
| [0022](ADR-0022-std-package-and-position-capture.md) | Core owns pass kinds and attribute generators; `@flecker/std` owns plugins; position capture in the backend | accepted | 2026-12-08 |
| [0023](ADR-0023-core-size-budget-35kb.md) | Raise the core size budget to 35 KB, with the compiler still in core | accepted | 2026-12-08 |
| [0024](ADR-0024-state-buffers-signals-density.md) | Simulation state in ping-pong buffers; signals and state as child refs; `Extra.density` | accepted | 2026-12-08 |
| [0025](ADR-0025-nowind-for-ui.md) | Style demo and devtools UI with Nowind, copied into `vendor/` | accepted | 2026-12-08 |
| [0026](ADR-0026-extra-life-and-emit-from.md) | `Extra.life`; `emitFrom` compiles the source set's world pipe | accepted | 2026-12-08 |
| [0027](ADR-0027-frame-loop-allocation-budget.md) | NFR-006 means no objects per frame, checked against a number-boxing budget | accepted | 2026-12-08 |
| [0028](ADR-0028-density-target-size-per-tier.md) | Density targets keep the scene's size on every tier | accepted | 2026-12-08 |
| [0029](ADR-0029-react-and-next-for-adapters.md) | React as a peer dependency; Next.js only in its example | accepted | 2026-12-08 |
| [0030](ADR-0030-background-swaps-warm-off-screen.md) | Background swaps warm canvas programs in an off-screen target | accepted | 2026-12-08 |
| [0031](ADR-0031-hash-helper-literal-exemption.md) | A fixed hash helper is exempt from the literal lint | accepted | 2026-12-08 |
| [0032](ADR-0032-drops-signal-on-touch.md) | The drops signal stays on for touch | accepted | 2026-12-08 |
| [0033](ADR-0033-text-params-and-sampled-text.md) | Text params, one shipped font, and sampled text by seeded picks | accepted | 2026-12-08 |
| [0034](ADR-0034-devtools-inspection-hooks.md) | Devtools read the player through player.debug and a scene event | accepted | 2026-12-08 |
| [0035](ADR-0035-timeline-keyframes.md) | Timeline keyframes drive uniforms on scene time, colours mixed in linear light | accepted | 2026-12-08 |
| [0036](ADR-0036-docs-site-built-in-repo.md) | The docs site is built by our own script from the source doc comments | accepted | 2026-12-08 |
| [0037](ADR-0037-scene-authoring-loop.md) | Scenes are authored in one loop: tune in devtools, bake by diff, prove by pixels | accepted | 2026-12-09 |
| [0038](ADR-0038-sources-loaded-by-std.md) | Image and SVG sources are loaded by std before prepare and sampled by seeded picks | accepted | 2026-12-09 |
| [0039](ADR-0039-name-flecker.md) | The project is named Flecker, with the npm scope `@flecker` | accepted | 2026-12-10 |
| [0040](ADR-0040-front-door.md) | The README and llms.txt are a checked front door | accepted | 2026-12-10 |
| [0041](ADR-0041-spring-simulation.md) | Pointer physics is one spring simulation with offset and velocity, integrated exactly | accepted | 2026-12-10 |
| [0042](ADR-0042-docs-site-on-github-pages.md) | The docs site is published to GitHub Pages from a local build | accepted | 2026-12-10 |
| [0043](ADR-0043-mesh-sources.md) | glTF meshes are loaded by std and sampled by area (amends ADR-0038) | accepted | 2026-12-10 |
| [0044](ADR-0044-normals-in-extra.md) | Particles carry a surface normal through the pipe (amends ADR-0043) | accepted | 2026-12-10 |

## Writing a new ADR
1. Copy [`_templates/adr.md`](../_templates/adr.md) to `ADR-NNNN-short-slug.md` (next number).
2. Status starts as `proposed`. Move to `accepted` after review.
3. To reverse a decision, write a new ADR and set the old one to `superseded by ADR-NNNN`.
4. Add the row above in the same change, and update any spec that links the old ADR.

ADRs are short: context, decision, consequences, alternatives. If it needs more, the detail
belongs in a spec that the ADR links to.
