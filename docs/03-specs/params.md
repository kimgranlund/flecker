---
title: Params
status: draft
updated: 2026-12-07
related: [FR-060, FR-061, FR-063, FR-064, ADR-0006, NFR-050]
---

# Params

## Summary
One typed schema per plugin (and per scene) is the single source of truth for a value's
type, default, range, UI hint, uniform binding and JSON field ([ADR-0006](../06-decisions/ADR-0006-params-single-source.md)).
Value changes update uniforms only; changes to *structural* params trigger a background recompile.

## Requirements covered
FR-060, FR-061, FR-063, FR-064, NFR-050.

## Builders (Normative)
| Builder | GLSL type | Options |
|---|---|---|
| `p.float(d, o?)` | `float` | `min`, `max`, `step`, `unit` (`px`, `s`, `rad`, `ratio`) |
| `p.int(d, o?)` | `int` | `min`, `max` |
| `p.bool(d)` | `bool` | |
| `p.vec2/3/4(d, o?)` | `vec*` | per-component `min`/`max` |
| `p.color(hex, o?)` | `vec3` (linear) | `alpha?: true` → `vec4`; authored as sRGB hex and converted to linear on the CPU. Until the present pass lands (M5, ADR-0007), each program encodes back to sRGB as it writes; see [color](color-and-blending.md) |
| `p.enum(values, d)` | `int` | values mapped to indices |
| `p.angle(d)` | `float` (rad) | authored in degrees |
| `p.count(d, o?)` | — (structural) | marks recompile on change |
| `p.ref(kind)` | — (structural) | a nested plugin ref (e.g. shape list) |
| `p.text(d, o?)` | — (structural) | a string such as a word to sample; `maxLength` (default 64) cuts longer ones, reported as clamped; reading it in GLSL is a compile error ([ADR-0033](../06-decisions/ADR-0033-text-params-and-sampled-text.md)) |

Common options: `label`, `group`, `description`, `hidden`, `structural` (forces recompile),
`perFrame` (value can be a function of time/signals, compiled to uniform update).

## Paths
Every param has a dot path from the scene root, used by `params.set`, devtools, presets and errors:
```
particles.main.position.0.shapes.1.knotQ
passes.2.look.color
scene.timeScale
```
Plugins may declare `alias` names to expose short paths (`main.color`).

## Runtime API
```ts
player.params.get('particles.main.position.0.hold');          // typed
player.params.set('passes.2.look.color', '#ffffff');           // value → uniform
player.params.set('passes.0.size', 64);                         // structural → recompile
player.params.batch(() => { ... });                            // one frame, one recompile max
player.params.subscribe(path, cb);
player.params.toJSON(); player.params.load(preset);            // presets
```
- Sets made before the scene first compiles (right after `createPlayer`) are queued and
  become the first compile's values; unknown queued paths are `error`s then.
- While a `setScene` is preparing, `params` address the incoming scene: sets queue for it
  and `get` returns `undefined` until it swaps in ([scheduler](scheduler.md#atomic-swap)).

## Validation (FR-064)
- Out-of-range numbers are clamped and reported via `warn` (once per path).
- Wrong types are rejected with an `error` event; the old value stays.
- Unknown paths in a preset are reported and ignored (forward compatibility).

## Serialisation (FR-063)
```json
{
  "version": 1,
  "scene": "acme/hero",
  "params": { "particles.main.position.0.hold": 6, "passes.2.look.color": "#5E8484" }
}
```
- `toJSON()` writes every current value; `scene` is the scene's `name` when it has one.
- `load(preset)` takes the object or its JSON text, applies it in one batch (at most one
  recompile), warns on a different `scene` name and on unknown paths, and reports bad
  values as `error`s.
- Plugin `version` bumps allowing `migrate(oldValues)` hooks are not built (M8 or later).

## Linker integration
Each plugin instance gets a uniform struct generated from its schema. Structural params
are not uniforms; they are inputs to the compiler. Params that no chunk reads raise a
lint warning (I-27).

## Open questions
- None. Own builders with an optional zod bridge were decided in [ADR-0012](../06-decisions/ADR-0012-own-param-builders.md).

## Implementation
- **Built (M2):** builders and types in `packages/core/src/params/` (`builders.ts`, `types.ts`, `coerce.ts`, `color.ts`); `player.params` (`get`, `set`, `batch`, `subscribe`) in `runtime/params.ts`, with typed dot paths derived from the scene (`ParamMap` in `define/scene.ts`). Value changes upload one uniform; structural params (`p.count`, `p.ref`) re-prepare the scene with current values carried over. Clamps warn once per path; bad values and unknown paths are `error` events and the old value stays.
- **Built (M7):** `p.text` (ADR-0033), tested in `packages/core/test/params.test.ts` and `particles.test.ts`.
- **Validation:** plugin defaults are checked at compile too; a use whose default is invalid is skipped with an `error`.
- **Tests:** `packages/core/test/params.test.ts`, `fuzz.test.ts` (seeded fuzz of `coerce`, `resolveValues` and `params.set`, FR-064), `define.test.ts` (type tests on `ParamMap` and `player.params` with `expectTypeOf` and `@ts-expect-error`, checked by `tsc`), `e2e/m2.spec.ts` (FR-061 counts `compileShader` calls).
- **Built (M6):** `params.toJSON()` and `params.load(preset)` and the pre-compile queue in `runtime/params.ts`. Tested in `packages/core/test/presets.test.ts` and `e2e/m6.spec.ts`.
- **Not yet:** `alias`, `perFrame`, scene-level params (`scene.timeScale`), `particles.<set>.count` as a settable path (counts change through `tier()` or `setScene`), `migrate` hooks and the zod bridge (deferred to M8 tooling, 2026-12-08).
