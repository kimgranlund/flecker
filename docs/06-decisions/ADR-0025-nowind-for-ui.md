---
title: ADR-0025 Nowind for demo and devtools UI
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-090, ADR-0009, ADR-0011, ADR-0001, specs/devtools]
---

# ADR-0025: Style demo and devtools UI with Nowind

## Context
Each demo page in `examples/` has its own hand-written `<style>` block, and the pages drift
apart. M8 adds a devtools panel ([FR-090](../02-requirements/functional.md)) with many more
controls. [Nowind](https://github.com/kimgranlund/nowind) is the lead's CSS system:
one stylesheet with Tailwind-style utility classes, a token layer and styled defaults for bare
elements (sliders, colour inputs, buttons). It has no npm package and no build step, and it is
about 71 KB min+gzip.

Its tokens are declared on `:root` and it has no `:host` rules. Its first line `@import`s
Google Fonts, and one `@font-face` loads a font from `fonts.gstatic.com`.

`@flecker/core` must have zero runtime dependencies and stay within 35 KB
([ADR-0009](ADR-0009-no-3d-library-dependency.md), [ADR-0023](ADR-0023-core-size-budget-35kb.md)), and
adapters stay thin ([ADR-0001](ADR-0001-runtime-first-core.md)).

## Decision
We will style every page a person looks at (the `examples/` demos and the M8 devtools
panel) with Nowind, pinned to a release and copied into `vendor/nowind/` with its remote font
links removed. Pages use Nowind classes and its bare-element defaults instead of their own
CSS; a page keeps a small `<style>` only for what Nowind has no class for. No library package
(`@flecker/core`, `@flecker/std`, adapters) imports or ships Nowind. Browser-test fixtures stay
unstyled.

## Consequences
- Good: one look across demos and devtools; light and dark mode for free; controls such as
  sliders and colour inputs are styled without page CSS.
- Bad / costs: a 560 KB file (71 KB gzipped) in the repo and in every demo page load;
  updates are manual copies. System fonts replace Inter, so pages differ slightly from
  Nowind's own docs.
- Follow-ups: the M1–M3 demos were retired on 2026-12-08 rather than converted. For the devtools shadow root, adopt the stylesheet
  with `:root` rewritten to `:root, :host` so its tokens apply inside the shadow tree; record
  this in the [devtools spec](../03-specs/devtools.md) when M8 starts. Nowind's page linter
  (`scripts/templates.py --lint-file`) is run by hand; adding it to `pnpm verify` needs its own
  ADR.

## Alternatives
| Option | Why not |
|---|---|
| Keep hand-written CSS per page | Pages keep drifting; the devtools panel would need its own small design system |
| Link Nowind from the jsDelivr CDN | Demos would need the network and load Google Fonts; the version could change under us without a diff |
| Put devtools in an `<iframe>` so Nowind works unmodified | Changes the spec's shadow-root design and complicates talking to the player; the `:host` rewrite is one line |
| Tailwind | Needs a build step and a compiler, which ADR-0011 doesn't include; Nowind uses the same class names without one |
