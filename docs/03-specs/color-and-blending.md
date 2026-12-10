---
title: Colour and blending
status: draft
updated: 2026-12-07
related: [FR-043, ADR-0007, I-24]
---

# Colour and blending

## Summary
Authors write sRGB hex. The runtime converts to linear for maths, blends in premultiplied
alpha, and converts back to sRGB before writing to the canvas — so `#5E8484` on a flat
swatch reads as `#5E8484` (the reference skips the last step and renders darker, I-24).

## Requirements covered
FR-043.

## Pipeline
```
author: '#5E8484'  ──p.color──► linear vec3 (CPU, IEC 61966-2-1 transfer)
shader maths in linear  ──► premultiplied output (rgb × a, a)
final write ──► sRGB encode in fragment shader (default) ──► canvas (premultipliedAlpha: true)
```

## Why encode in the shader
WebGL2's default framebuffer has no sRGB-encoding flag in all browsers. Encoding in the
final draw's fragment shader is portable. Offscreen targets (density, sims) stay linear.

**Caveat:** additive blending of already-encoded values is not linear. Two options:
1. *Default:* draw all screen passes into a linear RGBA16F target, then a final full-screen `present` pass encodes to sRGB (correct; +1 pass).
2. *Fast:* encode per-draw (one pass fewer; slightly wrong overlaps). Matches the reference's look more closely.

Decision recorded in [ADR-0007](../06-decisions/ADR-0007-color-pipeline.md); option chosen per tier.

## Blend modes
| Name | Equation | Used by |
|---|---|---|
| `premultiplied` | `ONE, ONE_MINUS_SRC_ALPHA` | `draw` default |
| `additive` | `ONE, ONE` | `density`, glow looks |
| `none` | disabled | `simulate` |
| `screen` | `ONE, ONE_MINUS_SRC_COLOR` | optional look |

## Canvas context attributes
`{ alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }` ([ADR-0014](../06-decisions/ADR-0014-snapshot-copy-on-hide.md))

## Implementation
- **Built (M2):** `p.color` converts sRGB hex to linear on the CPU (`packages/core/src/params/color.ts`); `screen` programs composite layers in premultiplied linear and encode to sRGB as they write (`pp_srgb` in `compile/compile.ts`), with `ONE, ONE_MINUS_SRC_ALPHA` blending between passes. `e2e/m2.spec.ts` reads `#5E8484` back as (94, 132, 132) ±1, and at half alpha as premultiplied (47, 66, 66, 128).
- **Built (M3):** `draw` programs return premultiplied linear colour from the look and encode to sRGB per draw, like `screen` passes; `e2e/m3-std.spec.ts` reads a `flatPoint` of `#5E8484` back within ±2.
- **Built (M5):** per-draw encoding handles additive light: the part of a premultiplied colour above its alpha is encoded on its own, so `glowPoint`'s alpha-0 light survives (exact for either part alone, approximate where they mix).
- **Built (M5):** the present pass. On `high` and `medium`, when RGBA16F renders, screen and draw programs write premultiplied linear colour into a scene target of the drawing buffer's size and a final `present` pass encodes it with the same `pp_encode` (shared GLSL in `packages/core/src/compile/encode.ts`; target and pass in `backend/webgl2.ts`). `low`, or no half-float targets, encodes per draw as before. `e2e/m5.spec.ts` reads `#5E8484` back within ±2 in both paths and checks that two additive draws of a dim spark add in linear light (sRGB(2v) ≈ 122) on the present path and in sRGB (2 × sRGB(v) ≈ 176) per draw.
- **Known limit (M7):** additive light (alpha 0) composites away on a transparent canvas: browsers drop premultiplied colour above its alpha. A scene that draws only additive looks needs something opaque under it, such as a `std/backdrop` layer; the reference hero gets its alpha from the `depthPoint` draw. Raising alpha in `pp_encode` would turn additive draws on the per-draw path (`low`) into partial "over" blends, so the pipeline is unchanged.
- **Raw passes:** they draw into whatever framebuffer the frame uses: the linear scene target on the present path, the canvas otherwise. `execute` receives `framebuffer` (rebind it after drawing into a target of its own) and `linear` (colour written is then treated as linear and encoded at the end).
- **Measured (M5):** the present path costs 0.17–0.23 ms of GPU time at 2880×1800 on this Mac ([M5 profile](../01-research/m5-profile.md)); ADR-0007 is accepted, with an M6 phone check that can move `medium` to per-draw encoding.
