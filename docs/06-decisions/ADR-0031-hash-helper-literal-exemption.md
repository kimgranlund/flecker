---
title: ADR-0031 A fixed hash helper is exempt from the literal lint
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-060, FR-100, FR-103, specs/glsl-linker, specs/plugin-api]
---

# ADR-0031: A fixed hash helper is exempt from the literal lint

## Context
FR-060 makes every tunable number a typed param, and the literal lint
([glsl-linker](../03-specs/glsl-linker.md)) enforces it by allowing only `0`, `1`, `2` and
`0.5` in plugin GLSL. Shapes receive only a 2D `uv` (FR-014). The M7 showcase scenes need more
independent random values per particle than that: the galaxy's height and field stars, and the
curl noise behind `flow` (FR-103). Deriving them from `uv` with `fract` arithmetic left visible
stripes in the galaxy. A good hash needs fixed integer constants (multipliers and shifts). They
are not tunable: changing one doesn't adjust the look, it breaks the hash.

## Decision
We will ship `std/hash` (`float hash(vec3 p)` in `[0, 1)`, the public-domain lowbias32 integer
hash over the bits of `p`) as the one helper whose GLSL may contain other literals. The
`@flecker/std` literal-lint test lists it by name with a link to this ADR. Plugins that need
randomness call it and pass a salt (`hash(vec3(uv, 1.0))`, `hash(vec3(uv, 2.0))`) for
independent values; anything tunable stays a param.

## Consequences
- Good: shapes and operators get as many independent per-particle values as they need from
  `uv`, deterministically (ADR-0008); noise for `flow` builds on it.
- Bad / costs: one named exception to the lint; the hash's output differs from any CPU
  reference unless the test reimplements it.
- Follow-ups: noise helpers (value or gradient noise for `flow`) build on `std/hash` without
  their own constants, or join this exemption by a new ADR.

## Alternatives
| Option | Why not |
|---|---|
| More `uv` arithmetic | Left stripes and filaments in the galaxy |
| A third random attribute passed to shapes | Changes the shape contract of FR-014 for every shape |
| Constants as params | They aren't tunable; params would invite breaking the hash |
