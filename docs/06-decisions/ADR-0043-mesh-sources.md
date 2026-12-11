---
title: ADR-0043 glTF meshes are loaded by std and sampled by area
status: accepted
updated: 2026-12-10
deciders: project lead
related: [FR-107, FR-108, FR-109, FR-106, NFR-011, ADR-0038, ADR-0008, ADR-0002, Q-022]
---

# ADR-0043: glTF meshes are loaded by std and sampled by area

> Amends [ADR-0038](ADR-0038-sources-loaded-by-std.md): `loadSources` learns a third kind
> of source. Everything ADR-0038 decided about loading, errors and Node holds.
>
> Note 2026-12-10 (the project lead, after the plan's tasks 2 and 3): the reader lives in an
> entry of its own, `@flecker/std/sources/mesh`, which `loadSources` imports only when a
> scene names a mesh. Its size-limit is 3 KB, not 2 KB: the reader and mesh preparation are
> 2,000 B min+gzip before loading, and its errors keep their reasons (FR-108). NFR-011's
> 2 KB still holds for each plugin.
>
> Note 2026-12-10 (the project lead, at the plan's task 5): `std/mesh` writes the model's own
> depth to `x.life`, 0 at its back to 1 at its front, not the facing of its normal. Decoding
> the packed normal in GLSL needs the constants 4095 and 4096, which Rule 4's literal lint
> refuses; an exemption was not worth it for a first look. The normal stays in `w`, unread,
> for the follow-up look that shades by it.
>
> Amended 2026-12-10 by [ADR-0044](ADR-0044-normals-in-extra.md): points are drawn from a
> stream seeded by `src` and a `seed` param, so `std/meshNormals` gives the same points' normals.

## Context
- M13 ([mesh sources plan](../04-plans/mesh-sources-plan.md)) samples particles from the
  surface of a 3D model (FR-107), the part of the
  [scene-sources](../05-drafts/scene-sources.md) draft M10 left out.
- Sources are string params loaded before prepare by `loadSources` from
  `@flecker/std/sources`, cached by URL; `generate()` reads the cache and throws, as an
  `error` with its path, when the source is missing (ADR-0038, FR-106).
- glTF 2.0 is the common exchange format. A `.glb` is one binary file; a `.gltf` is JSON
  whose buffers may be separate files or embedded `data:` URIs. Exporters almost always
  put a transform on a node (Blender, for one, rotates its Z-up scene to glTF's Y-up), and
  meshes can be compressed by extensions (Draco, meshopt, quantisation) listed in
  `extensionsRequired`.
- Each std plugin is held to 2 KB (NFR-011). The `@flecker/std/sources` entry is 1.67 KB of
  its own 2 KB limit, which is a project limit, not NFR-011.
- Shapes see `uv` but not attributes, so `sequence` cannot morph into a sampled source; an
  operator does see the incoming position.
- Looks colour from a per-particle value, not a per-particle colour (Q-022).

## Decision
- **What is read.** `.glb`, and `.gltf` with embedded `data:` buffers. Every triangle
  primitive (mode 4) of every mesh reachable from the default scene, with node transforms
  applied. A file that lists anything in `extensionsRequired`, or uses sparse accessors, is
  an `error` naming the extension or feature. Strips, fans, lines and points are skipped;
  skins, morph targets and materials are ignored (the rest pose is sampled).
- **Where it is read.** `loadSources` parses the file once and caches the triangles in world
  space with their cumulative area table, so the attribute only picks. Where the reader
  lives (in `@flecker/std/sources`, or an entry of its own) is settled by the plan's spike,
  measured against the limits above.
- **Sampling.** `std/meshPoints` gives each particle a seeded triangle, drawn in proportion
  to its area through the table, then a seeded point inside it (ADR-0008), so any count
  covers the surface evenly. `xyz` is in mesh heights from the centre of the mesh's bounds,
  y up; `w` is the triangle's normal, octahedron-encoded into one float, which no look reads
  yet.
- **Placing.** `std/mesh` moves each particle from its incoming position onto its point
  over `arrive` seconds, with a seeded delay and a morph (`polarLerp` by default), so
  `pipe(shape(sphere()), mesh(...))` morphs a shape into the model. Position stays a
  function of attributes, time and params (ADR-0002). It writes the facing of the point's
  normal to `x.life`, for `std/ramp` with `by: 'life'` (amended: its depth; see the note above).

## Consequences
- Good: core and the adapters do not change; the cost is paid only by scenes with meshes.
- Good: the samplers are pure functions, tested in Node with meshes built in the test.
- Good: the normal in `w` allows a lit look later without changing the attribute.
- Bad / costs: compressed meshes must be exported uncompressed; a mesh with much hidden
  inner geometry spends particles on it (area sampling cannot see what is hidden).
- Bad / costs: depth is only what `rotate` and depth-aware looks show, since the camera is
  orthographic (a perspective camera, FR-045, is not scheduled).
- Follow-ups: a look that shades by the normal; Draco or meshopt decoding as an optional
  entry, by a new ADR, if authors need them.

## Alternatives
| Option | Why not |
|---|---|
| An error on any node transform, as for SVG | Almost every exported file has one; meshes would need hand-cleaning that SVG editors make easy and 3D tools do not |
| Sample vertices instead of surfaces | Points bunch where a mesh is finely divided and leave large flat faces empty |
| Morph meshes through `sequence` | Shapes cannot read attributes; changing that is a core change for what an operator already does |
| A general glTF library | A runtime dependency many times NFR-011's 2 KB, for features (materials, animation) nothing reads |
| `w` carries the primitive index or a UV tone | The normal is the one value a look could use for light; `x.life` already carries facing |
