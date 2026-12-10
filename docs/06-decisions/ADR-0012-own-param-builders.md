---
title: ADR-0012 Own param builders with an optional zod bridge
status: accepted
updated: 2026-12-07
deciders: project lead
related: [Q-006, ADR-0006, ADR-0009, NFR-010, specs/params]
---

# ADR-0012: Own minimal param builders

## Context
Param schemas are the single source of truth ([ADR-0006](ADR-0006-params-single-source.md)).
`@flecker/core` must have zero runtime dependencies and stay within its size budget (NFR-010).
Many users already know zod ([Q-006](open-questions.md#q-006)).

## Decision
We will implement our own param builders (`p.float`, `p.color`, …) in `@flecker/core`, under
2 KB min+gzip. An optional zod bridge, in its own package outside `@flecker/core`, converts between
the two.

## Consequences
- Good: no dependency in core; builders carry exactly the metadata the linker, binder and devtools need.
- Bad / costs: we maintain our own validation code and the bridge.
- Follow-ups: the 2 KB budget goes into size-limit in M2; the bridge package name follows Q-001.

## Alternatives
| Option | Why not |
|---|---|
| zod or valibot inside core | Adds a runtime dependency to `@flecker/core` |
| Own builders with no bridge | Users who already use zod would have to restate their schemas |
