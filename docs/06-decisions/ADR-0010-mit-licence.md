---
title: ADR-0010 MIT licence
status: accepted
updated: 2026-12-07
deciders: project lead
related: [Q-002]
---

# ADR-0010: License the project under MIT

## Context
The packages ship to npm and are meant to drop into any site. A licence was needed before
the first package exists ([Q-002](open-questions.md#q-002)). The licence choice doesn't
change the rule that we take only ideas from the reference, never code, shaders or assets.

## Decision
We will license all packages and docs under the MIT licence.

## Consequences
- Good: the most familiar permissive licence, so adoption carries no legal friction.
- Bad / costs: no explicit patent grant.
- Follow-ups: add `LICENSE` at the repo root and `"license": "MIT"` to every package in M0.

## Alternatives
| Option | Why not |
|---|---|
| Apache-2.0 | Explicit patent grant, but heavier NOTICE obligations; patents are not a live concern for this project |
| Proprietary | Rules out public npm distribution |
