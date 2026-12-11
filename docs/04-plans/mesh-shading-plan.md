---
title: Mesh shading plan — a fixed light on a turning model (M14)
status: done
updated: 2026-12-10
owner: project lead
related: [04-plans/milestones, 04-plans/mesh-sources-plan, 06-decisions/ADR-0044-normals-in-extra, 06-decisions/ADR-0043-mesh-sources]
---

# Mesh shading plan (M14)

> Approved 2026-12-10. The requirements are FR-046 and FR-047 in
> [functional](../02-requirements/functional.md); the design is
> [ADR-0044](../06-decisions/ADR-0044-normals-in-extra.md), which amends
> [ADR-0043](../06-decisions/ADR-0043-mesh-sources.md). No open question blocks it.

## Goal
Seashell lit by a light that stays where it is while the shell turns: each particle carries
its surface normal down the pipe, `rotate` turns it, and a light operator shades by it. The
follow-up ADR-0043 named ("a look that shades by the normal").

## What exists
- M13: `std/meshPoints` (xyz, the packed normal in `w`) and `std/mesh`, which writes the
  model's own depth to `x.life`; `sampleMesh` and `unpackNormal` in
  `packages/std/src/sources/mesh.ts`.
- `Extra` is `{ intro, highlight, density, life }`; `std/rotate` turns the position only.
- `@flecker/core` is 31.05 KB of 35 KB; the register bundle 15.09 KB of 16 KB.

## Requirements
| ID | Requirement | Priority | Acceptance |
|---|---|---|---|
| FR-046 | A particle SHOULD carry a surface normal through its position pipe, turned by the operators that turn its position. | S | e2e: a test operator writes `x.normal` into the captured position; after `rotate` it equals the rotated mesh normal |
| FR-047 | A set COULD be shaded by a light that stays fixed while the set turns. | C | e2e: at two turns of the model, each particle's shade is its turned normal against the fixed direction, and it changes between them |

## Design
| Plugin | Kind | Does |
|---|---|---|
| `Extra.normal` | core | `vec3`, zero until written; vertex stage only |
| `std/meshNormals` | attribute | The unit normal of each `meshPoints` point, as three floats; both draw from a stream seeded by `src` and `seed` |
| `std/mesh` | operator | Also reads `normals` (zeros if the set leaves it out) and blends `x.normal` towards it as each particle lands |
| `std/rotate` | operator | Also turns `x.normal` |
| `std/light` | operator | After the turning: a shade from `x.normal` and a fixed `direction`, with `ambient` and `wrap`, written to `x.life`; a zero normal gets `ambient` |

## Tasks
| # | Task | Covers | Acceptance |
|---|---|---|---|
| 1 ✓ | This plan, FR-046 and FR-047, ADR-0044, the M14 row | — | Docs check |
| 2 ✓ | `Extra` gains `vec3 normal` (zero) in every program; the glsl-linker spec | FR-046 | Every program compiles; core ≤ 35 KB. Done 2026-12-10: core 31.06 KB; the fragment stage gets a zero normal |
| 3 ✓ | `std/meshNormals`; `meshPoints` and `meshNormals` sample from the `src` + `seed` stream | FR-046 | Vitest: each normal equals the `meshPoints` point's packed one; the same points on every load Done 2026-12-10: `meshStream` (FNV-1a of `src` and `seed`, then Mulberry32) in `packages/std/src/sources/mesh.ts`; `sampleMesh` with `size` 3 gives the picks' normals; `meshNormals` 1.05 KB; the walk loads its `src` too. Seashell's points changed with the stream |
| 4 ✓ | `std/mesh` writes `x.normal`; `std/rotate` turns it | FR-046 | e2e: the captured normal after `rotate` is the rotated mesh normal Done 2026-12-10: `mesh` declares `normals` with a default `meshNormals()` (zeros), 1.54 KB; `x.normal = mix(x.normal, normals, e)`. `e2e/m14-light.spec.ts`: unit normals (to 1e-3: SwiftShader), rotation keeping each normal's dot product with its point, growth from zero while landing, no error without normals |
| 5 ✓ | `std/light` (`direction`, `ambient`, `wrap`), each param described | FR-047 | Vitest compiles it; e2e: at two turns of the model, each particle's shade is its turned normal against the fixed direction, and it changes between them Done 2026-12-10: 478 B; shade `ambient + (1 − ambient) · clamp((n·d + wrap·|n|) / (1 + wrap))`, so a landing particle brightens as it comes. The acceptance first read "constant as the model turns", which a fixed light contradicts; corrected in FR-047 |
| 6 ✓ | Seashell and example 17 lit; size-limits, registration, the catalogue at 68 plugins; the `particle-scene` loop | FR-100, FR-112 | `check-scene` in three browsers; the project lead has seen it Done 2026-12-10: Seashell lit from the upper left (`direction` [-0.5, 0.6, 0.6], `ambient` 0.12, `wrap` 0.35), its panel with Ambient and Wrap and the swatches Shadow, Middle, Lit; 5.4 – 5.5% lit in Chromium, Firefox and WebKit; the register bundle 15.44 of 16 KB. The project lead kept the first values |
| 7 ✓ | Close: specs, notes, `milestones.md`, `AGENTS.md`; republish the site, after asking | — | `pnpm verify` green Done 2026-12-10: `plugin-api` and `scene-api` (the `light` row), traceability, the milestone notes, `milestones.md`, `AGENTS.md`. The site republish waits for the project lead's go |

## Risks
- Operators that bend a surface leave the normal as it was (ADR-0044); documented, not fixed.
- The register bundle is at 15.09 of 16 KB; two plugins may need the guard raised, decided
  then with the project lead.
