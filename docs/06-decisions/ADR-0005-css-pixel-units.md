---
title: ADR-0005 CSS-pixel world units with an orthographic default camera
status: accepted
updated: 2026-12-07
deciders: project lead
related: [FR-045, I-13]
---

# ADR-0005: World units are CSS pixels; default camera is orthographic

## Context
Hero animations are laid out against page content. The reference uses an orthographic
projection where one unit is one CSS pixel (I-13), so radii like `0.48 × minSide` and
pointer radii in px need no conversion.

## Decision
We will use CSS pixels as world units, origin at the canvas centre, y up, with an
orthographic camera by default (near 0.1, far 4000, view at z = −2000). Perspective is
opt-in via `camera: { kind: 'perspective', fov }`.

## Consequences
- Good: layout maths, pointer maths and shader maths share units; DPR handled only at the buffer.
- Bad: shapes defined in px must scale with the viewport explicitly (`scale(v => …)`).
- Bad: perspective scenes need a units convention for depth (documented in scene-api when added).

## Alternatives
| Option | Why not |
|---|---|
| Normalised units (−1..1) | Every operator needs aspect correction; px params feel arbitrary |
| Perspective by default | Depth makes px sizing inexact; reference look is orthographic |
