---
title: ADR-0039 The project is named Flecker, with the npm scope @flecker
status: accepted
updated: 2026-12-10
deciders: project lead
related: [Q-001, FR-081, ADR-0010, ADR-0029]
---

# ADR-0039: The project is named Flecker, with the npm scope `@flecker`

## Context
Q-001 asked for the product name and npm scope before the first publish. Until now the
project used the placeholders "Particle Player" and `@pp/*`, which also set the custom
element's tag (`<particle-player>`, FR-081), its event names (`pp-ready`) and the devtools'
CSS variables (`--pp-devtools-top`). Every package is still `private`, so nothing published
depends on the old names. On 2026-12-10, `flecker`, `flecker-js`, `fleckerjs` and the scope
`@flecker` were free on npm. Trademarks, domains and the GitHub name were not checked.

## Decision
We will name the project **Flecker** ("one that makes flecks": pictures made of flecks of
light) and publish under the npm scope **`@flecker`**: `@flecker/core`, `@flecker/std`,
`@flecker/vanilla`, `@flecker/element`, `@flecker/react`, `@flecker/devtools`. Public names
that came from the placeholder follow it:

| Was | Now |
|---|---|
| `@pp/*` | `@flecker/*` |
| `<particle-player>`, `ParticlePlayerElement`, `defineParticlePlayer` | `<flecker-player>`, `FleckerPlayerElement`, `defineFleckerPlayer` |
| element events `pp-ready`, `pp-error`, `pp-tier` | `flecker-ready`, `flecker-error`, `flecker-tier` |
| devtools `data-pp-devtools`, `--pp-devtools-top`, `--pp-devtools-right` | `data-flecker-devtools`, `--flecker-devtools-top`, `--flecker-devtools-right` |
| `std/text`'s default text `PARTICLE PLAYER` | `FLECKER` |

Names that only the repository's own tests and tools see keep their `pp` prefix: the
environment flags `PP_EDGE` and `PP_SOAK`, temporary-directory prefixes, and test hooks such
as `__ppVersion`. The repository folder is not renamed.

## Consequences
- Good: the name is short, unusual among JavaScript packages, and says what the engine does;
  the scope reads well (`@flecker/core`).
- Bad / costs: it can be misheard as "flicker". The element tag and its event names change,
  which would break pages using the old ones; none exist outside this repository.
- Follow-ups: check the trademark, a domain and the GitHub name before the first publish;
  packages stay `private` until that publish. Q-020 (where the docs site is published) is
  still open.

## Alternatives
| Option | Why not |
|---|---|
| Keep "Particle Player" and `@pp` | `pp` is too short and generic to claim as a scope, and the name describes the category, not this engine. |
| Atomizer | Already Yahoo's Atomic CSS tool on npm, known to the same front-end audience. |
| Pappus, Lapilli, Motelight | Free and considered; the project lead chose Flecker. |
