---
title: Authoring studio
status: draft
updated: 2026-12-07
---

# Authoring studio

> Draft: not a commitment. Promote to a spec or withdraw within 60 days.

## The idea
A standalone web app built on the runtime: pick shapes and operators from a palette,
tune params, scrub the timeline, preview tiers and reduced motion, then export a JSON scene
plus a poster image.

## Why it might matter
Puts scene authoring in the hands of designers and content editors (vision audiences),
and dog-foods the runtime-first promise: if the studio works, JSON scenes and live edits work.

## Sketch
- Left: pipe editor (ordered operator list per particle set). Centre: Player. Right: params (devtools panel reused).
- Device preview frames (mobile mask, DPR, tier forcing).
- Export: scene JSON, preset JSON, poster PNG, embed snippet for each adapter.

## What would need to be true
- Devtools panels are reusable as library components (M8).
- Every built-in plugin round-trips through JSON (FR-063).
- Live mode recompiles stay under the long-task budget (NFR-004).
