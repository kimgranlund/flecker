---
title: ADR-0038 Image and SVG sources are loaded by std before prepare and sampled by seeded picks
status: accepted
updated: 2026-12-09
deciders: project lead
related: [FR-104, FR-105, FR-106, FR-063, FR-100, NFR-010, NFR-011, ADR-0008, ADR-0033, Q-021, Q-022]
---

# ADR-0038: Image and SVG sources are loaded by std before prepare and sampled by seeded picks

## Context
M10 ([sources plan](../04-plans/sources-plan.md)) samples particles from images and SVG
paths (FR-104, FR-105). Attribute generators are synchronous: `generate(count, rng, values)`
runs while a scene is prepared, and a throw there becomes an `error` event on the
attribute's path, with zeros in its place, while `ready` still fires (FR-050, NFR-053).
Decoding an image or fetching an `.svg` is asynchronous. Text already works this way: the page
loads the font, then `std/textPoints` samples it, giving zeros in Node
([ADR-0033](ADR-0033-text-params-and-sampled-text.md)). Portrait loads its map with
`loadFaceMap` before mounting. Scenes must stay JSON (FR-063), so a source can only be a
string param. Core is held to 35 KB (NFR-010) and each std plugin to 2 KB (NFR-011).
[Q-021](open-questions.md#q-021) asked who loads a source; the answer is `@flecker/std`.
Looks colour from the radius, depth or `x.life`, not from a per-particle colour;
[Q-022](open-questions.md#q-022) chose tone only for now.

## Decision
- **Loading.** `@flecker/std` exports `loadSources(scene)`. It walks a scene or JSON scene for
  `std/imagePoints` and `std/pathPoints`, fetches and decodes each source once, and keeps it
  in a cache by URL. Pages `await` it before `mount` or `setScene`. In a browser, a source not
  in the cache, or one that failed, makes `generate()` throw, which reports an `error` with
  the scene path. In Node, without a canvas, image points are zeros; inline path data still
  samples. Core and the adapters do not change.
- **Sources are strings.** `imagePoints.src` is a URL (PNG, JPG, SVG or `data:`);
  `pathPoints` takes inline `d` with a `viewBox`, or `src`, the URL of an `.svg` file. An
  image is rasterised at `size` px on its long side.
- **Sampling.** As for text (ADR-0033), each particle takes a seeded pick, so any count fills
  a source evenly (ADR-0008). Image pixels are drawn in proportion to a weight (brightness,
  darkness or coverage above a threshold) through a cumulative table. Path data is parsed and
  flattened in JS, not by the DOM, into one length table over the drawing; each particle takes
  a seeded arc position. An `.svg` file contributes its paths and basic shapes; an element
  with a `transform` is an error naming it.
- **Colour ([Q-022](open-questions.md#q-022)).** Particles are coloured by their pixel's tone:
  `std/image` writes it to `x.life` for `std/ramp` with `by: 'life'`. `imagePoints` packs the
  pixel's sRGB in its fourth component, which nothing reads yet.

## Consequences
- Good: core and the adapters stay as they are; the cost is in std, paid only by scenes that
  use sources.
- Good: path points are identical in every engine and in Node, and the samplers are pure
  functions with unit tests.
- Bad / costs: every page that mounts a scene with sources must call `loadSources` first. A
  JSON scene given to `<flecker-player>` or `@flecker/react` without it shows an `error`, not the
  image.
- Bad / costs: the path parser must fit NFR-011's 2 KB with its plugin; the plan measures it
  first and changes if it does not.
- Bad / costs: SVG transforms must be flattened in the editor.
- Follow-ups: if an adapter needs sources to load by themselves, core can wait on async
  attributes later, by a new ADR (Q-021's option b). Pixel colour, if wanted, is a new look
  or an `Extra` colour channel, by a new ADR; the packed `w` means the attribute need not
  change.

## Alternatives
| Option | Why not |
|---|---|
| Core waits on async `generate()` before `ready`, with a timeout | Bytes and complexity in core for something std can do now; the answer to Q-021 chose std. Stays open as a later ADR. |
| The adapters call `loadSources` | Adapters stay thin (ADR-0001) and would then depend on std. |
| Sample paths with the DOM (`getPointAtLength`) | Engine-dependent results, no Node, ignores transforms anyway, and a call per particle is too slow at 180k (FR-100). |
| Pass decoded pixels in as a param | Params must be serialisable (FR-063); a scene would no longer be JSON. |
