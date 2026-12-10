---
title: ADR-0029 React as a peer dependency; Next.js only in its example
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-082, NFR-012, NFR-023, ADR-0011, specs/adapters]
---

# ADR-0029: React as a peer dependency; Next.js only in its example

## Context
FR-082 needs a React adapter that is safe to render on the server, and the M6 acceptance
check is a Next.js page with `<Stage>`. [ADR-0011](ADR-0011-repo-tooling.md) fixes the repo's
tools and needs an ADR for new ones. `@flecker/core` must keep zero runtime dependencies
(NFR-012), and the other adapters must not pull in a framework (NFR-023).

## Decision
We will make `react` (≥ 18) a peer dependency of `@flecker/react` only, with `react`,
`react-dom` and their types as its dev dependencies. Next.js is a dev dependency of
`examples/next/` alone, a private workspace package that is built and served in the e2e run.
The server-render check uses `react-dom/server` in Vitest; browser checks run in
Playwright, so no DOM emulation (jsdom) is added.

## Consequences
- Good: core, std, vanilla and element stay framework-free; the React adapter ships no copy
  of React; the Next example tests a real production build (`next build` and `next start`).
- Bad / costs: the install grows by Next.js and its compiler binary; the e2e run gains a
  Next build of tens of seconds.
- Follow-ups: other framework adapters (Vue, Svelte) would each need the same decision.

## Alternatives
| Option | Why not |
|---|---|
| React as a regular dependency | Two copies of React in an app break hooks |
| Test SSR only with `renderToString`, no Next app | The milestone asks for a Next.js page; App Router behaviour (`'use client'`) is only checked by Next itself |
| jsdom or happy-dom for adapter unit tests | Another tool; Playwright already runs the adapters in real browsers |
