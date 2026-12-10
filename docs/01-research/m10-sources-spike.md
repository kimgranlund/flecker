---
title: M10 spike — decoding images and SVG to pixels, and the size of a path parser
status: final
updated: 2026-12-09
source: a Playwright probe and a draft parser run on this Mac, 2026-12-09 (Chromium 159, Firefox 159, WebKit 27.2; esbuild minify, gzip -9)
---

# M10 spike: decoding sources, and the path parser's size

Task 2 of the [sources plan](../04-plans/sources-plan.md), before any plugin code. It checks
what [ADR-0038](../06-decisions/ADR-0038-sources-loaded-by-std.md) assumes: that every engine
can turn a PNG, JPG or SVG into pixels for `std/imagePoints`, what a cross-origin image does,
and whether a JS path parser fits NFR-011's 2 KB per plugin.

## Method
- **Decoding.** Three local servers: the page's origin, another origin without CORS headers,
  and another with `Access-Control-Allow-Origin: *`. Fixtures are 40×20: a PNG and a JPG made
  in a canvas (left half white, right half black), and an SVG with a white square on the left
  half, once with `width`/`height` and once with only a `viewBox`. Each is decoded two ways,
  `createImageBitmap(await (await fetch(url)).blob())` and an `<img>`, then drawn at 40×20 into
  an `OffscreenCanvas` and read with `getImageData` at (5, 10) and (30, 10).
- **Parser.** A draft in plain JS: a regex tokeniser, all of `M L H V C S Q T A Z` in
  absolute and relative form (arcs by the SVG spec's endpoint-to-centre conversion), curves
  flattened to a fixed number of points, one cumulative length table over the drawing, and a
  binary search per particle for its seeded arc position. Bundled and minified with esbuild,
  then gzipped. The probe and the draft were scratch files and are not kept.

## Results

**Decoding** (the same in Chromium, Firefox and WebKit):

| Source | `createImageBitmap(blob)` | `<img>` |
|---|---|---|
| PNG, JPG | correct pixels | correct pixels |
| SVG with `width`/`height` | fails: `InvalidStateError` | correct, 40×20 |
| SVG with only a `viewBox` | fails: `InvalidStateError` | decodes at **300×150**, the default size, not the viewBox's shape |
| `data:` SVG | — | as above, 300×150 |
| Other origin, no CORS, plain `<img>` | — | loads, then `getImageData` throws `SecurityError` (tainted canvas) |
| Other origin, no CORS, `crossOrigin='anonymous'` or `fetch` | `TypeError` from `fetch` | `error` event |
| Other origin with CORS, `crossOrigin` or `fetch` | correct | correct |

`OffscreenCanvas` with a 2D context exists in all three. Transparent SVG areas read as
`0,0,0,0`.

**Parser:**

| Measure | Result |
|---|---|
| Parser and picker, minified | 2,104 B |
| Minified and gzipped | **1,172 B** |
| Square (`H V Z`, absolute and relative) | length 40.000 |
| Circle of radius 5 from two arcs, 16 points per curve | length 31.365 (2π·5 = 31.416); 64 points: worst radial error 0.0015 |
| Exponent and packed numbers (`L-1.5e-1.5`) | read as (−0.15, 0.5), as the SVG grammar says |
| 1,000 curves and arcs, 180,000 picks, in Node | 27 ms |

For comparison: `std/textPoints` is 1.0 KB and `std/text` 1.72 KB (NFR-011 sizes), and
`@flecker/std/register`, which bundles every std plugin, is 10.57 KB of its 12 KB limit.

## What this changes in the plan
1. **SVG is decoded through `<img>`, never `createImageBitmap`.** PNG and JPG may use either;
   one route for all (`<img>` with `crossOrigin = 'anonymous'`, then `decode()`) is simplest.
2. **An SVG without `width`/`height` must be given its size.** `loadSources` reads the SVG's
   text, takes the `viewBox`, sets `width` and `height` for `size` px on the long side, and
   decodes that from a blob URL, so it rasterises sharp and in its own shape. A plain image
   is drawn at `size` px on its long side.
3. **Cross-origin images need CORS.** The loader always sets `crossOrigin` and fetches with
   CORS; without the header the image fails to load in every engine, and the error names the
   URL and says it needs CORS or the same origin. No tainted canvas is ever reached.
4. **The parser fits.** 1.2 KB leaves about 0.8 KB for `std/pathPoints`' definition and
   params, as `textPoints` needs about 0.4 KB for its own. Reading `.svg` files (basic shapes,
   the `transform` check) belongs in `loadSources`, which gets its own size-limit entry, not in
   the plugin.
5. **`@flecker/std/register` will pass 12 KB.** Four plugins and the samplers add about 3–4 KB;
   raise its guard to 16 KB in task 5, as M7 raised it from 8 to 12 KB on purpose. NFR-011 still
   holds each plugin to 2 KB.
6. **Sampling time is close to the 50 ms long-task line on slow devices.** 180,000 path picks
   take 27 ms in Node here; a phone can be several times slower, and `generate()` runs as one
   task. `std/textPoints` and Portrait's `face/points` already do the same amount of work, so
   this is not new, but task 5 measures it in the browser, and the `high` tier count is the
   place to cut if it is long. The device traces (Q-012, Q-015) stay deferred.
