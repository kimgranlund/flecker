---
name: particle-scene
description: Author a Flecker scene end to end in one loop, sketch → see → tune → bake → prove (ADR-0037). Use to make a new gallery scene or docs-site example, change how a scene looks or moves, or turn values tuned in devtools or a panel screenshot into a scene's defaults. NOT for writing a core feature, changing the colour pipeline, or a std plugin no scene needs yet (follow CLAUDE.md for those).
argument-hint: <idea, or the scene to change>
---

# particle-scene

One loop for one scene: **sketch → see → tune → bake → prove**. The user judges how it
looks; you do the rest. Decided in [ADR-0037](../../../docs/06-decisions/ADR-0037-scene-authoring-loop.md)
(accepted 2026-12-09). Read `AGENTS.md` first; its rules win over this file.

Two scripts serve the loop: `tools/bake-preset.mjs` (step 5) and `tools/check-scene.mjs`
(step 6). Both need `pnpm build` first.

## 1. Sketch

Settle the brief in a few lines before writing code. Ask only what you cannot infer:

- What it shows and how it moves at rest; what the pointer (or touch) does.
- Inputs: an image (baked to a map offline, like Portrait), text and font (Wordmark), or none.
- Where it goes: a gallery scene (`scenes/<name>.ts`), a docs-site example
  (`site/examples/NN-slug.js`), or both. A new gallery scene gets both, in the same change.

Start from the nearest scene, not a blank file:

| Pattern | Start from |
|---|---|
| A cloud or disc of points under a field | `scenes/galaxy.ts` |
| Particles flowing along a velocity field | `scenes/currents.ts` |
| A lattice or sheet that waves; pointer drops ripples | `scenes/tide.ts` |
| Points sliding along precomputed curves | `scenes/attractor.ts` |
| Points sampled from text | `scenes/wordmark.ts` |
| Points sampled from an image map; scene-local plugins | `scenes/portrait.ts` |

## 2. Build

Rules from the accepted ADRs (they are not optional):

- Position is a pure function of attributes, time, params and signals (ADR-0002). Every
  tunable number is a typed param (`p.float`, `p.color`, …), never a literal in GLSL (ADR-0006).
- All randomness is seeded (`seed:` on the scene; `$helper(hash)` in GLSL). No `Math.random()`.
- Colours are sRGB hex (ADR-0007). Counts follow the tier: `tier({ low, medium, high })`.
- A plugin made for one scene is namespaced to it (`face/pose`), lives in the scene file, has
  doc comments with an `@example`, and is registered wherever the scene is loaded from JSON
  (`examples/m7/index.html` and the JSON test). `std/*` is only for built-ins.
- The scene's doc comment lists its param paths (`particles.<set>.position.N.*`,
  `passes.N.look.*`): devtools and bakes use them.

Traps already hit. Each one cost a round of debugging:

- **Additive looks need something opaque under them.** `ramp` and `glowPoint` add light with
  alpha 0; on a transparent canvas WebKit drops it and the stage is blank, with no error. Put
  `screen(backdrop({ inner, outer }))` first, or draw an opaque look such as `depthPoint`.
- **Image maps load before the scene is prepared.** Attributes are made synchronously, so
  `await loadFaceMap(...)` (or the scene's own loader) first. Guard it with
  `typeof createImageBitmap === 'function'`: the site build imports examples in Node.
- **Fonts load before mounting** a text scene (Wordmark): otherwise points come from a
  fallback face.
- **Never fade or transform the WebGL canvas** for transitions; fade a cover element over it.
  Fading the canvas made swaps up to 8x slower in software GL.
- **Structural params** (counts, text, sampling) rebuild the scene; keep them out of what
  the user tunes live, or warn that dragging them is slow.

## 3. See

Serve and open the scene where the user can watch:

1. `pnpm build` if packages changed; `node tools/serve.mjs` (port 4173) if not running.
2. Export the JSON (step 5's command) and open
   `http://127.0.0.1:4173/examples/m7/?devtools#<id>` in the browser pane; show the pane.
   For a site example, `pnpm site`, then `/site/dist/examples/<slug>.html`.
3. Look before you claim it works: take a screenshot; it must show the scene, not a blank or
   black stage. Read the console for errors.

## 4. Tune

The user tunes; you do not guess taste.

- Point them at **devtools** (the `?devtools` overlay): Params lists every param, Presets
  lists the ones changed and exports the params as JSON with full paths (shown in its text
  box, or downloaded). Ask the user to paste that JSON.
- If they send a screenshot of the gallery panel instead, map each label to its path from
  the scene's `controls` list in `examples/m7/index.html`, and say which params the
  screenshot did not show, so none are silently left out. Values they did not change stay.
- When a new screenshot or preset arrives mid-bake, it replaces the earlier one: stop any
  running verify, apply the new values, and start again.

## 5. Bake

Make the tuned values the scene's defaults, in this order:

1. Save the preset JSON the user pasted to a file in the scratchpad, then
   `node tools/bake-preset.mjs scenes/<name>.ts <preset.json>`. It compiles the scene at
   every tier and prints each param that differs (`path: old → new`), and each path the
   scene does not have. A param set with `tier()` shows every tier's value: ask which tier
   the user tuned on before changing one of those. A preset for another scene is refused.
2. Write each value where it is set in the scene source: the argument to the plugin call
   (`facePose({ depth: 0.15 })`, `ramp({ alpha: 0.26 })`). Change a plugin's own default
   only if the user means every scene that uses it.
3. `node tools/bake-preset.mjs scenes/<name>.ts <preset.json> --check` must pass (exit 0);
   it then rewrites `examples/m7/<name>.json` (or `--out <file>`). It never edits the
   TypeScript, so a failing check means a value is still unbaked.
4. `pnpm site` so the docs-site example (which imports the scene) matches.
5. Reload the page and read the values back (for example the panel's slider values) before
   reporting them baked. Report a table of param, old value and new value.

## 6. Prove

1. `node tools/check-scene.mjs <id>` (the gallery id; the scene must be in `SCENES` and
   exported): it opens the gallery on a server of its own in Chromium, Firefox and WebKit and
   needs no errors and over 3% of the stage lit in each. It also prints frame times
   (software GL in headless Chromium is slow) and the tier, and warns when no screen pass
   comes before the first draw. `--tier low`, `--browsers webkit` and `--seconds 6` narrow
   or lengthen a run. The docs-site example is checked by `e2e/m9-site.spec.ts` in verify.
2. A new gallery scene also needs: its entry in `examples/m7/index.html` (id, `src`, `note`,
   `controls`), a case in `packages/std/test/json.test.ts`, its row in `e2e/m7-perf.spec.ts`,
   a docs-site example, the gallery list in `docs/04-plans/milestone-notes.md` (the "Demos" note), and a line in the plan that asked for it.
3. `python3 tools/check_docs.py docs`, then `pnpm verify` (run it in the background; it
   takes about three minutes). Report the totals.
4. Commit only when the user asks (local only, no push), staging files by path.

## Done means

The scene draws in every engine, the user has seen it, the source, gallery JSON and site
agree, and `pnpm verify` passed. Say plainly what was not checked (real devices, Edge).
