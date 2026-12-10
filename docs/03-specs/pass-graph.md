---
title: Pass graph
status: draft
updated: 2026-12-10
related: [FR-030, FR-031, FR-040, FR-041, FR-044, specs/ir]
---

# Pass graph

## Summary
Scenes declare passes; the graph orders them by data dependency, allocates render
targets, manages ping-pong swaps and skips passes whose `activeWhen` is false. The
reference frame is: `simulate(scatter)? → density(main) → draw(sparks) → draw(main)`.

## Requirements covered
FR-030, FR-031, FR-040, FR-041, FR-044, NFR-005.

## Pass kinds
| Kind | Primitive | Reads | Writes | Default blend |
|---|---|---|---|---|
| `simulate` | the set's particles as points, rasterisation off ([ADR-0024](../06-decisions/ADR-0024-state-buffers-signals-density.md)) | prev state, attributes, signals | next state (ping-pong buffers) | none |
| `density` | points, size 1 | the set's state (for displaced positions) | small RG16F target (default 128²; RGBA8 fallback) | additive `ONE, ONE` |
| `draw` | points | sim state, density, look inputs | screen or named target | premultiplied `ONE, ONE_MINUS_SRC_ALPHA` |
| `raw` | anything | declared | declared | declared |
| `screen` | full-screen triangle | — | screen | premultiplied |

`simulate` passes are created implicitly from `scene.state` (`simulate(set, sim)`); others are listed in `scene.passes`.

## Ordering
Passes name the resources they read and write: `state:<name>` and `density:<set>`.
1. Build edges from `writes → reads`.
2. Stable topological sort (declaration order breaks ties).
3. Screen-writing `draw` passes run in declaration order (painter's order) after all offscreen passes.
4. Cycles are an error, except a sim reading its own previous state (handled by ping-pong).

## Render targets
- Sizes may be fixed (`128`) or view-relative (`view.w / 4`); view-relative targets reallocate on resize.
- Format fallback: requested `rgba32f`/`rgba16f` → best renderable format the context supports (NFR-021).
- Sim state initialises to zero or from attributes.

## Sleep and skip (FR-031)
```ts
defineSimulation({
  name: 'std/scatter',
  params: { sleepAfter: p.float(3, { unit: 's' }) },
  children: { trail: { kind: 'signal' } },
  hooks: { sleepWhen: ({ values, signals }) => signals.trail.idleFor > values.sleepAfter },
  glsl: '…',
});
```
- `sleepWhen` is a hook on the definition (scenes stay JSON). It runs on the CPU each frame with the simulation's param values, its signal children's `cpu` values and the elapsed time.
- When a sim sleeps, readers keep sampling the last state texture.
- Authors must ensure the state is visually at rest before sleeping; `scatter` defaults to `idleFor > 3 s` because `0.96^180 ≈ 0`. `spring` sleeps once `idleFor` passes the trail's `lifetime` plus a settle time computed from its params: the trail keeps pushing for its life after the pointer stops (ADR-0041).
- Simulations run on elapsed time: `dt` ignores `timeScale`. Pausing freezes state; `seek`, a scene swap and entering or leaving reduced motion clear it to zero.
- A sleeping sim wakes on the next frame its predicate turns false.

## Raw passes (FR-044)
```ts
definePass({
  name: 'acme/vignette',
  params: { strength: p.float(0.4) },
  hooks: {
    setup: ({ gl }) => ({ program: makeProgram(gl) }),   // GL resources; re-run after a context restore
    execute: ({ gl, frame, state, params }) => { /* direct GL */ },
    dispose: ({ gl, state }) => gl.deleteProgram(state.program),
  },
});
```
`setup` creates the pass's GL resources and returns its state; it runs at start-up and again
after a context restore. `dispose` releases them. Before and after each raw pass the runtime
resets the GL state it relies on: default framebuffer, full viewport, no program or VAO
bound, blend and scissor off. Declared reads and writes (`plan`) arrive with render targets
in M3–M4.

## Screen passes
```ts
screen(disc({ radius: 80 }), disc({ x: 120, color: '#8A6E9E' }))
```
A `screen` pass draws one full-screen triangle. The linker builds its fragment program from
`layer` plugins ([plugin-api](plugin-api.md)), composited in order with premultiplied
"over" (later layers on top). Layer params live at `passes.<i>.layers.<j>.<name>`. Added in
M2 for backgrounds and for testing the linker before particles exist.

## Draw passes
```ts
draw('main', depthPoint({ color: '#5E8484' }))
```
A `draw` pass draws every particle of a set as one point (`gl.POINTS`, `count` vertices)
with the linked `position_<set>()` and the look's size and colour chunks
([glsl-linker](glsl-linker.md#pass-main-templates)). Look params live at
`passes.<i>.look.<name>`. Blend is premultiplied unless the look declares another. Each
set's attribute buffers are shared by every pass that draws it. When the scene has a
`density` pass for the set, the draw template reads it at each particle's screen position into
`Extra.density`.

## Density passes
```ts
density('main', { size: 128, contribution: 0.07 })
```
Draws every particle of the set (after clip-stage operators) as a 1 px point into a `size²`
target with additive blending, each adding `contribution`. The target is RG16F when float
rendering is available; otherwise RGBA8, which stores `contribution / 4` per point and is
decoded × 4, so it saturates at 4. One density pass per set.

## Per-frame execution
For each active pass: bind target & viewport → set blend → bind program & VAO → bind textures → upload dirty uniforms → draw → swap ping-pong if needed. Use `invalidateFramebuffer` before overwriting a sim target.

## Implementation
- **Built (M1):** `raw` passes with GL state reset around each pass and per-pass error isolation ([ADR-0018](../06-decisions/ADR-0018-skip-failing-pass.md)) — `packages/core/src/backend/webgl2.ts`. Raw passes declare `setup`, `execute` and `dispose`; `setup` runs again after a context restore.
- **Built (M2):** `screen` passes (`screen(...layers)`), linked by the compiler and drawn as one full-screen triangle with premultiplied blending; raw passes now take `definePass({ name, params, hooks })` and receive `params` in `setup` and `execute`.
- **Built (M3):** `draw(set, look)` passes: one point draw per pass from the set's vertex array (`drawArrays(POINTS)`), attribute buffers shared by data key and ref-counted, rebuilt after a context restore and released on swap and destroy; per-frame operator outputs uploaded before drawing. `e2e/m3-core.spec.ts` and `m3-std.spec.ts`.
- **Built (M4):** ordering in `packages/core/src/compile/graph.ts`: passes carry `reads`/`writes` (`state:<name>`, `density:<set>`, `screen`), run after every writer of what they read, screen writers keep declaration order, and passes caught in a cycle are reported with their paths and left out. `simulate` passes come from `scene.state` and step state by transform feedback (`WebGL2Backend.simulate`); the player evaluates `sleepWhen` each frame and skips the pass while it returns true or time isn't advancing, and `seek` and reduced-motion changes zero the state. `density` passes draw into an RG16F target when `EXT_color_buffer_float` is present, else RGBA8 storing a quarter; `new WebGL2Backend({ floatTargets: false })` forces the fallback for tests. In RGBA8 each addition rounds to 1/255 of a quarter, so contributions under about 0.008 vanish and 0.07 reads back as 0.063. Tested in `packages/core/test/m4.test.ts` (shuffled order, cycles), `e2e/m4-core.spec.ts` (state, sleep, clear, both density formats) and `e2e/m4-nfr.spec.ts` (an idle scene issues no simulate draw; no leaks across `setScene` and `destroy`).
- **Not yet:** view-relative target sizes (no target needs one yet); `invalidateFramebuffer` before overwriting a target.
