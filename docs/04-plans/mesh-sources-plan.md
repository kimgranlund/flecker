---
title: Mesh sources plan — particles from glTF meshes (M13)
status: done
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
| `std/mesh` | operator | Moves each particle from its incoming position onto its point over `arrive` s, with a seeded delay and a morph (`polarLerp` by default); writes the model's own depth, back 0 to front 1, to `x.life` (not the facing: see ADR-0043's note of task 5). Output in mesh heights; follow with `scale` and `rotate` |

What the reader takes and refuses is in ADR-0043: `.glb` and `.gltf` with embedded buffers,
triangles, node transforms applied; `extensionsRequired` and sparse accessors are errors.

## Order of work
| # | Task | Reqs | Acceptance |
|---|---|---|---|
| 1 ✓ | This plan approved; ADR-0043 accepted; FR-107 – FR-109 in `functional.md` and `traceability.md`; the milestone row; the draft marked promoted. Done 2026-12-10 | — | Docs check passes |
| 2 ✓ | Spike: the min+gzip size of a minimal glTF reader (`.glb` header and chunks, JSON, accessors, node transforms) and its parse time for a 100k-triangle `.glb` in Chromium, Firefox and WebKit; results in `docs/01-research/m13-mesh-spike.md` | NFR-011 | The plan says where the reader lives: `@flecker/std/sources`, or an entry of its own if that entry would pass 2 KB. Done 2026-12-10 ([the M13 spike](../01-research/m13-mesh-spike.md)): the reader is 1.39 KB gzipped (about 1.6 KB with the area table and normals), so meshes get the entry `@flecker/std/sources/mesh`; 99k triangles parse in 6 – 11 ms in every engine, so no worker or cap |
| 3 ✓ | Pure code in `packages/std/src/sources/mesh.ts`: `parseGltf` (both forms) to world-space triangles, and `sampleMesh` (area table, barycentric picks, packed normal). Vitest with meshes built in the test | FR-107 | Each accessor component type, indexed and not, node transforms, each refused feature, an even fill, the same seed giving the same points. Done 2026-12-10: `readGltf`, `prepareMesh` (centre, mesh heights, unit normals, area table) and `sampleMesh` (packs the normal with `packNormal`) in `packages/std/test/mesh.test.ts`, 12 tests; a mirroring transform keeps triangles front-facing. The loader side (`readGltf` + `prepareMesh`) is 2,000 B min+gzip, 1,768 B without its error messages; the sampler side 416 B. So the entry's limit is 3 KB (decided the same day; see Risks) |
| 4 ✓ | The loader: `loadSources` learns meshes, read by the new entry `@flecker/std/sources/mesh` (`loadMesh`), which it imports only when a scene names a mesh; the cache and walk take `mesh <url>` | FR-108 | Vitest for the walk and `loadMesh` (a mesh read, a malformed file, a required extension, an unreachable host, each an error naming its URL); size-limit entries. Done 2026-12-10: `loadMesh` 2.09 KB of its 3 KB; `@flecker/std/sources` 1.92 KB of 2 KB (the dynamic import is left out of its measure); the site copies the entry beside `sources.js`, so the relative import resolves there. No plugin is exported yet: one must be registered, documented and in a site example, which needs task 5's operator |
| 5 ✓ | `std/meshPoints` (zeros in Node, `src` with a literal `maxLength`) and `std/mesh`, each param with its `/** */` description; NFR-011 size-limit entries; registered in `@flecker/std/register`; `tools/make-mesh.mjs` writes an original `.glb`, kept in the repository; docs-site example `17-mesh.js` with that file through `SCENE_FILES`; the catalogue at 66 plugins; `generate()` timed at 180,000 points | FR-107, FR-108, FR-109, FR-112 | `scene.test.ts` compiles both; GPU positions match the attribute at fixed times, starting from the incoming shape; JSON round-trip through `registerStd`; e2e: a missing file (HTTP 404), a truncated `.glb` and a required Draco extension each give one `error` with its path, `ready` once; the example lights at least 3% of its stage in every browser Done 2026-12-10: `meshPoints` 865 B and `mesh` 744 B of 2 KB; the register bundle 15.09 of 16 KB. `tools/make-mesh.mjs` writes `examples/m7/seashell.glb`, a spiral shell swept along a growing helix (9,552 triangles, 116 KB); `scenes/seashell.ts` is the example's scene until task 6 tunes it. Reading and preparing it takes 8 ms and sampling 180,000 points 15 ms (Node, after warm-up). `std/mesh` shades by depth, not facing (ADR-0043's note). Both servers send `.glb` as `model/gltf-binary`. Tested in `scene.test.ts`, `json.test.ts` and `e2e/m13-mesh.spec.ts` |
| 6 ✓ | A gallery scene with the `particle-scene` loop; its JSON, gallery entry and perf row | FR-100 | `pnpm verify`; the user has seen it. Done 2026-12-10: Seashell (`scenes/seashell.ts`, `#seashell`): a sphere of radius 0.6 gathers onto the shell over 3 s (stagger 1.5 s), leaning 0.35 rad and spinning 0.15 rad/s at 0.55 stage heights (the shell reaches 0.79 mesh heights from its centre, so 0.8 overflowed as it turned); the pointer's path pushes particles and `std/spring` swings them back. 5.4% lit in Chromium, Firefox and WebKit, about 16 ms frames. The project lead kept the first values |
| 7 ✓ | Close: `plugin-api` and `scene-api`, counts, milestone notes, `milestones.md`, `AGENTS.md`; republish the site, after asking | — | Docs check; `pnpm verify` green Done 2026-12-10: the M13 rows in `plugin-api` and `scene-api`, the README's example count (seventeen) and std row, the milestone notes, `milestones.md` and `AGENTS.md`. The site republish waits for the project lead's go |

## Not in this plan
- Compressed meshes (Draco, meshopt, quantisation): an error naming the extension.
- Colour from materials or textures (Q-022: tone only), and a look that shades by the normal.
- A perspective camera (FR-045), skins, morph targets and animation.
- Morphing from one mesh into another within one operator.

## Risks
- The reader does not fit `@flecker/std/sources`' 2 KB: settled in task 2, it gets the entry
  `@flecker/std/sources/mesh`.
- **Decided 2026-12-10:** `@flecker/std/sources/mesh` gets a 3 KB size-limit, since the reader
  is 2,000 B before it loads anything and its errors keep their reasons (FR-108); noted on
  ADR-0043.
- Parsing a large mesh on the main thread is slow: task 2 measured 6 – 11 ms for 99k
  triangles, so it stays on the main thread.
- Area sampling spends particles on hidden inner geometry: a note for authors in the guide.
