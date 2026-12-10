---
title: ADR-0037 Scenes are authored in one loop: tune in devtools, bake by diff, prove by pixels
status: accepted
updated: 2026-12-09
deciders: project lead
related: [FR-090, FR-092, FR-100, FR-112, ADR-0007, ADR-0011, ADR-0025, ADR-0034, ADR-0036, specs/devtools, specs/color-and-blending]
---

# ADR-0037: Scenes are authored in one loop: tune in devtools, bake by diff, prove by pixels

## Context
Since M7 the project has grown by adding original scenes (`scenes/*.ts`), each exported to
gallery JSON (`tools/export-scene.mjs`) and, since M9, shown on the docs site (ADR-0036).
Making one is a loop: write the scene, look at it, tune its params, make the tuned values the
defaults, and check it draws everywhere. Each step is done by hand today, and each has failed
at least once:

- **Tuning.** The gallery's panel is a hand-kept list of labels, ranges and param paths in
  `examples/m7/index.html` (Portrait has 10 of the scene's params). Tuned values came back as
  screenshots of that panel, so each label had to be mapped to its path by hand, and values
  cut off in a screenshot were missed. `@flecker/devtools` already lists every param from its
  schema (FR-090) and its Presets panel exports them as preset JSON with full paths and lists
  the ones changed from the scene's values (FR-092, ADR-0034).
- **Baking.** Tuned values were written into the scene source, then the JSON regenerated and
  the site rebuilt, all by hand. A step forgotten leaves the gallery, the site and the source
  disagreeing; the JSON test catches only the second.
- **Proving.** Three docs-site examples drew nothing in WebKit while every test passed: they
  used only additive looks, which composite away on a transparent canvas (the known limit in
  [color-and-blending](../03-specs/color-and-blending.md#implementation)). The tests checked
  for errors, not pixels. Reading a WebGL canvas back returns zeros without
  `preserveDrawingBuffer`, so the check that now catches it (FR-112) counts lit pixels in an
  element screenshot.

Scenes are also written by Claude sessions, which work from instructions, not memory. New
tools need an ADR (ADR-0011); these are scripts on the tools we already have.

## Decision
We will author scenes in one loop, **sketch → see → tune → bake → prove**, written down as
the project skill `.claude/skills/particle-scene/` and served by two scripts:

1. **Tune in devtools.** Params are tuned in `@flecker/devtools` (the gallery with `?devtools`),
   and the result is handed back as the Presets panel's JSON, not as a screenshot. The
   gallery's own panel stays as a short, curated set for visitors and is not the authoring
   tool.
2. **Bake by diff.** `tools/bake-preset.mjs <scene.ts> <preset.json>` loads the scene in
   Node, compares the preset with the scene's own values and prints each param that differs
   (path, old, new). The values are then written into the scene source by hand or by the
   session, and `--check` fails unless the scene now matches the preset; on success it
   regenerates the gallery JSON. The script does not rewrite TypeScript.
3. **Prove by pixels.** `tools/check-scene.mjs <scene>` opens the scene in Chromium,
   Firefox and WebKit and reports errors, the share of the stage lit (from an element
   screenshot), frame time and the quality tier. It fails on an error or a dark stage, and
   warns when a scene draws only additive looks with nothing opaque beneath them. The
   warning lives in the tool, not in `@flecker/core`.

A new scene gets its gallery entry and a docs-site example (`site/examples/`, importing the
scene as Portrait does) in the same change.

## Consequences
- Good: tuned values come back exact, with every param available, not only the panel's.
- Good: the source, the gallery JSON and the site cannot silently disagree after a bake.
- Good: rendering failures that raise no error are caught before commit, in every engine.
- Good: the skill carries the traps found so far (an opaque layer under additive looks,
  decoding image maps before prepare, never fading the WebGL canvas itself) to every session.
- Bad / costs: two scripts to keep, and the skill must follow the specs as they change.
- Bad / costs: baking stays a manual edit; a preset of many changed params means many edits.
- Follow-ups: build `bake-preset.mjs` and `check-scene.mjs` (with `node --test` tests, in
  `pnpm test:tools`); move the lit-pixel helper out of `e2e/m9-site.spec.ts` so both use it;
  add the requirements for the two scripts to `functional.md` and the traceability matrix
  when they are built. Until then the skill does those steps by hand.

## Alternatives
| Option | Why not |
|---|---|
| Three skills (author, bake, verify) | The steps are one loop with one subject; split, each skill repeats the others' context and a session has to know to chain them. |
| Keep tuning with the gallery panel and screenshots | Hand-kept paths drift, only listed params can be tuned, and values are lost to cropping. |
| `bake-preset` rewrites the TypeScript source | Params are set in nested plugin calls, shared objects and `tier()` values; rewriting them needs a parser we do not have (TypeScript 7 has no compiler API) and risks silent wrong edits. A diff plus `--check` is exact. |
| Scenes read their defaults from a sidecar preset file | Splits one scene over two files and makes source defaults lie; the scene stays the single source. |
| Warn about additive-only scenes at run time in core | Costs bytes in the 35 KB budget (NFR-012) for an authoring mistake, and the pipeline is deliberately unchanged (colour-and-blending known limit). |
| Read the canvas back to check it draws | Returns zeros without `preserveDrawingBuffer`, which scenes should not pay for. |
