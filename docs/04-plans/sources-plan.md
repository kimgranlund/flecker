---
title: Sources plan — particles from images and SVG (M10)
status: accepted
updated: 2026-12-10
owner: project lead
related: [04-plans/milestones, 04-plans/showcase-plan, 05-drafts/scene-sources]
---

# Sources plan (M10)

> Approved 2026-12-09. The requirements are FR-104 – FR-106 in
> [functional](../02-requirements/functional.md). It promotes part of the
> [scene-sources](../05-drafts/scene-sources.md) draft (images and SVG; meshes stay a draft).
> [Q-021](../06-decisions/open-questions.md#q-021) is answered: std loads sources
> ([ADR-0038](../06-decisions/ADR-0038-sources-loaded-by-std.md), accepted).
> [Q-022](../06-decisions/open-questions.md#q-022) is answered too: colour by tone only for now.

## Goal
Scenes built from the author's own artwork: particles sampled from a PNG, JPG or SVG image
(by brightness or coverage), or laid along the outlines of SVG paths, then assembled, lit and
moved like any other set. The demo is a gallery scene and two docs-site examples: a picture
that assembles out of a cloud, and a line drawing that particles draw on stroke by stroke.

## What exists
- `std/textPoints` + `std/text` (M7, [ADR-0033](../06-decisions/ADR-0033-text-params-and-sampled-text.md)):
  rasterise on a 2D canvas, give each particle a seeded random ink pixel plus jitter, zeros in
  Node. Text is an operator, not a shape, because shapes see `uv` but not attributes.
- Portrait's `face/points` + `face/pose`: an image map loaded before the scene
  (`loadFaceMap`), pixels drawn in proportion to a weight through a CDF, tone written to
  `x.life` so `std/ramp` with `by: 'life'` colours it. Face-specific (depth, slope, cut-out).
- A `generate()` that throws becomes an `error` event on the attribute's path, with zeros in
  its place, and `ready` still fires (`backend/webgl2.ts`).

## Design

Four plugins, two per source, as text and Portrait are built:

| Plugin | Kind | Does |
|---|---|---|
| `std/imagePoints` | attribute (size 4) | Rasterises `src` at `size` px on its long side and gives each particle a seeded pixel, drawn in proportion to its weight (`by`: `luma`, `dark` or `alpha`, above `threshold`, raised to `gamma`), plus `jitter`. `xy` in image heights from the centre, y up; `z` the pixel's tone 0–1; `w` its sRGB packed as one integer, kept for Q-022 |
| `std/image` | operator | Places each particle on its pixel, lifts it by `relief` × tone, assembles it from a seeded cloud (`scatter`, `assemble` s) and keeps it alive (`breathe`). Writes the tone to `x.life`. Output in image heights; follow with `scale` |
| `std/pathPoints` | attribute (size 4) | Lays particles along SVG path data, evenly by length: `xy` in viewBox heights from the centre, y up; `z` the arc position over the whole drawing, 0–1 in document order; `w` the path's index over the path count. `jitter` spreads them across the stroke |
| `std/path` | operator | Draws the drawing on: particles ahead of the pen are hidden (`x.intro` 0; an operator cannot look up where the pen's tip is, so they cannot gather there), then the drawing holds, then (with `loop`) lets go. `draw`, `hold`, `release` in seconds. Writes the arc position to `x.life` and the pen's neighbourhood to `x.highlight` (for `glint`) |

**Sources are string params** (`p.text`), so scenes stay JSON (FR-063): `imagePoints.src` is a
URL (PNG, JPG, SVG, or a `data:` URL); `pathPoints` takes inline path data `d` with a
`viewBox`, or `src`, the URL of an `.svg` file.

**Path data is parsed in JS, not by the DOM.** A small parser flattens `M L H V C S Q T A Z`
(absolute and relative) into polylines, builds one length table, and each particle picks a
seeded arc position from it. No `getPointAtLength` per particle (FR-100's 50 ms), the same
points in every engine and in Node, and Vitest can test it. From an `.svg` file the loader
takes `path`, `line`, `polyline`, `polygon`, `rect`, `circle` and `ellipse` (converted to
path data); an element with a `transform`, on itself or a parent, is an error naming it
(flatten transforms in the editor first). Whole SVG documents with fills, gradients or text
go through `imagePoints` instead, as an image.

**Loading (Q-021, answered; ADR-0038).** `generate()` is synchronous and decoding is not.
`@flecker/std` exports `loadSources(scene)`, which finds every `imagePoints` and `pathPoints` in a
scene (or JSON scene), fetches and decodes each source once and caches it by URL; pages
`await` it before `mount` or `setScene`, as they load fonts for text. A source missing from
the cache in a browser throws in `generate()` (an `error` event with the path, telling the
author to call `loadSources`); in Node, without a canvas, image points are zeros as for
text, while inline path data still samples. Core waiting on async attributes before `ready`
stays a possible later ADR.

**Colour (Q-022, answered; ADR-0038).** M10 colours from the tone: `std/image` writes it to `x.life` and
`std/ramp` with `by: 'life'` maps it through three stops. The pixel's own colour is packed in
`w` but no look reads it yet.

## Order of work

| # | Task | Requirements | Acceptance check |
|---|---|---|---|
| 1 ✓ | Answer Q-021 and Q-022 (both done); ADR-0038 for loading and sampling; this plan approved; requirements and traceability | — | Docs check passes; ADR-0038 accepted |
| 2 ✓ | Spike, in Chromium, Firefox and WebKit: decode PNG, JPG and SVG (with and without `width`/`height`) to pixels; a cross-origin image without CORS; size of a path parser after minify+gzip. Results in [the M10 spike](../01-research/m10-sources-spike.md): SVG decodes only through `<img>`, an SVG with only a `viewBox` must be given its size, cross-origin needs CORS, the parser is 1.2 KB | — | Notes in `docs/01-research/`; parser fits NFR-011's 2 KB per plugin, or the plan changes |
| 3 ✓ | Pure samplers in `packages/std/src/sources/`: `samplePixels` (pixels → weighted CDF → seeded picks, as Portrait's `face/points` does; Portrait keeps its own) and `parsePath` + `samplePath` (path data → polylines → length table → seeded picks); internal, not exported. Tested in `packages/std/test/sources.test.ts` (16 tests) | FR-104, FR-105 | Vitest: synthetic pixels and paths; every command of the path grammar; same seed, same points; a count larger or smaller than the samples fills evenly |
| 4 ✓ | `loadSources(scene)` and the cache: decode through `<img>` with `crossOrigin` (an SVG given its `viewBox` size first), rasterise at `size`, extract SVG shapes, its own size-limit entry; errors with the scene path; `imagePoints` and `pathPoints` read the cache. Done: `loadSources` is its own entry point, `@flecker/std/sources` (1.67 KB), since every export of `@flecker/std`'s index must be a plugin; the cache sits on `globalThis` so both entries share it, and tsup no longer splits chunks. `imagePoints` (1.16 KB) and `pathPoints` (1.98 KB, 20 B under NFR-011's 2 KB) are registered already, because `json.test.ts` requires every std export to be, so `@flecker/std/register`'s guard rose to 16 KB here (12.79 KB). `src` and `d` set `maxLength`, since a text param is cut at 64 characters by default; it is a plain literal, because esbuild keeps `1 << 24` as possibly impure and the whole plugin then stayed in every other plugin's bundle. Tested in `packages/std/test/load-sources.test.ts` and `e2e/m10-sources.spec.ts` | FR-106 | Vitest for the scene walk; e2e: a missing file and a transformed SVG element each give one `error` with its path, and `ready` fires once |
| 5 ✓ | Operators `std/image` and `std/path`, each param with its `/** */` description; NFR-011 size-limit entries; register in `@flecker/std/register` (its guard is 16 KB since task 4); time `generate()` at the `high` count in the browser. Done: each declares its attribute by name only (`{ kind: 'attribute', name: 'std/pathPoints' }`), so it does not bundle the sampler: `std/image` 0.86 KB, `std/path` 0.85 KB (with the sampler `std/path` would pass 2 KB); a set that leaves the attribute out gets an `error` naming it. Register 13.24 KB. `generate()` on this Mac, Chromium and WebKit, best of 3: 80,000 image points 7 ms at `size` 256 and 15 ms at 1024; 180,000 at 1024, 28 ms; 180,000 path points 8 ms | FR-104, FR-105 | `scene.test.ts` compiles both; GPU positions match the attribute's points at fixed times (as `e2e/m7-text.spec.ts` does); JSON round-trip through `registerStd` |
| 6 ✓ | Docs-site examples `13-image.js` and `14-path.js` with original assets (made here, none downloaded). Done across tasks 4 and 5, because the site build fails while a plugin is in no example: both use `std/image` and `std/path` with inline art (an SVG `data:` URL, inline path data), so the site build copies no assets and `site/examples/assets/` is not needed. The catalogue lists 62 plugins in 61 sections (`random` and `random2` share one); `tools/lib/catalogue.test.mjs` now requires at least 62. Both examples light more than 3% of the stage in every browser (`e2e/m9-site.spec.ts`) | FR-112 | Catalogue lists the four (62 plugins); each example lights ≥ 3% of its stage in every browser |
| 7 ✓ | A gallery scene built from an original image or drawing, with the `particle-scene` loop; its JSON, gallery entry and perf row. Done, seen and accepted by the user as built (2026-12-10): Dandelion (`scenes/dandelion.ts`, `#dandelion`) from two original SVGs drawn by `tools/draw-dandelion.mjs`, since the path loader takes every shape in a file, so the tone and the line art are separate files; both sample in heights of the same square `viewBox`, so the sets land on each other. The gallery awaits `loadSources` in `fetchScene`, before every mount and swap; the docs-site example `15-dandelion.js` gets the files through `SCENE_FILES`. Swap gaps on the GPU stay at most 35 ms (limit 50). Trap found: an operator reads its attribute by key (`pixels`, `line`); under another key the registry fills that key with an empty attribute, so every point sits at the centre and no `error` fires | FR-100 | `pnpm verify`; the user has seen it |
| 8 ✓ | Close: spec `plugin-api` notes, the scene-sources draft trimmed to meshes, counts ("58 plugins") updated, milestone and `CLAUDE.md`. Done 2026-12-10; `scene-api` lists the two operators | — | Docs check; `pnpm verify` green |

## Not in this plan
- Meshes (glTF) as a source; they stay in the scene-sources draft.
- Morphing from one image or drawing into another; one source per operator in v1.
- Per-pixel colour in a look (Q-022 chose tone only for now), and core waiting on
  async sources (left for a later ADR by ADR-0038).
- Video or a live canvas as a source.
