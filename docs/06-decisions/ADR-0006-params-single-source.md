---
title: ADR-0006 Param schemas are the single source of truth
status: accepted
updated: 2026-12-07
deciders: project lead
related: [FR-060, FR-061, FR-063, specs/params, I-21]
---

# ADR-0006: One typed schema drives uniforms, UI, presets and JSON

## Context
The reference has ~60 constants scattered in closure scope (I-21). Tuning requires code
edits; there is no UI or preset story; dead values (`uTargetColor`) go unnoticed.

## Decision
We will declare every tunable value once as a typed param (`p.float`, `p.color`, …) on a
plugin or scene. The schema generates uniform declarations, devtools controls, JSON
fields, validation and TypeScript types. Params marked structural feed the compiler instead of uniforms.

## Consequences
- Good: live editing, presets and CMS control come for free; type-checked `params.set`.
- Good: lint can find unused params.
- Bad: plugin authors must declare params instead of writing literals (by design).

## Alternatives
| Option | Why not |
|---|---|
| Plain options objects | No UI/validation/units; types and uniforms drift apart |
| Separate UI config | Two sources of truth |
