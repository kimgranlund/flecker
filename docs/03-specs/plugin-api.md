---
title: Plugin API
status: implemented
updated: 2026-12-10
related: [ADR-0021, ADR-0022, FR-012, FR-014, FR-035, FR-042, FR-070, FR-071, FR-072, FR-073, FR-104, FR-105, FR-106, NFR-051, ADR-0038]
---

# Plugin API

## Summary
One pattern for every extension point: `define<Kind>({ name, params, glsl?, hooks? })`
returns a **factory**. Calling the factory with param overrides returns a serialisable
`Ref` for use in a Scene. The compiler finds the definition by `name` in the registry.

## Requirements covered
FR-012, FR-014, FR-035, FR-042, FR-070 – FR-073, FR-104 – FR-106, NFR-050, NFR-051.

## Extension points

| Kind | `define*` | GLSL contract | Hooks |
|---|---|---|---|
| Shape | `defineShape` | `vec3 $fn(float r, float t, vec2 uv)` (FR-014); unit-sized when `r` is 1 | — |
| Operator | `defineOperator` | `vec3 $fn(vec3 p, Attribs a, inout Extra x)`; `stage: 'world' \| 'clip'` (clip: `p` is the projected position in CSS px, centre origin, y up) | `frame(ctx, out)`, `phases(values)` |
| Morph | `defineMorph` | `vec3 $fn(vec3 a, vec3 b, float k)` | — |
| Attribute | `defineAttribute` | — (read as `$a.<name>`) | `generate(count, rng, values) → Float32Array`; `size` 1–4 |
| Simulation | `defineSimulation` | `vec4 $fn(vec4 prev, Attribs a, vec2 screen, float dt)`: `screen` is the particle's world xy in CSS px (no clip-stage operators), `dt` elapsed seconds; may read `$s.<child>.<field>` | `sleepWhen(ctx) → boolean` |
| Signal | `defineSignal` | declares `uniforms` (types `float`, `vec2`, `vec3`, `vec4`, optionally arrays) and `cpu` values | `enabled(env)`, `attach(ctx)`, `update(state, ctx, uniforms, cpu)`, `detach(state)` ([signals](signals.md)) |
| Look | `defineLook` | `vertex`: `float $fn(vec3 world, Attribs a, Extra x, out float depth)` returns the point size in CSS px; `fragment`: `vec4 $fn(vec2 coord, float depth, float jitter, Extra x)` returns premultiplied linear colour; `coord` is −1…1 across the point | `blend` |
| Layer | `defineLayer` | fragment `vec4 $fn(vec2 p)`: `p` in CSS px from the canvas centre, y up; returns premultiplied linear colour | — |
| Pass | `definePass` | depends | raw passes: `hooks.setup({ gl, params })`, `hooks.execute({ gl, frame, state, params, framebuffer, linear })`, `hooks.dispose({ gl, state })`; `framebuffer` is the target bound for the pass (the linear scene target on the present path, [ADR-0007](../06-decisions/ADR-0007-color-pipeline.md)) |

`Attribs` holds `index` (the particle's index as a float, from the vertex ID, no buffer)
and one field per attribute of the set. `Extra` holds per-particle values operators pass
to the look: `intro` (0 at the start field, 1 arrived; default 1) and `highlight`
(default 0, written from M4), `density` (default 0, from a `density` pass, [ADR-0024](../06-decisions/ADR-0024-state-buffers-signals-density.md)) and `life` (default 0, written by lifetime operators such as `drift`, [ADR-0026](../06-decisions/ADR-0026-extra-life-and-emit-from.md)). Fields are fixed ([ADR-0021](../06-decisions/ADR-0021-child-plugins-extra-channel-frame-hooks.md)).

## Child plugins
A definition may declare named children: other plugin refs it calls from its GLSL
([ADR-0021](../06-decisions/ADR-0021-child-plugins-extra-channel-frame-hooks.md)).

```ts
const sequenceOp = defineOperator({
  name: 'std/sequence',
  params: { hold: p.float(6, { min: 0, unit: 's' }), blend: p.float(0.5, { min: 0, unit: 's' }), radius: p.float(1) },
  children: { shapes: { kind: 'shape', many: true }, morph: { kind: 'morph', default: polarLerp() } },
  outputs: { from: 'int', to: 'int', k: 'float' },
  hooks: { frame: ({ time, values, children }, out) => { /* clock-timeline: sequence timing */ } },
  glsl: `vec3 $fn(vec3 p, Attribs a, inout Extra x) {
    vec3 from = $c.shapes($o.from, $p.radius, $time, $a.uv);
    vec3 to = $c.shapes($o.to, $p.radius, $time, $a.uv);
    return $c.morph(from, to, $o.k);
  }`,
});
sequenceOp({ hold: 6, shapes: [shell(), braid()], morph: polarLerp() }); // children by name
```

- A ref holds children under `children`; the factory takes them by name with the params.
  A child with a `default` may be left out.
- `$c.<name>(args)` calls a single child. A `many` child takes its index first,
  `$c.<name>(i, args)`; the linker emits a dispatcher over only the listed children.
- Children's params live under the parent's path: `particles.main.position.0.shapes.1.knotQ`.

## Operator hooks
- `frame(ctx, out)` runs once per frame before drawing. `ctx` holds `time`, `elapsed`,
  `view` (`{ width, height, minSide, dpr }`), the operator's current `values` and the
  number of each `many` child. It writes the declared `outputs` into `out`, which GLSL reads
  as `$o.<name>`. It must be a pure function of its inputs and allocate nothing (NFR-006).
  If it throws, the player emits an `error` with the operator's path and the outputs keep
  their last values.
  `out` starts with `int` outputs at 0 and `float` outputs at -0, so V8 stores the float
  fields as doubles. A hook keeps a float output a double throughout: clamp with `-0`, not
  the integer literal `0`. Integer-only values during a hold make V8 deopt the hook when the
  first fraction arrives ([Q-016](../06-decisions/open-questions.md#q-016)).
- `phases(values)` returns `{ [name]: { delay, duration, ease? } }`. The clock registers
  each as `<set>.<name>` (`main.intro`), and `$phase(name)` in the operator's GLSL reads
  its own. When a param it reads changes, the clock updates without recompiling.
- `attributes`: a definition may declare attributes it reads (`{ home: random2() }`). The
  compiler adds them to the set unless the set already has one of that name; a size
  mismatch is an error with the path. A declaration by name only (a literal
  `{ kind: 'attribute', name, params: {} }`, not a factory's ref) brings no generator, so the
  set must give that key: if it doesn't, the compiler reports an `error` at
  `particles.<set>.attributes.<key>` naming the plugin and the attribute, whether or not the
  registry knows it ([ADR-0038](../06-decisions/ADR-0038-sources-loaded-by-std.md)).

## Anatomy (Normative)

```ts
interface Definition<K extends Kind, P extends ParamSchema> {
  kind: K;
  name: string;               // globally unique, e.g. 'std/shell' or 'acme/spiral'
  params: P;                  // see params.md
  glsl?: string;              // chunk with placeholders
  requires?: HelperRef[];     // shared helpers (rotate, easing, noise, hash)
  hooks?: HooksFor<K, P>;
  children?: Record<string, { kind: Kind; many?: boolean; default?: Ref }>;
  outputs?: Record<string, 'float' | 'int'>;   // operators: values set by hooks.frame
  attributes?: Record<string, AttributeRef>;    // attributes the chunk reads
  version?: number;           // bump when param meaning changes (preset migration)
}

function defineShape<P extends ParamSchema>(def: Omit<Definition<'shape', P>, 'kind'>):
  (overrides?: Partial<ValuesOf<P>>) => ShapeRef<P>;
```

## Placeholders in GLSL
| Placeholder | Becomes |
|---|---|
| `$fn` | Unique function name for this instance (`shape_3_shell`) |
| `$p.name` | Field of this instance's uniform struct (`u_shape_3.name`) |
| `$a.name` | Attribute value (`a.uv`, `a.jitter`, `a.index`); operators only |
| `$c.name(...)` | Call a child plugin (see above) |
| `$o.name` | An output written by the operator's `frame` hook |
| `$helper(name)` | Linked helper function |
| `$time`, `$phase(name)`, `$view` | Clock and viewport uniforms |

The linker rejects chunks that declare their own `uniform`s or `attribute`s (FR-072).

## Example: a shape in one file (NFR-051)

```ts
import { defineShape, p } from '@flecker/core';

export const ring = defineShape({
  name: 'acme/ring',
  params: {
    tilt: p.angle(20),
    wobble: p.float(0.1, { min: 0, max: 1 }),
    speed: p.float(0.5, { unit: 'rad' }),
  },
  glsl: /* glsl */ `
    vec3 $fn(float r, float t, vec2 uv) {
      float rr = r * (1.0 + $p.wobble * sin(uv.y + t * $p.speed));
      return vec3(rr * cos(uv.x), rr * sin(uv.x) * cos($p.tilt), rr * sin(uv.x) * sin($p.tilt));
    }`,
});
```
Every number that shapes the result is a param (FR-060); the linker's literal lint allows
only `0`, `1`, `2` and `0.5` in plugin GLSL ([glsl-linker](glsl-linker.md)).

## Staged availability
M1 shipped `definePass` for `raw` passes. M2 adds params, the registry, `defineShape`, `defineOperator`, `defineHelper` and `defineLayer`, and moves raw-pass functions under `hooks` (FR-070). M3 adds `defineAttribute`, `defineMorph`, `defineLook`, children, outputs and operator hooks. M4 adds `defineSimulation`, `defineSignal`, and children of kind `state` (`$st.<child>`, a `vec4`) and `signal` (`$s.<child>.<field>`) ([ADR-0024](../06-decisions/ADR-0024-state-buffers-signals-density.md)).

## Registry
```ts
registry.register(shell);                 // global
defineScene({ plugins: [myShape], ... }); // per-scene
```
- Names are namespaced `scope/name`. `std/*` is reserved for definitions from `@flecker/core` and `@flecker/std`, which mark them as standard; the check prevents accidents, not misuse ([ADR-0022](../06-decisions/ADR-0022-std-package-and-position-capture.md)).
- Registering the same name twice with a different definition is an error unless `override: true`.
- JSON scenes reference plugins by `name`; missing plugins produce a clear error with the scene path (FR-071). `registerStd(registry)` (`@flecker/std/register`) registers every `std/*` plugin for JSON scenes; code-built scenes don't need it ([scene-api](scene-api.md#json-form-fr-063)).

## Built-in catalogue (v1)
Core (`@flecker/core`) owns what the compiler needs; everything else is `@flecker/std`, one entry per
plugin ([ADR-0022](../06-decisions/ADR-0022-std-package-and-position-capture.md)).
- **Attributes (core):** `halton`, `random`, `random2`, `unitVector`; `index` is built into `Attribs`. `gridUV` later.
- **Passes (core):** `draw` (M3), `density`, `simulate` (implicit from `state`) (M4), `raw`, `screen`.
- **Shapes (`@flecker/std`):** `shell`, `braid` (torus knot), `saddle` (ref. "Reissner"), `lemniscate`, `sphere` (M3); `torus`, `disc` later. Each divides by an analytic upper bound of its extent, so no point passes `r` and the furthest reaches 0.86–1.0 `r` (parity 1).
- **Morphs:** `polarLerp` (default), `linear` (M3); `scatterThrough` later.
- **Operators:** see [scene-api](scene-api.md#built-in-operators-in-fleckerstd).
- **Simulations:** `scatter` (M4); `spring` (M11: offset and velocity, pulled home by an exact damped spring, pushed along the pointer's path; [ADR-0041](../06-decisions/ADR-0041-spring-simulation.md)).
- **Signals:** `pointer`, `pointerTrail`, `scroll`, `viewport` (M4).
- **Looks:** `flatPoint`, `depthPoint` (M3; density boost and touch tint act from M4), `glowPoint` (M5), `ramp` (M7, FR-102).
- **Showcase (M7):** the shape `galaxy`; the layer `backdrop`; the helpers `hash`, `noise`, `curl`; the attributes `streams`, `lorenzOrbit`, `aizawaOrbit`, `thomasOrbit`, `textPoints`; the signal `drops`; operators in [scene-api](scene-api.md#built-in-operators-in-fleckerstd).
- **Sources (M10, [ADR-0038](../06-decisions/ADR-0038-sources-loaded-by-std.md)):** the attributes `imagePoints` and `pathPoints`; the operators `image` and `path`; `loadSources` from the `@flecker/std/sources` entry point.
- **Mesh sources (M13, [ADR-0043](../06-decisions/ADR-0043-mesh-sources.md)):** the attribute `meshPoints` and the operator `mesh`; `loadMesh` from the `@flecker/std/sources/mesh` entry point, which `loadSources` imports when a scene names a mesh.
- **Mesh shading (M14, [ADR-0044](../06-decisions/ADR-0044-normals-in-extra.md)):** the attribute `meshNormals` and the operator `light`; `mesh` and `rotate` carry and turn `x.normal`.

## Implementation
- **Built (M1):** `definePass` for raw passes.
- **Docs (M9):** every param of a `std/*` plugin has a `/** */` comment directly above its key in the source (in place, or in the shared object or function its `params:` names). The docs site shows it in the plugin's params table, and `pnpm site` fails for a param without one ([docs-site plan](../04-plans/docs-site-plan.md)). Plugins outside `std` may give a schema `description` instead, which ships in their bundle.
- **Built (M2):** `defineShape`, `defineOperator`, `defineHelper`, `defineLayer`, `definePass` with `hooks`, `screen()`, the `Registry` and ref resolution — `packages/core/src/define/`; tested in `packages/core/test/define.test.ts` and `e2e/m2.spec.ts` (a JSON scene loads a registered layer). Define functions never throw: bad names and kinds surface at compile as errors with paths.
- **Built (M3):** `defineAttribute`, `defineMorph`, `defineLook`, operator `children`, `outputs`, `attributes` and `hooks.frame`/`hooks.phases` ([ADR-0021](../06-decisions/ADR-0021-child-plugins-extra-channel-frame-hooks.md)); attribute generators in `packages/core/src/attributes/`. `@flecker/std` ships the M3 catalogue above in `packages/std/src/`: definitions go through wrapped `defineStd*` factories (`std.ts`) with `@__PURE__` annotations so each plugin tree-shakes to 0.2–0.8 KB (NFR-011, a size-limit entry per plugin); an inline `[STD]: true` key would count as a side effect and keep every plugin in every bundle. `packages/std/test/scene.test.ts` compiles every plugin in a scene, checks `sequence` timing and lints GLSL literals (FR-060).
- **Built (M5):** `Extra.life` (ADR-0026) in every particle program; `@flecker/std` adds `drift` and the `glowPoint` look (a solid core and soft halo, fades by `x.life`, gated by `x.intro`, `additive` light through premultiplied alpha 0). Tested in `e2e/m5.spec.ts`.
- **Built (M4):** `defineSimulation` (with `children`, `attributes` and `hooks.sleepWhen`) and `defineSignal` (`uniforms`, `cpu`, `hooks`), child specs of kind `state` and `signal` (with an optional expected `type`). `@flecker/std` adds `scatter`, `displace`, `repel`, `viewport`, `pointer`, `pointerTrail` and `scroll`, each 0.3–1.1 KB, and `depthPoint` gains `densityBoost`, `densityScale`, `introDensityBoost`, `touchAccent`, `touchTint` and `touchBrightness`. A pure definition must not read globals in its arguments (`Number.POSITIVE_INFINITY` kept every signal in every bundle), nor divide in them (`1 / 120` kept `spring` in every bundle that imported `displace`; M11).
- **Built (M7):** `std/galaxy` (a spiral disc with a core ellipsoid, field stars and differential core spin), `std/ramp` (a look colouring from three stops over radius, depth or `x.life`; it carries the ramp position in its own `depth` varying, FR-102), `std/backdrop` (an opaque radial-gradient layer) and `std/hash` (lowbias32, the one helper exempt from the literal lint, [ADR-0031](../06-decisions/ADR-0031-hash-helper-literal-exemption.md)). Shapes that need more than two random values per particle salt `std/hash` with `uv`. The default `uv` covers 2π on both axes. Tested in `packages/std/test/scene.test.ts` and `e2e/m7.spec.ts`. For Currents: `std/flow` (FR-103: a function of scene time, with `steps` midpoint steps of the field over each particle's age; a lifetime's spawn point and the field's time come from its cycle, so the path is the same for every particle of a run), `std/vortex`, the `std/streams` attribute (runs of `group` particles sharing a seeded spawn and phase; `w` places each in its run), and the helpers `std/noise` (2D value noise with its gradient) and `std/curl` (two octaves of it, curled). A set can name its own `flowStream` in place of the declared one. Tested in `packages/std/test/scene.test.ts` and `e2e/m7-flow.spec.ts`, which matches GPU positions to a CPU port at fixed times. For Tide: `std/grid` (an operator, because shapes see `uv` but not the index), `std/waves`, `std/ripple`, the `std/drops` signal ([ADR-0032](../06-decisions/ADR-0032-drops-signal-on-touch.md)), and `glint` on `std/ramp` (brightens by `x.highlight`). Tested in `e2e/m7-tide.spec.ts`. The size guard on `@flecker/std/register`, which bundles every std plugin for JSON scenes, rose from 8 to 12 KB with Tide (8.5 KB then): the catalogue grows on purpose in M7, and NFR-011 still holds each plugin to 2 KB. For Attractor: the operators `std/lorenz`, `std/aizawa` and `std/thomas`, with the system's coefficients as params, and their orbit attributes (`std/lorenzOrbit` …), which integrate seeded chains with RK4 at prepare time and sample them at random strides, so the cloud's density follows the attractor. Each attribute takes the same coefficients as its operator; if they differ, the slide pulls the samples onto the operator's attractor within a lifetime. `std/ramp` gains `fade` (in and out over `x.life`). Tested in `e2e/m7-attractor.spec.ts` (GPU against a CPU port at fixed times; default orbits stay bounded over a lifetime). An object spread in a pure definition's arguments (`params: { ...a, ...b }`) kept the whole module in every other plugin's bundle (+1 KB each); merge in a plain function call marked `@__PURE__` instead. For Wordmark: the `std/textPoints` attribute (renders two words of a list with a CSS font on an `OffscreenCanvas` or canvas, then gives each particle a seeded random ink pixel plus jitter; zeros without a canvas) and the `std/text` operator, which cycles four slots; text, not a shape, because each particle needs its own sample of each word ([ADR-0033](../06-decisions/ADR-0033-text-params-and-sampled-text.md)). Tested in `e2e/m7-text.spec.ts`: points land on the ink of the word rasterised independently in the loaded font (within a pixel; under half fit another font), and match across loads.
- **Built (M10):** particles from the author's own images and SVG drawings ([ADR-0038](../06-decisions/ADR-0038-sources-loaded-by-std.md), [sources plan](../04-plans/sources-plan.md)). `loadSources(scene)`, from its own entry point `@flecker/std/sources` (every export of `@flecker/std`'s index is a plugin), walks a scene or JSON scene for sources, fetches and decodes each URL once through `<img>` with `crossOrigin` (an SVG with only a `viewBox` is given its size first), and caches it on `globalThis` by URL; it never rejects, resolves to the sources that failed and does nothing in Node. `std/imagePoints` rasterises a cached image at `size` px on its long side and picks pixels in proportion to luma, darkness or alpha (`samplePixels`); `std/pathPoints` lays points evenly by length along inline `d` or the shapes of an `.svg` file (`parsePath`, `samplePath`; an element under a `transform` is an error). A source missing from the cache in a browser throws in `generate()`, so the player emits an `error` with the attribute's path. The samplers are internal (`packages/std/src/sources/`). `std/image` and `std/path` declare their attribute by name only, under the keys `pixels` and `line`, so neither bundles a sampler (0.86 and 0.85 KB; `pathPoints` is 1.98 KB of NFR-011's 2). A set that gives the attribute under another key (`shade` for `pixels`) gets an `error` at `particles.<set>.attributes.pixels` naming the operator and the attribute, registered or not; a name-only declaration has no default to fall back on (tested in `packages/core/test/particles.test.ts` and `scene.test.ts`). A long text param must set `maxLength` (the default cuts at 64 characters), and as a plain literal: `1 << 24` kept the plugin in every other plugin's bundle. Tested in `packages/std/test/sources.test.ts`, `load-sources.test.ts`, `scene.test.ts`, `json.test.ts` and `e2e/m10-sources.spec.ts` (GPU positions match the attribute's points at fixed times; a missing file and a transformed element each give one `error`, `ready` fires once). The register guard is 16 KB (13.2 KB). The gallery scene Dandelion uses both.
- **Built (M13):** particles from the surface of a glTF model ([ADR-0043](../06-decisions/ADR-0043-mesh-sources.md), [mesh sources plan](../04-plans/mesh-sources-plan.md)). `std/meshPoints` gives each particle a seeded triangle in proportion to its area and a seeded point in it: `xyz` in mesh heights from the centre of the bounds, `w` the packed normal. `std/mesh` declares it by name only, under the key `surface`, and moves each particle from its incoming position onto it over `arrive` s along its `morph` child (`polarLerp` by default), writing the model's depth to `x.life`. Tested in `packages/std/test/mesh.test.ts`, `scene.test.ts`, `json.test.ts` and `e2e/m13-mesh.spec.ts`.
- **Built (M14):** a fixed light on a turning model ([ADR-0044](../06-decisions/ADR-0044-normals-in-extra.md), [mesh shading plan](../04-plans/mesh-shading-plan.md)). `Extra` carries `vec3 normal`, zero until written, in the vertex stage only. `std/meshNormals` gives each `meshPoints` point's unit normal; both sample from `meshStream(src, seed)`, so the same `src` and `seed` line them up (the scene seed no longer moves a mesh's points). `std/mesh` declares `normals` with a default (zeros), and blends `x.normal` towards it as each particle lands; `std/rotate` turns `x.normal` with the position; `std/light` (`direction`, `ambient`, `wrap`), placed after the turning, writes `ambient + (1 − ambient) · clamp((n·d + wrap·|n|) / (1 + wrap))` to `x.life`. Operators that bend a surface leave the normal as it was. Tested in `packages/std/test/mesh.test.ts`, `scene.test.ts`, `json.test.ts` and `e2e/m14-light.spec.ts`.
- **Not yet:** the `@flecker/core/define` entry point (everything is exported from `@flecker/core` for now) and the catalogue entries marked *later* above (`gridUV`, `torus`, `disc`, `scatterThrough`).
