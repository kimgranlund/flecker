---
title: Runtime lifecycle
status: draft
updated: 2026-12-07
related: [FR-001, FR-002, FR-003, FR-004, FR-022, FR-050, FR-051, FR-052, FR-053, FR-054, FR-055, ADR-0001, ADR-0013, ADR-0014, ADR-0018]
---

# Runtime lifecycle

## Summary
The Player owns everything about living on a real page: sizing, visibility, reduced
motion, the frame loop, context loss and restore, snapshots, and the reveal. Integrators
and adapters never write lifecycle code (I-23).

## Requirements covered
FR-001 – FR-004, FR-022, FR-050 – FR-055, NFR-030 – NFR-032, NFR-041.

## Public API (Normative)
```ts
function createPlayer(canvas: HTMLCanvasElement, scene: Scene, options?: PlayerOptions): Player;

interface PlayerOptions {
  dpr?: [min: number, max: number];          // default [1, 2]
  quality?: 'auto' | Tier;                   // default 'auto'
  reducedMotion?: 'respect' | 'ignore';      // default 'respect'
  reveal?: { duration: number; easing?: string } | false;  // default { duration: 2.1 }
  snapshotOnHide?: boolean;                  // default true
  poster?: string | (() => Promise<Blob>);   // fallback image
  maxDt?: number;                            // default 1/30
  autoplay?: boolean;                        // default true
  backend?: Backend;                         // default WebGL2Backend
}

interface Player {
  readonly state: 'idle' | 'preparing' | 'running' | 'paused' | 'lost' | 'fallback' | 'destroyed';
  readonly tier: Tier | 'none';
  readonly clock: Clock;
  readonly params: ParamStore;               // added in M2 (params spec)
  play(): void; pause(): void; seek(t: number): void;
  setScene(scene: Scene): Promise<void>;     // M1: full re-prepare; M6: background build + atomic swap (scheduler)
  poster(t?: number, size?: PosterSize): Promise<Blob | null>; // FR-093 (could); null + error when it can't
  readonly debug: PlayerDebug;                // M8: inspect(), timePasses(on), passTimes() (ADR-0034)
  on<E extends keyof PlayerEvents>(e: E, cb: PlayerEvents[E]): () => void;
  destroy(): void;
}

interface PlayerEvents {
  ready: (timelineTime: number) => void;      // exactly once
  frame: (info: FrameInfo) => void;
  tier: (tier: Tier | 'none') => void;
  error: (err: PlayerError) => void;          // never thrown into host code
  warn: (w: PlayerError) => void;             // recoverable: clamped values, unused params (ADR-0019)
  contextlost: () => void; contextrestored: () => void;
  scene: () => void;                          // M8: a compile became current (ADR-0034)
}
```

## State machine
```
idle ──create──► preparing ──ok──► running ⇄ paused
                    │                 │
                    │ fail            │ webglcontextlost
                    ▼                 ▼
                 fallback           lost ──restored──► preparing (scene time kept)
any ──destroy──► destroyed
```

## Start-up sequence
1. Set canvas `aria-hidden="true"`, `tabindex=-1`, opacity 0 (NFR-030).
2. Probe tier through `backend.init` ([quality-tiers](quality-tiers.md)); the runtime never calls `getContext` itself. If `none` → `fallback`: show poster if any, emit `tier('none')` and `ready(now)`.
3. Compile scene → IR; hand to the scheduler ([scheduler](scheduler.md)) for staged `backend.prepare`.
4. No synchronous warm frame: `prepare` already warmed each program with its own pass state ([ADR-0020](../06-decisions/ADR-0020-scheduler-tasks-warm-draws-per-pass-uniforms.md)), and a full frame here was one long task with large particle sets (M3, NFR-004). The first frame draws on the next animation frame.
5. Start the reveal (WAAPI on canvas opacity, `startTime = document.timeline.currentTime`), emit `ready(thatTime)` (FR-050, FR-055).
6. Enter `running`.

If any step throws: emit `error` with scene path, go to `fallback`, still emit `ready` once.
`destroy()` during `preparing` cancels the remaining steps; nothing is emitted afterwards.

### Errors (Normative)
- `createPlayer` and every public method MUST NOT throw. Failures become `error` events.
- An exception in an event listener is caught and reported as one `error` event; an exception in an `error` listener is swallowed (no recursion).
- A pass that throws during a frame is skipped for the rest of the session ([ADR-0018](../06-decisions/ADR-0018-skip-failing-pass.md)).

## Frame loop
One predicate decides whether a frame should be pending:
```
wantsFrame = visible and !document.hidden and (
               (state == 'running' and !reducedMotion)            (FR-051, FR-052)
               or (state in {'running', 'paused'} and dirty))     (seek, resize, live changes)

requestFrame():                                               (ADR-0013)
  if rafId or !wantsFrame: return
  rafId = rAF(tick)
tick(now):
  rafId = null
  if !wantsFrame: resumed = true; return
  if resumed: last = now; resumed = false                     (no time jump)
  advancing = state == 'running' and !reducedMotion
  dt = advancing ? min((now - last)/1000, maxDt) : 0; last = now   (FR-022)
  signals.update(dt); clock.tick(dt)
  binder.flush(); graph.execute(frameValues)
  dirty = false; emit('frame')
  requestFrame()
```
`lost`, `fallback`, `preparing` and `destroyed` never want a frame. The `frame` event
reuses one preallocated `FrameInfo` object, and `tick` is bound once (rule: the frame loop
allocates nothing).
- Visibility: IntersectionObserver on the canvas's container (threshold 0) + `visibilitychange`.
- When not visible the loop is cancelled (`cancelAnimationFrame`). Every resume path (visibility, IntersectionObserver, context restore, reduced-motion change, `markDirty`) calls `requestFrame()`, so at most one rAF is ever pending ([ADR-0013](../06-decisions/ADR-0013-cancel-loop-when-hidden.md)).

## Sizing (FR-003)
ResizeObserver on the container → CSS size → `dpr = clamp(devicePixelRatio, min, max)` →
buffer size `round(css × dpr)` → update view uniforms and projection (ortho, 1 unit = 1 CSS px,
[ADR-0005](../06-decisions/ADR-0005-css-pixel-units.md)) → reallocate view-relative targets → mark dirty.
Also listen for DPR changes (`matchMedia('(resolution: …dppx)')`).

## Reduced motion (FR-052)
- On start with `reduce`: jump the clock to the end of the last declared phase (scene time 0 if there are none), `dt = 0`, draw once. The reveal fade still runs: an opacity fade is not motion.
- Live changes: entering `reduce` finishes the reveal animation, clears sim state and signals, marks dirty; leaving resumes from current scene time.

## Snapshot on hide (FR-053)
The context uses `preserveDrawingBuffer: false`. On `pagehide`/hidden, render one more frame
and copy it with a synchronous `drawImage` onto a 2D-canvas overlay positioned over the
WebGL canvas, all in the same task, so the overlay holds pixels before the handler returns.
Remove the overlay on `pageshow`/visible ([ADR-0014](../06-decisions/ADR-0014-snapshot-copy-on-hide.md)).
`Backend.readPixels` is asynchronous and is not used for snapshots.

## Context loss and restore (FR-054)
- `webglcontextlost`: `preventDefault()`, state → `lost`, stop loop, emit event.
- `webglcontextrestored`: backend re-inits on the same canvas, recompiles from cached IR, restores param values and **scene time**; intro does not replay. No remount. `ready` is not emitted again and the reveal does not replay.

## Destroy (NFR-041)
Cancel rAF, disconnect observers, remove listeners, cancel animations, `backend.dispose()`
(every program, buffer, texture, framebuffer, VAO), remove the snapshot overlay, state → `destroyed`.
`destroy` does not force context loss: the browser returns the same context for the same
canvas, so a remount on that canvas (StrictMode, hot reload) reuses it. The leak test covers
100 remounts on one canvas and repeated mounts on fresh canvases.

## Implementation
Status stays `draft` until the spec is reviewed; M1 built most of it.
- **Built (M1):** `packages/core/src/runtime/player.ts` (state machine, start-up, sizing, visibility, reduced motion, snapshot, context loss, destroy), `runtime/loop.ts` (frame loop), `runtime/emitter.ts` (events and error rules), `errors.ts`.
- **Tests:** `packages/core/test/{emitter,loop}.test.ts`; `e2e/player.spec.ts`.
- **Built (M2):** start-up compiles the scene and prepares it in budgeted steps before the warm frame; `warn` events; `player.params`; error paths are dot paths ([ADR-0019](../06-decisions/ADR-0019-dot-paths-and-compile-failures.md)); a pass that fails to compile is skipped, and the player falls back only when no pass can render. A context lost during start-up still ends in `ready`; the restore re-prepares the scene with current param values.
- **Tests (M2):** `e2e/m2.spec.ts`, `e2e/demo.spec.ts` (M2 demo).
- **Built (M5):** tier probe, per-tier DPR caps and adaptive downgrade ([quality-tiers](quality-tiers.md)). The frame loop allocates no objects: `setUniform` no longer builds a closure per call, and `e2e/m5-perf.spec.ts` holds core and std to a 1 KB/frame number-boxing budget with no heap growth ([ADR-0027](../06-decisions/ADR-0027-frame-loop-allocation-budget.md)). The same spec times each frame's JS (median ≤ 1 ms, NFR-003) and GPU work (timer queries in the `chromium-gpu` project; headless Chromium otherwise renders with SwiftShader), checks that a param set uploads one uniform once, and that a 70k + 4k start-up has no task over 50 ms.
- **Built (M6):** `setScene` prepares in the background and swaps when ready ([scheduler](scheduler.md#atomic-swap)); its promise settles at the swap.
- **Built (M8):** `player.debug` (`inspect`, `timePasses`, `passTimes`) and the `scene` event ([ADR-0034](../06-decisions/ADR-0034-devtools-inspection-hooks.md)): `runtime/player.ts`, with the timer in `backend/timer.ts` (a ring of 64 reused `TIME_ELAPSED` queries, read at the start of the next frames; disjoint results are dropped). Tested in `e2e/m8-hooks.spec.ts`, which the `chromium-gpu` project also runs so the real queries are exercised; headless browsers have no timer extension.
- **Built (M8):** `poster(t, { width, height, dpr })` ([clock-timeline](clock-timeline.md#posters-fr-093-could)) in `runtime/player.ts`.
