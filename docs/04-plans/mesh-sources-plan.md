---
title: Mesh sources plan — particles from glTF meshes (M13)
status: active
updated: 2026-12-10
owner: project lead
related: [04-plans/milestones, 04-plans/sources-plan, 05-drafts/scene-sources, 06-decisions/ADR-0043-mesh-sources]
---

# Mesh sources plan (M13)

> Approved 2026-12-10. The requirements are FR-107 – FR-109 in
> [functional](../02-requirements/functional.md); the design is
> [ADR-0043](../06-decisions/ADR-0043-mesh-sources.md), which amends
> [ADR-0038](../06-decisions/ADR-0038-sources-loaded-by-std.md). It promotes the rest of the
> [scene-sources](../05-drafts/scene-sources.md) draft. No open question blocks it.

## Goal
Particles sampled evenly from the surface of the author's own glTF model: a 3D object that
`rotate` turns, and that a set can morph into from any shape. The demo is a docs-site
example and a gallery scene from an original model made in the repository (none
downloaded).

## What exists
- M10's sources ([sources plan](sources-plan.md)): `loadSources(scene)` in
  `@flecker/std/sources` walks a scene, loads each source once into a cache by URL
  (`packages/std/src/sources/cache.ts`, `walk.ts`), and `generate()` reads the cache.
  Seeded picks through a cumulative table (`pixels.ts`), and operators that name their
  attribute by key so they do not bundle the sampler (`std/image`, `std/path`).
- `@flecker/std/sources` is 1.67 KB of its 2 KB size-limit entry.
- Shapes see `uv` but not attributes; operators see the incoming position.

## Requirements
| ID | Requirement | Priority | Acceptance |
|---|---|---|---|
| FR-107 | Particle positions SHOULD be sampled from a glTF mesh's surface, evenly by area; the same mesh, params and seed MUST give the same points. | S | Unit tests: a two-triangle mesh with a known area split; every point within 1e-5 of a triangle; the same seed gives the same points; positions captured across two loads match |
| FR-108 | A mesh source MUST be loadable by `loadSources`; a file that is missing, malformed or needs an unsupported glTF extension MUST give one `error` event with its scene path while `ready` still fires once. | M | e2e: a missing file, a truncated `.glb`, and one with `KHR_draco_mesh_compression` in `extensionsRequired`, each one `error` with its path; `ready` once |
| FR-109 | A set COULD morph from its incoming position into a mesh. | C | Positions captured at fixed times: the incoming shape at t = 0, on the mesh surface after `arrive` |

## Design
| Plugin | Kind | Does |
|---|---|---|
| `std/meshPoints` | attribute (size 4) | A seeded triangle by area through the cached table, then a seeded point in it. `xyz` in mesh heights from the centre of its bounds, y up; `w` the triangle's normal, octahedron-encoded into one float |
| `std/mesh` | operator | Moves each particle from its incoming position onto its point over `arrive` s, with a seeded delay and a morph (`polarLerp` by default); writes the facing of its normal to `x.life`. Output in mesh heights; follow with `scale` and `rotate` |

What the reader takes and refuses is in ADR-0043: `.glb` and `.gltf` with embedded buffers,
triangles, node transforms applied; `extensionsRequired` and sparse accessors are errors.

## Order of work
| # | Task | Reqs | Acceptance |
|---|---|---|---|
| 1 ✓ | This plan approved; ADR-0043 accepted; FR-107 – FR-109 in `functional.md` and `traceability.md`; the milestone row; the draft marked promoted. Done 2026-12-10 | — | Docs check passes |
| 2 ✓ | Spike: the min+gzip size of a minimal glTF reader (`.glb` header and chunks, JSON, accessors, node transforms) and its parse time for a 100k-triangle `.glb` in Chromium, Firefox and WebKit; results in `docs/01-research/m13-mesh-spike.md` | NFR-011 | The plan says where the reader lives: `@flecker/std/sources`, or an entry of its own if that entry would pass 2 KB. Done 2026-12-10 ([the M13 spike](../01-research/m13-mesh-spike.md)): the reader is 1.39 KB gzipped (about 1.6 KB with the area table and normals), so meshes get the entry `@flecker/std/sources/mesh`; 99k triangles parse in 6 – 11 ms in every engine, so no worker or cap |
| 3 ✓ | Pure code in `packages/std/src/sources/mesh.ts`: `parseGltf` (both forms) to world-space triangles, and `sampleMesh` (area table, barycentric picks, packed normal). Vitest with meshes built in the test | FR-107 | Each accessor component type, indexed and not, node transforms, each refused feature, an even fill, the same seed giving the same points. Done 2026-12-10: `readGltf`, `prepareMesh` (centre, mesh heights, unit normals, area table) and `sampleMesh` (packs the normal with `packNormal`) in `packages/std/test/mesh.test.ts`, 12 tests; a mirroring transform keeps triangles front-facing. The loader side (`readGltf` + `prepareMesh`) is 2,000 B min+gzip, 1,768 B without its error messages; the sampler side 416 B. So the 2 KB entry planned for task 4 has no room for its fetch and cache code: open, see Risks |
| 4 | `loadSources` learns meshes; `std/meshPoints` reads the cache (zeros in Node, as images are) | FR-108 | Vitest for the walk; the three e2e error cases, `ready` once |
| 5 | `std/mesh`, each param with its `/** */` description; size-limit entries; registered in `@flecker/std/register`; `generate()` timed at 180,000 points | FR-107, FR-109 | `scene.test.ts` compiles it; GPU positions match the attribute at fixed times; JSON round-trip through `registerStd` |
| 6 | `tools/make-mesh.mjs` writes an original `.glb`, kept in the repository; docs-site example `17-mesh.js`, the file copied through `SCENE_FILES`; the catalogue at 66 plugins | FR-112 | The example lights at least 3% of its stage in every browser |
| 7 | A gallery scene with the `particle-scene` loop; its JSON, gallery entry and perf row | FR-100 | `pnpm verify`; the user has seen it |
| 8 | Close: `plugin-api` and `scene-api`, counts, milestone notes, `milestones.md`, `AGENTS.md`; republish the site, after asking | — | Docs check; `pnpm verify` green |

## Not in this plan
- Compressed meshes (Draco, meshopt, quantisation): an error naming the extension.
- Colour from materials or textures (Q-022: tone only), and a look that shades by the normal.
- A perspective camera (FR-045), skins, morph targets and animation.
- Morphing from one mesh into another within one operator.

## Risks
- The reader does not fit `@flecker/std/sources`' 2 KB: settled in task 2, it gets the entry
  `@flecker/std/sources/mesh`.
- **Open (task 4):** `@flecker/std/sources/mesh` will pass its planned 2 KB once it fetches
  and caches (the reader alone is 2,000 B after task 3). That limit is the project's, not
  NFR-011's; the choice is a 3 KB limit for that entry, or terser error messages (about
  230 B) at the cost of FR-108's reasons.
- Parsing a large mesh on the main thread is slow: task 2 measured 6 – 11 ms for 99k
  triangles, so it stays on the main thread.
- Area sampling spends particles on hidden inner geometry: a note for authors in the guide.
