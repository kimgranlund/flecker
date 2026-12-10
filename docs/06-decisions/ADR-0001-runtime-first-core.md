---
title: ADR-0001 Runtime-first, framework-agnostic core
status: accepted
updated: 2026-12-07
deciders: project lead
related: [FR-001, FR-080, FR-081, FR-082, specs/architecture, specs/adapters]
---

# ADR-0001: Runtime-first, framework-agnostic core

## Context
The reference implementation lives inside a React effect: lifecycle, GL setup and scene
constants are interleaved with component state, and context restore works by re-keying
the canvas (I-23). We want scenes to be content (JSON, CMS, live edits) and to run on any host.

## Decision
We will build a framework-agnostic `Player` that owns compiling, scheduling, lifecycle and
rendering at runtime, with no build step for shaders or scenes. Adapters (vanilla, web
component, React) only mount, forward params and destroy.

## Consequences
- Good: one implementation of the hard parts; scenes portable across hosts; live editing is natural.
- Good: React concerns (StrictMode double effects, keys) cannot leak into rendering.
- Bad: shader compile happens on the client every load (mitigated by the scheduler and program cache).
- Follow-ups: a build-time precompile was considered and rejected for v1 ([Q-011](open-questions.md#q-011)).

## Alternatives
| Option | Why not |
|---|---|
| React-first library (like react-three-fiber) | Ties the core to one framework; lifecycle bugs follow React semantics |
| Build-time compiler (scene → bundled shaders) | Blocks live editing and JSON scenes; adds tooling burden |
