---
title: Open questions
status: living
updated: 2026-12-10
---

# Open questions (`Q-*`)

Every unknown lives here, not as a TODO inside a spec. When answered, fill **Answer**,
set status `answered`, and write an ADR if it's a design choice.

| ID | Status | Needed by |
|---|---|---|
| [Q-001](#q-001) | answered | first npm publish |
| [Q-002](#q-002) | answered | M0 |
| [Q-003](#q-003) | answered | M0 |
| [Q-004](#q-004) | answered | M3 |
| [Q-005](#q-005) | answered | M3 |
| [Q-006](#q-006) | answered | M2 |
| [Q-007](#q-007) | answered | M2 |
| [Q-008](#q-008) | answered | M1 |
| [Q-009](#q-009) | answered | M1 |
| [Q-010](#q-010) | answered | M5 |
| [Q-011](#q-011) | answered | M6 |
| [Q-012](#q-012) | open | device traces (deferred) |
| [Q-013](#q-013) | answered | M0 |
| [Q-014](#q-014) | answered | M4 |
| [Q-015](#q-015) | open | device traces (deferred) |
| [Q-016](#q-016) | answered | M6 |
| [Q-017](#q-017) | answered | M7 (Wordmark) |
| [Q-018](#q-018) | answered | M7 (Wordmark) |
| [Q-019](#q-019) | answered | M7 (Wordmark) |
| [Q-020](#q-020) | answered | before the docs site is published |
| [Q-021](#q-021) | answered | M10, task 1 |
| [Q-022](#q-022) | answered | M10, task 1 |
| [Q-023](#q-023) | answered | M11 task 3 |

---

### Q-001
**Question:** What is the product name and npm scope? (`Particle Player` / `@pp/*` were placeholders.)
**Context:** Affects package names, element tag, docs. **Options:** — **Answer:** Flecker, with the npm scope `@flecker` (2026-12-10); the element is `<flecker-player>`. The rename sweep is done. Until then (from 2026-12-07) `Particle Player` and `@pp/*` were placeholders. See [ADR-0039](ADR-0039-name-flecker.md).

### Q-002
**Question:** License?
**Context:** Open-source vs. internal affects how much the std library can borrow from the reference's ideas (ideas only; no code copying either way). **Options:** MIT, Apache-2.0, proprietary. **Answer:** MIT (2026-12-07). See [ADR-0010](ADR-0010-mit-licence.md).

### Q-003
**Question:** Repo shape and tooling.
**Context:** Several packages with strict size budgets. **Leaning:** pnpm workspace monorepo, TypeScript, tsup or Rollup, Vitest, Playwright for the browser matrix, size-limit in CI, Changesets for releases. **Answer:** The leaning, as stated (2026-12-07). See [ADR-0011](ADR-0011-repo-tooling.md).

### Q-004
**Question:** How do we judge visual parity with the reference hero?
**Context:** We can't ship their assets. **Options:** side-by-side recordings reviewed by eye; measured metrics (shape radius in px, cycle timing, colour swatch). **Leaning:** metric checklist + recorded review. **Answer:** Metric checklist plus a recorded side-by-side review (2026-12-07). The checklist is in the [reference scene plan](../04-plans/reference-scene-plan.md).

### Q-005
**Question:** Do operators need stages beyond `world` and `clip` (e.g. `view`, `screen` with pixel snapping)?
**Context:** [scene-api](../03-specs/scene-api.md). **Answer:** No. v1 has only `world` and `clip` (2026-12-07). Adding a stage later needs an ADR.

### Q-006
**Question:** Own param schema implementation, or build on a validation library (zod, valibot)?
**Context:** Size budget (NFR-010) vs. ecosystem familiarity. **Leaning:** own minimal builders (< 2 KB) with an optional zod bridge. **Answer:** Own minimal builders (< 2 KB) with an optional zod bridge outside `@flecker/core` (2026-12-07). See [ADR-0012](ADR-0012-own-param-builders.md).

### Q-007
**Question:** GLSL ES 3.00 only, or also generate 1.00 for WebGL1?
**Context:** ADR-0003 says WebGL2 only, which implies 3.00. Confirm and close. **Answer:** GLSL ES 3.00 only, as [ADR-0003](ADR-0003-webgl2-first.md) implies (2026-12-07).

### Q-008
**Question:** When hidden or off-screen, keep a cheap rAF ticking (reference) or cancel and resume?
**Context:** Cancel saves a little power; keeping it is simpler and avoids resume races. Measure. **Answer:** Cancel and resume (2026-12-07). See [ADR-0013](ADR-0013-cancel-loop-when-hidden.md).

### Q-009
**Question:** Use `preserveDrawingBuffer: true` for snapshots, or copy on demand?
**Context:** `true` can cost bandwidth on tiled mobile GPUs. Alternative: on `pagehide`, render one more frame and `readPixels`/`toBlob` immediately. **Answer:** Copy on demand on `pagehide`/hidden; `preserveDrawingBuffer` stays `false` (2026-12-07). See [ADR-0014](ADR-0014-snapshot-copy-on-hide.md).

### Q-010
**Question:** Should adaptive tier downgrade be on by default?
**Context:** [quality-tiers](../03-specs/quality-tiers.md). Risk: a one-off jank (e.g. tab switch) downgrades unfairly. **Answer:** Yes, on by default with hysteresis (2026-12-07). See [ADR-0015](ADR-0015-adaptive-tier-default-on.md).

### Q-011
**Question:** Offer an optional build-time precompile (minify/validate GLSL, inline scenes) for production?
**Context:** ADR-0001 is runtime-first; a precompile could be an optimisation, not a requirement. **Answer:** No precompile in v1 (2026-12-07). Clients always compile at runtime, as [ADR-0001](ADR-0001-runtime-first-core.md) intends.

### Q-012
**Question:** Add a "bake position to texture" pass so density/draw/sim don't each re-evaluate the pipe?
**Context:** ADR-0002 consequence. Decide from M5 profiles. The [M5 profile](../01-research/m5-profile.md) found that one more evaluation of `main`'s pipe costs about 0.5 ms of a 1.3–1.7 ms frame at laptop size and about 0.2 ms on `medium`. That is the largest cost per pass, and the pipe runs in the density pass, the draw and the awake simulation. The frame still has about 4× headroom against 6 ms on this GPU. **Answer:** Not in M5 (decided 2026-12-08). Reopen in M6 if the mid-phone trace shows vertex-bound frames, i.e. pipe evaluation over a third of a frame that misses 50 fps. A bake would then cover only sets read by two or more passes, on devices with float targets. The M6 device traces were deferred on 2026-12-08 (M6 closed without them), so this stays open until a mid phone is traced with `examples/m7/trace.html`.

### Q-013
**Question:** Which linter and formatter (if any) does CI run?
**Context:** The build order lists "lint" in M0's CI, but [ADR-0011](ADR-0011-repo-tooling.md) names no linter, and new tools need an ADR. Until this is answered, CI runs `tsc --noEmit` as its types step. NFR-052 (doc comments on public APIs) will need a lint rule by M8. **Options:** ESLint + Prettier; Biome (lint and format in one tool); TypeScript only until M7. **Answer:** Biome (2026-12-07). See [ADR-0016](ADR-0016-biome-lint-format.md).

### Q-014
**Question:** How should `@flecker/core` stay within NFR-010 (≤ 25 KB min+gzip) once M4–M6 land?
**Context:** M3's particle compiler, draw passes, buffers and capture took core from 13.45 to about 19.9 KB (measured 2026-12-07 on the M3 branch). Measured costs: position capture about 0.5 KB, error-message text about 0.8 KB. M4 (pass graph, render targets, `simulate`, `density`, signals), M5 (tiers, present pass, adaptive downgrade) and M6 (background swaps, presets) still have to fit in about 5 KB. NFR-010 puts the compiler inside the budget. **Options:** raise the core budget (an NFR change); split the compiler into its own entry or package so a precompiled scene needs only the runtime; move capture to a separate entry (about 0.5 KB); shorten messages in production builds (about 0.8 KB). **Answer:** Raise the budget: NFR-010 becomes ≤ 35 KB min+gzip for core (runtime + compiler + WebGL2 backend); no compiler split (2026-12-08). See [ADR-0023](ADR-0023-core-size-budget-35kb.md).

### Q-015
**Question:** How should adaptive downgrade treat a browser that caps `requestAnimationFrame` at 30 Hz (iOS Low Power Mode, some battery savers)?
**Context:** [ADR-0015](ADR-0015-adaptive-tier-default-on.md) averages the frame interval over a 2 s window against `minFps` 50. A 30 Hz cap reads as slow on every tier, so the player steps down to `low` and gains nothing. The M5 profile could not cover this: nothing was slow on this Mac, throttled or not. **Options:** detect a steady interval near 33.3 ms and treat it as a cap; compare GPU or JS frame time with the budget instead of the interval; leave it and document it. **Answer:** — (decide from a Low Power Mode trace on a real iPhone; the M6 device traces were deferred on 2026-12-08).

### Q-016
**Question:** Why does the NFR-006 allocation test (`e2e/m5-perf.spec.ts`) sometimes measure about 1.3–1.4 KB a frame against the 1 KB budget of [ADR-0027](ADR-0027-frame-loop-allocation-budget.md), and how should it be fixed?
**Context:** In the failing runs, `pointerTrail`'s `update` was the top site at about 700 B a frame; passing runs total 630–780 B, with `update` near 20 B. The same failures happened on `main`'s M5 build (3 of 4 runs), so M6 did not cause them. Sampling the best of three windows was tried and reverted, because a negative control showed that it hides a real per-frame array of about 440 B.
**Answer:** A deopt inside the measurement window (2026-12-08). V8's deopt log (`--log-deopt`) showed `update` deopting with "insufficient type feedback" on its fade's falling half. Steady pointer motion never reaches that path: the 24-slot ring is overwritten before any slot ages past `rise × life` (30 frames). The same is true of the idle branch, a frame with no move. Whenever the sweep first pauses for a few frames, the optimised code is thrown away, and unoptimised `update` boxes about 4.9 KB a frame until V8 optimises it again. Forcing one deopt inside the window reproduces the signature. When the first pause falls inside the window rather than the warm-up, the test fails. The fix is in `@flecker/std`: `update` is now straight-line code, with the envelope as `sin(max(min(age/rise, (1-age)/(1-rise)), 0) · π/2)` (the same values) and the idle time as a select. After the fix, V8 logs no deopt of `update` with a pause inside the window, and the test passes 10 of 10 runs. With a per-frame array injected, the unchanged single-window test still fails (2 of 2). The same log showed `sequence`'s `frame` hook deopting at the first blend ("not int32"). During the hold, `Math.max(0, x)` returns the integer 0, so V8 had recorded integer-only feedback for the smoothstep, and core created every output as the integer 0. The hook now clamps with `-0`, and core creates float outputs as `-0` (see [plugin-api](../03-specs/plugin-api.md)). Neither tier deopts it any more, and a normal run's total dropped from about 600 to about 300 B a frame.

### Q-017
**Question:** How does a plugin take a string value, such as the word for the `text` shape (FR-101)?
**Context:** Params are numbers, colours, booleans and enums ([params](../03-specs/params.md)); a string can't be a uniform. **Options:** a structural `p.text` param whose change recompiles in the background like a count (FR-062); a scene option outside params. **Answer:** A structural `p.text` param: no uniform, a change rebuilds in the background, `maxLength` cuts long strings (2026-12-08). See [ADR-0033](ADR-0033-text-params-and-sampled-text.md).

### Q-018
**Question:** Which fonts may the `text` shape render?
**Context:** Pages load no remote fonts ([ADR-0025](ADR-0025-nowind-for-ui.md)), and system fonts differ between platforms, which breaks FR-101's "same text, font and seed give the same points" across machines. **Options:** system fonts only, same points per machine; ship one font file with the gallery and load it before sampling. **Answer:** Ship one OFL font with the gallery (Paper Mono Bold) and load it with `FontFace` before mounting; outlines match everywhere, rasterised edges within a pixel across engines (2026-12-08). See [ADR-0033](ADR-0033-text-params-and-sampled-text.md).

### Q-019
**Question:** How does a sampled shape map a varying number of samples onto a set's fixed count?
**Context:** A word gives as many samples as its glyph area allows; the set has a fixed count per tier. Raised in the [scene-sources](../05-drafts/scene-sources.md) draft. **Options:** repeat samples, cull particles, jitter repeats. **Answer:** Each particle takes a seeded random ink pixel, moved by a seeded jitter, so any count fills the word (2026-12-08). See [ADR-0033](ADR-0033-text-params-and-sampled-text.md).

### Q-020
**Question:** Where is the docs site published, and how is it built for publishing?
**Context:** [ADR-0036](ADR-0036-docs-site-built-in-repo.md) builds the site locally into `site/dist/`, and work has no hosted CI ([ADR-0017](ADR-0017-local-verification.md)). Publishing also depends on the package name (Q-001): the site names the packages and their import paths. **Options:** a static host fed by a local build and upload; GitHub Pages from a pushed build; not publishing until the first npm release. **Answer:** GitHub Pages from a pushed local build (2026-12-10), first published when the repository becomes public (the packages are not published to npm): [ADR-0042](ADR-0042-docs-site-on-github-pages.md) (accepted 2026-12-10).

### Q-021
**Question:** Who loads an image or SVG source before its scene is prepared?
**Context:** Attribute generators are synchronous (`generate()`), and decoding an image is not. Text and Portrait leave loading to the page (a font, `loadFaceMap`). The [scene-sources](../05-drafts/scene-sources.md) draft wanted `ready` to wait for async sources. A JSON scene mounted by `<flecker-player>` or `@flecker/react` has no page code that knows its sources. Raised by the [sources plan](../04-plans/sources-plan.md). **Options:** (a) `@flecker/std` exports `loadSources(scene)`, which pages await before mounting, and a source not loaded gives an `error` event; no change to core or the adapters. (b) Core lets `generate()` return a promise and waits for it before `ready`, with a timeout; every adapter works unchanged, at a cost in core bytes (NFR-010) and an ADR. (c) (a) now, (b) when an adapter needs it. **Answer:** (a): `@flecker/std` exports `loadSources(scene)`, pages await it before mounting or swapping, and a source not loaded gives an `error` event with its path; core and the adapters are unchanged (2026-12-09). See [ADR-0038](ADR-0038-sources-loaded-by-std.md).

### Q-022
**Question:** Should particles take the colour of the image pixel they were sampled from?
**Context:** Looks colour from the radius, depth or `x.life` (`std/ramp`), not from a per-particle colour. `std/imagePoints` can pack a pixel's sRGB into its fourth component, but nothing reads it. Raised by the [sources plan](../04-plans/sources-plan.md). **Options:** tone only, through `ramp` by `life` (v1); a look that reads a colour attribute; a colour channel in `Extra` that operators write and looks read (core, an ADR). **Answer:** Tone only for M10: `std/image` writes the tone to `x.life` and `std/ramp` with `by: 'life'` colours it; `std/imagePoints` still packs the pixel's sRGB in `w`, unread, so pixel colour can come later without changing the attribute (2026-12-09). See [ADR-0038](ADR-0038-sources-loaded-by-std.md).

### Q-023
**Question:** How closely must a pointer pass match across frame rates, and how should the trail feed the spring to get there?
**Context:** The [M11 spike](../01-research/m11-spring-spike.md) found the spring itself exact at any frame rate. A pass through the trail did not match: with today's trail life (1.67 s, longer than the 0.4 s the 24-point ring holds) points are dropped at full strength and the gaps do not shrink with frame time; with a life inside the ring, a pass differed by 13.5, 6.0 and 2.5 px at 30, 60 and 120 fps from 240 fps, of a 109 px push, because the trail's ages and strengths change once a frame. Moving the newest point across the sub-steps did not help. Raised by [ADR-0041](ADR-0041-spring-simulation.md) and FR-036, whose 0.5 px is met for a released particle only. **Options:** (a) accept it: FR-036's limit applies to the free spring, a spring scene uses a trail life inside its ring, and a pass differs by a few percent with frame rate; (b) as (a), and also age the trail inside the step (the shader gets each point's age and computes its envelope at every sub-step), not measured yet; (c) (a) now, and (b) if a device test shows a difference people can see. **Answer:** (a) (2026-12-10): FR-036's 0.5 px applies to the free spring; a pass may differ by a few percent of its largest offset, and the spring's trail records on a fixed clock with a life inside its ring. Option (b) is a follow-up if a device shows a visible difference. See [ADR-0041](ADR-0041-spring-simulation.md).
