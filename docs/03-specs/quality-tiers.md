---
title: Quality tiers and fallbacks
status: draft
updated: 2026-12-07
related: [FR-013, FR-056, NFR-001, NFR-002, NFR-021]
---

# Quality tiers and fallbacks

## Summary
A one-time probe picks `high`, `medium`, `low` or `none`. Scenes scale with
`tier({ low, medium, high })` tables; the runtime scales DPR caps, target formats and
scheduler budgets. `none` means poster/transparent fallback, and `ready` still fires.

## Requirements covered
FR-013, FR-056, NFR-001, NFR-002, NFR-021.

## Probe

| Check | Result |
|---|---|
| `getContext('webgl2')` fails | `none` |
| No `EXT_color_buffer_float` | continue; density uses its RGBA8 encoding and screen passes encode per draw (no present pass) |
| `MAX_TEXTURE_SIZE < 2048` | `low` |
| `navigator.hardwareConcurrency ≤ 4` or `deviceMemory ≤ 4` or coarse pointer + small screen | `medium` at most |
| `saveData` or `prefers-reduced-data` | `low` |
| Otherwise | `high` |

`WEBGL_debug_renderer_info` is **not** used (privacy, unreliable); adaptive downgrades are covered below.

## What tiers change
| | high | medium | low |
|---|---|---|---|
| DPR cap | options.dpr max (2) | 1.5 | 1 |
| Scene `tier()` values | high | medium | low |
| Simulation state | float32 vec4 buffers (transform feedback, [ADR-0024](../06-decisions/ADR-0024-state-buffers-signals-density.md)) | same | same |
| Density target | the pass's `size` | same | same ([ADR-0028](../06-decisions/ADR-0028-density-target-size-per-tier.md): smaller targets cost more) |
| Scheduler budget | 8/4 ms | 6/3 ms | 4/2 ms |
| Colour output | present pass from a linear RGBA16F target | present pass | encode per draw |

## Adaptive downgrade (should, on by default)
If the frame time measured over 2 s (after warm-up) stays above the budget, step down one
tier once and emit `tier`. The step-down recompiles with the new tier's values and rebuilds
buffers through the budgeted scheduler, so it adds no task over 50 ms (NFR-004). Frames around visibility changes and context restores do not
count. Never step up automatically during a session. Authors can turn it off
([ADR-0015](../06-decisions/ADR-0015-adaptive-tier-default-on.md)).

## Fallback (`none`)
1. If `options.poster` is set: show it in an `<img>` over the canvas, fade per `reveal`.
2. Otherwise leave the canvas transparent.
3. Emit `tier('none')`, then `ready(document.timeline.currentTime)` (FR-050).

## Implementation
- **Built (M1):** the WebGL2 check and the `none` fallback with poster — `packages/core/src/runtime/player.ts`. Forced-failure tests (no WebGL2 with a URL poster, a blob poster or none; no float render targets, which still runs) are in `e2e/player.spec.ts` and `e2e/m5.spec.ts`.
- **Built (M5):** the probe table (`probeTier`, `browserProbe`) and per-tier DPR caps and start-up budgets (`TIER_SETTINGS`) in `packages/core/src/runtime/tier.ts`; `tier({ low, medium, high })` values for counts and any param (`packages/core/src/define/tier.ts`), resolved by `compile(…, { tier })`; density targets keep the scene's size on every tier (the ¾ and ½ scales were dropped after the [M5 profile](../01-research/m5-profile.md) showed smaller targets cost more); `createPlayer(…, { tier })` forces a tier. Tested in `packages/core/test/tier.test.ts` and `e2e/m5.spec.ts`. Adaptive downgrade (`options.adaptive`, default on unless `tier` is forced; `minFps` 50, `window` 2 s, `warmup` 2 s; a gap over 250 ms restarts the window) recompiles with the next tier's values, keeping params changed through `params.set`, and prepares in background-budget steps while the old tier draws.
- **Built (M5):** colour output per tier: the player compiles with `linear` on `high` and `medium` when the backend reports `linearTargets`; `low`, or a device without half-float targets, encodes per draw ([color-and-blending](color-and-blending.md)).
