---
title: ADR-0033 Text params, one shipped font, and sampled text by seeded picks
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-060, FR-062, FR-101, Q-017, Q-018, Q-019, specs/params, specs/plugin-api]
---

# ADR-0033: Text params, one shipped font, and sampled text by seeded picks

## Context
Wordmark (M7, FR-101) samples particles from rendered words, which raised three questions.
[Q-017](open-questions.md#q-017): params are numbers, colours, booleans and enums, and a word
can't be a uniform. [Q-018](open-questions.md#q-018): pages load no remote fonts
([ADR-0025](ADR-0025-nowind-for-ui.md)), and system fonts differ between platforms, so the
same word would give different points on different machines. [Q-019](open-questions.md#q-019):
a word has as many ink pixels as its area allows, and a set has a fixed count per tier.

## Decision
- **Text params (Q-017).** Core gains `p.text(default, { maxLength })`, a structural string
  param. It has no uniform; reading it in GLSL is a compile error with the path. A change
  rebuilds in the background like a count (FR-062). Strings over `maxLength` (default 64) are
  cut and reported as clamped. Attribute generators receive it like any other value.
- **One shipped font (Q-018).** The gallery ships Paper Mono Bold (SIL OFL 1.1, the upstream
  woff2, unmodified) with its licence under `examples/m7/fonts/`, and loads it with the
  `FontFace` API before any scene mounts or swaps in. `std/textPoints` takes a CSS font string
  and draws with whatever the page has loaded; it can't tell a fallback, so loading the font
  is the page's job. Every machine then draws the same outlines. Rasterised edges can differ
  by a pixel between engines and canvas kinds, so points match within that tolerance across
  browsers, and exactly on one browser.
- **Seeded picks (Q-019).** Each particle takes a seeded random ink pixel of each word,
  moved by up to `jitter` px. Any count fills the word evenly: repeats land on the same
  pixels, and the jitter spreads them.

## Consequences
- Good: a word is one param, in JSON, presets and element attributes alike, and a scene
  reproduces its points from text, font and seed (FR-101).
- Bad / costs: a page that uses text must load its font first. Text sampling needs a 2D
  canvas, so in Node it gives zeros. The font adds 38 KB to the gallery (not to any package).
- Follow-ups: none.

## Alternatives
| Option | Why not |
|---|---|
| A scene option outside params | Words couldn't be presets, element attributes or panel controls |
| System fonts only | The same word gives different points per platform |
| Cull or repeat in order | Culling leaves letters thin at low counts; ordered repeats stack visibly |
