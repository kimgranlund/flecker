---
title: Scene API
status: implemented
updated: 2026-12-10
related: [ADR-0021, ADR-0022, FR-010, FR-011, FR-016, FR-018, FR-032, specs/plugin-api, specs/params]
---

# Scene API

## Summary
A Scene is a plain, serialisable object built with helper functions. It names particle
sets, their position pipes and looks; opt-in state (simulations); input signals; the
passes to run; and scene-level params and clock settings. Helpers only build data —
nothing touches the GPU until a Player compiles it.

## Requirements covered
FR-010, FR-011, FR-016, FR-018, FR-032, FR-045, FR-063.

## Staged availability
M1 supports a subset: `defineScene({ clock, passes })`, where `passes` holds only `raw` passes made with `definePass` ([plugin-api](plugin-api.md)). M2 adds `screen` passes and `plugins`. M3 adds `seed`, `particles`, `pipe` and `draw`, with a fixed `count` per set; tier tables (FR-013) arrive in M5. M4 adds `state` (`simulate`), `signals`, `density`, `state()` and `signal()`. Their params live at `state.<name>.<param>` and `signals.<name>.<param>`. Scene-level `params` and the perspective camera are not scheduled yet.

## Shape of a Scene (Normative)

```ts
interface Scene {
  version: 1;
  name?: string;                                  // `scope/name`; presets record it (FR-063)
  seed?: number;                                  // default 1 (ADR-0008)
  clock?: ClockOptions;                           // see clock-timeline
  camera?: { kind: 'ortho' } | { kind: 'perspective'; fov: number };  // default ortho, CSS px
  params?: ParamSchema;                           // scene-level params
  signals?: Record<string, SignalRef>;
  particles: Record<string, ParticleSet>;
  state?: Record<string, SimulateRef>;           // simulate(set, sim)
  passes: PassRef[];
}

interface ParticleSet {
  count: number | TierTable<number>;              // tier tables from M5 (FR-013)
  attributes?: Record<string, AttributeRef>;      // defaults: uv = halton × 2π, jitter = random
  position: Pipe;                                 // operators → one GLSL position_<set>()
}

type Pipe = OperatorRef[];
```

Every `*Ref` is `{ kind, name, params, children? }` produced by a plugin factory, so a
Scene is JSON ([params](params.md)). Children are nested refs (`sequence`'s shapes and
morph, `intro`'s field), see [plugin-api](plugin-api.md#child-plugins).

### JSON form (FR-063)
```ts
const json = sceneToJSON(scene);              // plain data: { kind: 'scene', version: 1, ... }
const r = loadScene(text, { registry });      // { ok: true, scene } | { ok: false, issues }
```
- `tier()` tables are written as `{ "$tier": { "low": …, "medium": …, "high": … } }`.
- Scene-local `plugins` are written as names; `loadScene` requires each to be registered
  and reports `plugins.<i>` otherwise. Every other ref resolves by name at compile, with
  the usual dot-path errors.
- `loadScene` never throws; it checks the envelope (`kind`, `version`, field types) and
  returns issues with dot paths. `registerStd(registry)` from `@flecker/std/register` registers
  the standard plugins for JSON scenes.

`index` is always available as `a.index`. A plugin that reads another attribute declares
it (`screenField` declares `home = random2()`), and the compiler adds it to every set
whose pipe uses that plugin. Attribute data is seeded from `hash(scene.seed, set,
attribute)` ([ADR-0008](../06-decisions/ADR-0008-seeded-determinism.md)), so changing one
set leaves the others' data unchanged.

## Helpers
| Helper | Produces | Notes |
|---|---|---|
| `defineScene(spec)` | `Scene` | Validates, fills defaults, freezes. |
| `particles({...})` | `ParticleSet` | |
| `pipe(...ops)` | `Pipe` | Order = application order. |
| `draw(set, look)` | pass ref | Draws a set as points with a look. Core owns its template ([ADR-0022](../06-decisions/ADR-0022-std-package-and-position-capture.md)). |
| `simulate(set, sim)` | state entry | Runs a simulation over a set's particles (`scene.state`, [ADR-0024](../06-decisions/ADR-0024-state-buffers-signals-density.md)). |
| `state(name)` | child ref (kind `state`) | Reads a simulation's state for the current particle (FR-032); only programs of the simulation's own set may read it. |
| `signal(name)` | child ref (kind `signal`) | Gives a plugin a scene signal's uniforms (`$s.<child>.<field>`). |
| `density(set, opts)` | pass ref | Splats a set into a small additive target that the set's draws read as `Extra.density`. |
| `tier({ low, medium, high })` | tier table | Serialisable alternative to a function. |

## Operator contract
Operators are applied in order to a `vec3 p` (world position, CSS px) with access to the
particle's attributes, the `Extra` values passed to the look, scene time, phases, their
own params, children and per-frame outputs ([plugin-api](plugin-api.md)):

```glsl
// generated per set
vec3 position_main(Attribs a, inout Extra x) {
  vec3 p = vec3(0.0);
  p = op_0_sequence(p, a, x);     // ignores incoming p
  p = op_1_scale(p, a, x);
  p = op_2_intro(p, a, x);        // writes x.intro
  return p;
}
```

Operators that need screen-space work (e.g. `displace` in px) declare `stage: 'clip'` and
run after projection, on the position in CSS px from the canvas centre (y up). Clip-stage
operators run after every world-stage operator, whatever their place in the pipe.

## Built-in operators (in `@flecker/std`)
| Operator | Stage | Purpose |
|---|---|---|
| `sequence(shapes, { hold, blend, ease, radius, morph })` | world | Cycle shapes (FR-015); timing on the CPU per [clock-timeline](clock-timeline.md#sequence-timing-fr-015) |
| `shape(s, { radius })` | world | Single static shape |
| `scale(n, { of })` | world | Uniform scale by `n`, or `n × view[of]` with `of: 'minSide' \| 'maxSide' \| 'width' \| 'height'` |
| `rotate({ x, y, z, spin })` | world | Radians about x, then y, then z; `spin` adds rad/s about y |
| `translate({ x, y, z })` | world | CSS px |
| `intro(field, { delay, duration, order, orderSpread })` | world | Mix from `field` to incoming p; writes `x.intro` (FR-016) |
| `emitFrom(setName)` | world | Run the source set's world-stage operators on this set's own attributes; first in the pipe; no screen-stage operators ([ADR-0026](../06-decisions/ADR-0026-extra-life-and-emit-from.md), FR-018) |
| `drift({ life, distance, dirJitter })` | world | Outward lifetime motion (sparks); writes `x.life` |
| `displace(state(name))` | clip | Add the state's `xy` as a CSS px offset; write `z` to `x.highlight` |
| `repel(signal('pointer'), { impulsePx, radius })` | clip | Stateless push away from trail points |
| `flow({ life, steps, speed, scale, evolve, detail, spread, trail })` | world | Streams through a curl-noise field: midpoint steps over each particle's age, no state (FR-103); reads `std/streams`, writes `x.life` |
| `vortex(signal('pointer'), { strength, radius })` | clip | Stateless swirl around trail points; raises `x.highlight` |
| `grid({ cols, rows, width, depth })` | world | A centred lattice by particle index (give the set `cols × rows`); ignores the incoming position |
| `waves({ count, amplitude, wavelength, falloff, speed, direction, spread, choppy })` | world | Gerstner swells lifting z; writes the crest height to `x.highlight` |
| `ripple(signal('drops'), { amplitude, wavelength, speed, rings, life, squash })` | clip | Rings spreading from each drop, squashed to lie on a tilted plane; raises `x.highlight` |
| `lorenz`, `aizawa`, `thomas` (`{ <coefficients>, life, speed, steps, center, size }`) | world | A strange attractor as a streaming cloud: each particle slides along the orbit from a CPU-made sample (`lorenzOrbit` …) in midpoint steps over its age (FR-103); writes `x.life`; ignores the incoming position |
| `image({ relief, scatter, assemble, stagger, breathe, breatheSpeed })` | world | A picture from `pixels` (`std/imagePoints`) that assembles out of a seeded cloud over `assemble` s, each particle up to `stagger` s late; lifts light pixels by `relief`; writes the tone to `x.life` and the flight to `x.highlight` (FR-104); output in image heights |
| `mesh({ arrive, stagger, depth, morph })` | world | A glTF model from `surface` (`std/meshPoints`, sampled by area): each particle moves from its incoming position onto its point over `arrive` s along `morph` (`polarLerp` by default), up to `stagger` s late; writes the model's own depth to `x.life`, the move to `x.highlight`, and its normal from `normals` (`std/meshNormals`, zeros if absent) to `x.normal` (FR-107, FR-109, FR-046, ADR-0043, ADR-0044); output in mesh heights |
| `light({ direction, ambient, wrap })` | world | Shades by `x.normal` against a fixed `direction` (x right, y up, z towards the viewer) and writes the shade, `ambient` to 1, to `x.life`; put it after `rotate`, which turns the normal; leaves the position (FR-047, ADR-0044) |
| `path({ draw, hold, release, loop, tip, drift })` | world | A drawing from `line` (`std/pathPoints`) drawn on by a pen over `draw` s (particles ahead of it hidden through `x.intro`), held, then drifting apart over `release`; writes the position along the drawing to `x.life` and the pen tip to `x.highlight` (FR-105); output in viewBox heights |
| `text({ hold, blend, scatter, swirl, breathe, breatheSpeed })` | world | Cycles four word slots from `textA`/`textB` (`std/textPoints`): holds a word, then scatters, swirls and gathers into the next (FR-101); output in em; writes the transition to `x.highlight` |

`intro` fields are operators that ignore `p` and return a start position in CSS px:
`screenField({ spread, tideAmp, tideWavelength, tideSpeed, tideHarmonics })`, `point({ x, y })`,
or any pipe operator such as `shape(braid())`. `order` is `center-out` (by distance of the
target from the centre), `random` (by the seeded `introOrder` attribute `intro` declares),
`linear` (by index), or `custom`: the set supplies its own `introOrder` (any 1-component
attribute in 0…1) under `attributes`. Params are flat scalars, so the tide is
`tideAmp`/`tideWavelength`/… rather than a nested object.

## Reference scene
See [reference-scene-plan](../04-plans/reference-scene-plan.md) for the full reference
rebuild. Abbreviated:

```ts
export default defineScene({
  clock: { timeScale: 0.34, startOffset: 4 },
  signals: { pointer: pointerTrail({ size: 24, life: 100 }) },
  particles: {
    main: particles({
      count: tier({ low: 25_000, medium: 45_000, high: 70_000 }),
      position: pipe(
        sequence([shell(), braid(), saddle(), lemniscate()], { hold: 6, blend: 0.5 }),
        scale(0.48, { of: 'minSide' }),
        intro(screenField({ tideAmp: 90, tideWavelength: 250 }), { delay: 3, duration: 0.75, order: 'center-out' }),
        displace(state('scatter')),
      ),
    }),
    sparks: particles({ count: 4000, position: pipe(emitFrom('main'), drift({ life: 5, distance: 1.4 }), repel(signal('pointer'))) }),
  },
  state: { scatter: simulate('main', scatter({ trail: signal('pointer'), impulsePx: 1.5, damping: 0.96, sleepAfter: 3 })) },
  passes: [density('main', { size: 128 }), draw('sparks', glowPoint({ color: '#E0E0E0', alpha: 0.45 })), draw('main', depthPoint({ color: '#FFFFFF', densityBoost: 1.4 }))],
});
```

## Validation
The compiler checks: every `draw` names a set that exists; every `state()`/`emitFrom()`/`signal()` reference
resolves; pass inputs exist; at most one clip-stage split per pipe; attribute sizes agree.
Errors carry the scene path (NFR-053), such as `particles.main.position.1` or
`passes.0.set`. `defineScene` itself never throws.

## Open questions
- None. v1 has only the `world` and `clip` stages ([Q-005](../06-decisions/open-questions.md#q-005)); adding one needs an ADR.

## Implementation
- **Built (M1):** `defineScene({ clock, passes })` — `packages/core/src/define/index.ts`.
- **Built (M3):** `particles({ count, attributes, position })`, `pipe(...)`, `draw(set, look)` and `seed` in `packages/core/src/define/`; typed `particles.<set>.*` and `passes.<i>.look.*` paths in `ParamMap`. The operators above that M3 stages (`shape`, `sequence`, `scale`, `rotate`, `translate`, `intro`, `screenField`, `point`) are in `packages/std/src/operators/`. The M3 stage of the reference scene is `scenes/reference-hero.ts`, shown by the demo page (now `examples/m7/`; earlier pages were retired). Tested in `packages/core/test/particles.test.ts`, `scene-model.test.ts`, `packages/std/test/scene.test.ts` and `e2e/m3-std.spec.ts`.
- **Built (M4):** `state` (`simulate(set, sim)`), `signals`, `density(set, opts)`, `state(name)` and `signal(name)` refs, typed `state.<name>.*`, `signals.<name>.*` and `passes.<i>.contribution` paths; screen-stage operators get CSS px after the world pipe. `@flecker/std` adds `displace`, `repel`, `scatter` and the signals. `player.capture(set, 'screen')` returns positions after screen-stage operators, `player.readState(name)` a simulation's state, and `player.awake` which simulations stepped last frame. The M4 stage of the reference scene became the M5 scene in `scenes/reference-hero.ts`, shown by `examples/m7/`.
- **Built (M5):** `tier({ low, medium, high })` for counts and param values ([quality-tiers](quality-tiers.md)).
- **Built (M5):** `emitFrom(set)` (`packages/core/src/define/define.ts`, expanded in `compile/particles.ts`: the source's world-stage operators at their own param paths, one shared values object per path, the source's attributes generated for the emitting set) and `drift` in `packages/std/src/operators/drift.ts`. Tested in `packages/core/test/emit-from.test.ts` and `e2e/m5.spec.ts`.
- **Built (M6):** `name`, `sceneToJSON` and `loadScene` in `packages/core/src/define/json.ts`; `tier()` tables serialise through a non-enumerable `toJSON`. `registerStd` is `packages/std/src/register.ts` (the `@flecker/std/register` entry, so the main entry stays one plugin per export). Tested in `packages/std/test/json.test.ts` (the reference scene round-trips to an identical IR on every tier; a custom plugin loads by name) and `e2e/m6.spec.ts`.
- **Built (M7):** the showcase operators in the table above, in `packages/std/src/operators/` (`flow.ts`, `tide.ts`, `attractors.ts`, `text.ts`); the five gallery scenes are `scenes/galaxy.ts`, `currents.ts`, `tide.ts`, `attractor.ts` and `wordmark.ts`, exported as JSON to `examples/m7/`.
- **Not yet:** perspective cameras (FR-045 MAY).
