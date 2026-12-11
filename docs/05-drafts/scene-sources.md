---
title: Scene sources — particles from meshes
status: draft
updated: 2026-12-10
---

# Scene sources: meshes

> Promoted 2026-12-10: the [M13 mesh sources plan](../04-plans/mesh-sources-plan.md) and
> [ADR-0043](../06-decisions/ADR-0043-mesh-sources.md) carry it from here; this sketch is
> kept for its history.

Images, SVG paths and text were built in M7 and M10 (`std/textPoints`, `std/imagePoints`,
`std/pathPoints`; [ADR-0033](../06-decisions/ADR-0033-text-params-and-sampled-text.md),
[ADR-0038](../06-decisions/ADR-0038-sources-loaded-by-std.md)). Meshes are what is left.

## The idea
An attribute that samples a glTF mesh's surface, so particles can form a 3D object, a
product or a logo with depth, and morph from the abstract shapes into it.

## Why it might matter
Brand moments ("particles resolve into the product") are a common variant of this kind of
hero, and a sampled point set fits the stateless model as another attribute.

## Sketch
- `meshPoints({ src, count })`: picks triangles by area with a seeded CDF, then a seeded
  point in each, as `imagePoints` picks pixels; `w` could carry the normal or a UV tone.
- `loadSources` (ADR-0038) learns `.glb`: fetch, parse the binary chunk, keep positions and
  indices in the cache.

## What would need to be true
- A glTF reader small enough for NFR-011's 2 KB per plugin, or one that lives in
  `@flecker/std/sources` with only the sampler in the attribute (as the path parser could not).
- Sampling is deterministic for a given seed (ADR-0008).
- Compressed meshes (Draco, meshopt) are out of scope, or their decoders are optional.
