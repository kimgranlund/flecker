---
title: Scheduler
status: implemented
updated: 2026-12-07
related: [FR-005, FR-062, NFR-004, NFR-022]
---

# Scheduler

## Summary
All expensive setup work (compile, link, buffer upload, texture allocation) runs as
**resumable tasks within a per-frame time budget**, so no main-thread task exceeds 50 ms
(NFR-004). Structural edits and scene swaps build the new IR's resources in the background
and swap atomically when ready (I-08).

## Requirements covered
FR-005, FR-062, NFR-004, NFR-022.

## Model
```ts
type Task = Generator<void, void, void>;   // yields between units of work

interface Scheduler {
  run(task: Task, opts?: { priority: 'startup' | 'background'; budgetMs?: number }): Promise<void>;
  cancel(task: Task): void;
}
```
- Driven by macrotasks (a `MessageChannel`), not rAF ([ADR-0020](../06-decisions/ADR-0020-scheduler-tasks-warm-draws-per-pass-uniforms.md)), so a player mounted in a hidden tab
  still reaches `ready`. While the page is hidden, steps don't wait on parallel compile.
- Default budget: 8 ms per task at `startup` priority, 4 ms at `background`.
- A task step should do one bounded unit: compile one shader, upload one buffer, link one program.

## Shader compile with `KHR_parallel_shader_compile`
1. `compileShader` + `linkProgram` for all programs in one step (cheap to issue).
2. Yield to a 4 ms timer while any `COMPLETION_STATUS_KHR` is false.
3. Then check link status; on failure annotate with source map ([glsl-linker](glsl-linker.md)) and emit `error`.
4. Warm each new program with one draw into a 1×1 scissor of the canvas (hidden until
   `ready`, cleared before the reveal; after the reveal, an off-screen target, see
   [Atomic swap](#atomic-swap) and [ADR-0030](../06-decisions/ADR-0030-background-swaps-warm-off-screen.md)), with the pass's blend state, and wait on a fence
   before the next. Drivers that finish compiling at first draw then do it one program per
   task instead of all in the first frame (measured: 8 programs gave a 230 ms first frame
   in Chromium's software GL without this, none over 50 ms with it).

Without the extension (NFR-022): compile one program per step and check status immediately.

## Atomic swap
```
current IR (rendering) ── edit ──► compile new IR ── prepare(new) in background ──► ready?
                                                                         │
                                       next frame boundary: swap pointers, dispose unused old resources
```
- Resources shared by hash ([ir](ir.md#diffing)) are kept, not rebuilt.
- If another edit arrives mid-preparation, cancel and restart from the latest IR (last write wins).
- Sim state is carried over when the sim's size and format are unchanged; otherwise reset.
- `setScene`, structural param sets and tier step-downs all take this path: the compile
  runs in the task's first step, `prepare` follows at the tier's background budget, and
  the swap lands when it finishes. `setScene` returns a promise that settles at the swap,
  or when a newer edit supersedes it. Value params set while a recompile prepares are
  carried into the new compile at the swap.
- Once frames are showing, warm draws for programs that draw to the canvas go into a
  1×1 RGBA8 off-screen target (`PrepareOptions.offscreen`): any draw to the canvas
  between frames presents a cleared drawing buffer, a blank frame. During start-up they
  still warm in the hidden canvas, which matches its format exactly ([ADR-0030](../06-decisions/ADR-0030-background-swaps-warm-off-screen.md)).
- Context restore stays synchronous: the canvas is already blank.

## Budgets by tier
| Tier | Startup budget | Background budget |
|---|---|---|
| high | 8 ms | 4 ms |
| medium | 6 ms | 3 ms |
| low | 4 ms | 2 ms |

## Implementation
- **Built (M2):** `packages/core/src/runtime/scheduler.ts` (`runTask` with a per-task budget, `drain`) and the staged `WebGL2Backend.prepare` (parallel compile, warm draws, atomic swap; a cancelled or superseded prepare releases what it built, and one interrupted by a context restore starts over). A listener that calls `destroy`, `setScene` or a structural `params.set` from inside a step is safe: the cancel lands when the step returns, and synchronous swaps queue behind the one running. Tested in `packages/core/test/scheduler.test.ts` and `e2e/m2.spec.ts` (ready without rAF; NFR-004 long-task check in Chromium, skipped where `longtask` isn't supported).
- **Built (M6):** `Player.background` in `runtime/player.ts` (one path for `setScene`, structural params and the step-down, last write wins) and the off-screen warm target in `backend/webgl2.ts`. Tested in `e2e/m6.spec.ts`: no draw into the canvas outside a frame during a swap on high and low (it found one or two per swap before the fix), the last of three quick `setScene` calls wins, values set during a recompile carry over, and swapping in a 70k-point scene adds no task over 50 ms. `e2e/m6-perf.spec.ts` (`chromium-gpu`, real GPU at 1440×900, DPR 2) swaps a 20k scene for the 70k + 4k reference scene: no frame over 20 ms on `high` or `low` (about 50 ms of preparation spread over tasks).
