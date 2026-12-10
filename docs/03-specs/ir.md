---
title: Intermediate representation (IR)
status: draft
updated: 2026-12-08
related: [ADR-0003, specs/pass-graph, 05-drafts/webgpu-backend]
---

# Intermediate representation

## Summary
The IR is the contract between the compiler and a backend. It is backend-agnostic data:
programs (with source per shading language), resources, passes and bindings. WebGL2 is the
only v1 backend, but nothing in the IR names a GL enum ([ADR-0003](../06-decisions/ADR-0003-webgl2-first.md)).

## Types (Normative)

```ts
interface IR {
  hash: string;
  programs: ProgramIR[];
  buffers: BufferIR[];          // vertex attributes
  textures: TextureIR[];        // attribute textures, sim state, density, etc.
  targets: TargetIR[];          // render targets (texture + framebuffer)
  passes: PassIR[];             // topologically sorted
  uniforms: UniformTableIR;     // name → { program ids, type, source: param|clock|signal|view }
}

interface ProgramIR { id: string; lang: 'glsl300es'; vertex: string; fragment: string; sourceMap: SourceMap; }

interface TextureIR {
  id: string;
  size: { w: number | ViewExpr; h: number | ViewExpr } | { square: number };
  format: 'rgba32f' | 'rgba16f' | 'rg16f' | 'r16f' | 'rgba8';
  filter: 'nearest' | 'linear';
  pingPong?: boolean;
  init?: 'zero' | { fromAttributes: string[] };
}

interface BufferIR {
  id: string;                    // `<set>.<attribute>`
  key: string;                   // hash of generator + params + count + seed: equal keys reuse data
  size: 1 | 2 | 3 | 4;
  count: number;
}                                // data comes from PrepareOptions.buffer(id), so plugin code never runs in the backend

interface PassIR {
  id: string;
  kind: 'simulate' | 'density' | 'draw' | 'capture' | 'raw' | 'screen' | 'present';
  program?: string;
  primitive: 'points' | 'fullscreen';
  set?: string;                  // particle set: count and attribute buffers (draw, density)
  reads: string[];               // resource ids: `state:<name>`, `density:<set>`
  writes: string | 'screen';     // a resource id, or the screen
  blend: BlendIR;                // 'none' | 'additive' | 'premultiplied' | custom
  clear?: [number, number, number, number];
  viewport: 'target' | 'screen';
  activeWhen?: PredicateRef;     // sleep/skip
}
```

## Backend interface
```ts
interface Backend {
  init(canvas: HTMLCanvasElement, opts): Capabilities | null;
  // Staged; yields between steps ('wait' while the GPU compiles). Raw passes travel beside
  // the IR because their hooks are functions. Returns once the new passes have swapped in.
  prepare(ir: IR, raw: Map<string, RawPass>, opts: PrepareOptions): Generator<'wait' | undefined, Prepared>;
  setUniform(pass: string, name: string, data: ArrayLike<number>): void;  // per pass, FR-061
  execute(frame: FrameValues): void;
  capture?(set: string): Float32Array | null;        // positions via transform feedback (ADR-0022)
  poster?(frame: FrameValues): Uint8Array | null;   // posters (FR-093): premultiplied RGBA, bottom row first; snapshots copy synchronously instead (ADR-0014)
  dispose(): void;
  onContextLost(cb): void; onContextRestored(cb): void;
}
```

## Diffing
`diff(oldIR, newIR)` returns reusable programs (by hash), buffers (same generator + count +
seed), and textures (same size/format) so `setScene` and structural edits reuse work (FR-005, FR-062).

## Implementation
- **Built (M1):** the `Backend` interface subset in `packages/core/src/backend/types.ts` (`init`, staged `prepare`, `releasePasses`, `resize`, `execute`, `clear`, `dispose`, context callbacks) and `WebGL2Backend`. M1 hands raw pass definitions to `prepare` directly.
- **Built (M2):** the IR subset for `screen` and `raw` passes in `packages/core/src/compile/ir.ts` (`IR`, `ProgramIR` with a source map, `PassIR` with its param uniforms and built-ins, an FNV-1a `hash`); `compile(scene, registry, values)` in `compile/compile.ts`; `WebGL2Backend` on the interface above, with a program cache by hash and uniform values kept per pass, uploaded in full when another pass used the shared program last.
- **Differs from the types above (M2):** uniforms are listed per pass rather than in a global table ([ADR-0020](../06-decisions/ADR-0020-scheduler-tasks-warm-draws-per-pass-uniforms.md)), since identical passes share a program but not values; `buffers`, `textures` and `targets` arrive with the passes that need them (M3–M4).
- **Built (M3):** `BufferIR` (data generated on demand from the scene seed, ADR-0008), `AttributeIR`, `PhaseIR`, `draw` and `capture` passes; `Backend.capture(set, frame)` reads positions back by transform feedback when the player is created with `{ capture: true }` ([ADR-0022](../06-decisions/ADR-0022-std-package-and-position-capture.md)).
- **Built (M4, [ADR-0024](../06-decisions/ADR-0024-state-buffers-signals-density.md)):** `IR.states` (`StateIR { id: 'state:<name>', name, set, count }`, a `vec4` per particle, ping-pong) and `IR.targets` (`TargetIR { id: 'density:<set>', size, format: 'density' }`; the backend picks RG16F or RGBA8). Every `PassIR` carries `reads`/`writes`; `simulate` passes name the `state` they write, `density` passes their `target`; draws list `textures` and every particle pass its `signals` (`SignalUniformIR`). A state attribute is an `AttributeIR` with `state` set. `sleepWhen` stays on the CPU side (`CompileResult.sims`), not in the IR. `Backend.capture` now takes a capture pass id (`capture.<set>` or `capture.<set>.screen`); `setActive`, `clearStates` and `readState` are optional backend capabilities.
- **Built (M5, [ADR-0007](../06-decisions/ADR-0007-color-pipeline.md)):** `compile(…, { linear: true })` makes screen and draw programs write linear premultiplied colour and appends one `present` pass (id `present`, reads `screen`, fullscreen, no blend) whose program samples `uScene`. The backend keeps an RGBA16F scene target the size of the drawing buffer (reallocated only on resize), clears it each frame, binds it for every pass that writes the screen (raw passes included), then runs `present` onto the canvas. `Capabilities.linearTargets` says whether RGBA16F renders; programs that write the scene are warmed in a 1×1 RGBA16F target, since drivers specialise per format (NFR-004).
- **Built (M8):** `Backend.poster(frame)` runs every active pass except simulations into an RGBA8 renderbuffer of the frame's buffer size and reads it back synchronously. The canvas stays where it was: the backend's screen framebuffer is the poster target for that one call, so the present pass (ADR-0007) encodes into it as it would into the canvas.
- **Not yet:** `diff` and resource reuse beyond programs and buffers (M6).
