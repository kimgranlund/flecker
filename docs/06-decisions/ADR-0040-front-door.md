---
title: ADR-0040 The README and llms.txt are a checked front door
status: accepted
updated: 2026-12-10
deciders: project lead
related: [FR-096, ADR-0036, ADR-0039, NFR-052]
---

# ADR-0040: The README and llms.txt are a checked front door

## Context
The repository is now public-facing as `kimgranlund/flecker` (ADR-0039), and it is read by
people and by coding agents. The README was an overview with a status list that went stale
at each milestone. Affine UI's practice, written up as the `context-system` skill's
"public front door" reference, is that a front door stays true only while a check holds it:
paths that exist, examples that are their files, one route in every entry, and pre-release
wording that is removed when the release happens. The packages are still private, so every
route starts from a clone.

## Decision
We will keep `README.md` as a router for people using Flecker (name and one sentence, a
numbered route for agents, install, one example per way into a page, packages, links) and
`CLAUDE.md` for people changing the repository, and add a hand-written `llms.txt` in the
llmstxt.org shape with the same route and absolute links to committed files. No
`llms-full.txt`: the specs, guides and examples are the full text. `pnpm check:front`
(`tools/check-front-door.mjs`, in `pnpm verify`) fails when either file names a file that
does not exist, shows a code block that differs from the source region it is marked with
(`<!-- region: file#name -->`, the same regions the docs site includes), gives route
commands that differ between the two, or still says "first release" once a package is
published.

## Consequences
- Good: the README's examples are files the e2e runs; a renamed file or a changed guide
  fails verify instead of going stale; agents without a clone get the route from `llms.txt`.
- Bad / costs: the check does not run the route's commands from a fresh clone, nor load the
  README's "you should see" in a browser; the guide files it quotes are run by
  `e2e/m9-site.spec.ts` instead. Raw GitHub links work only while the repository is public.
- Follow-ups: at the first release, replace the clone-only route with a registry install,
  pin CDN links to the package versions and add a version check; set the GitHub description
  and topics from the README's first sentence.

## Alternatives
| Option | Why not |
|---|---|
| Keep the overview README, unchecked | Its status list and paths went stale at each milestone. |
| Generate README and llms.txt from the docs | A second generator to keep; hand-written text under a check is enough at this size. |
| Ship `llms-full.txt` | A second full copy of the specs and guides that would drift. |
