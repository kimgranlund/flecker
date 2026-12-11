---
title: M13 spike — the size of a glTF reader and its parse time
status: final
updated: 2026-12-10
source: a draft reader run on this Mac, 2026-12-10 (Node 26, and Chromium, Firefox and WebKit through Playwright; esbuild minify, gzip -9)
---

# M13 spike: the glTF reader's size and speed

Task 2 of the [mesh sources plan](../04-plans/mesh-sources-plan.md), before any plugin
code. It measures what [ADR-0043](../06-decisions/ADR-0043-mesh-sources.md) leaves to the
spike: whether a glTF reader fits in `@flecker/std/sources`, and how long it takes on a
large mesh.

## The draft reader
Splits a `.glb` into its JSON and binary chunks (or reads `.gltf` JSON with `data:`
buffers), refuses `extensionsRequired` and sparse accessors, reads `POSITION` and indices
(unsigned byte, short and int; float positions) with any `byteStride`, walks the default
scene's nodes composing `matrix` or translation, rotation and scale, and returns
world-space triangles. It does not yet build the area table or the normals.

## Size
| Code | min | min+gzip |
|---|---|---|
| The draft reader alone | 2,672 B | 1,393 B |
| `@flecker/std/sources` today (images, SVG) | — | 1.67 KB of its 2 KB limit |

With the area table and normals the reader comes to about 1.6 KB. Added to
`@flecker/std/sources` it would pass that entry's 2 KB, so **meshes get an entry of their
own, `@flecker/std/sources/mesh`**, with its own 2 KB size-limit entry. `loadSources` then
learns meshes by importing that entry's loader only when a scene has a mesh, or the page
imports it; task 4 decides which, keeping image-only pages at today's size.

## Parse time
A 224 × 224 indexed grid, 99,458 triangles, one rotated node, as a 2.0 MB `.glb`; best of
three runs, after the first.

| Engine | ms |
|---|---|
| Node 26 (V8) | 11.9 |
| Chromium | 6.3 |
| Firefox | 9.0 |
| WebKit | 6.0 |

Well inside FR-100's 50 ms budget for a task, so parsing stays on the main thread in
`loadSources`; no worker and no triangle cap are needed for meshes of this size.

## Errors
In every engine, a `.glb` cut at 4,000 bytes gives `glb: truncated chunk`, and a file with
`KHR_draco_mesh_compression` in `extensionsRequired` gives `glTF: needs
KHR_draco_mesh_compression, which is not supported`: each names the problem, as FR-108's
errors will, with the scene path added by the attribute.
