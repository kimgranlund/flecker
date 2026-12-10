---
title: ADR-0036 The docs site is built by our own script from the source doc comments
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-110, FR-111, FR-112, FR-113, NFR-052, ADR-0011, ADR-0016, ADR-0017, ADR-0025, Q-020]
---

# ADR-0036: The docs site is built by our own script from the source doc comments

## Context
The build order's phase 8 lists a docs site with examples, and M8 left it out because no
requirement asked for one. FR-110 – FR-113 now do. Since M8, `tools/check-api-docs.mjs`
(NFR-052) finds every public export by following each package's `exports` entries to the
declaring file, and requires a doc comment, and an `@example` on every value, so the
material a reference needs is already checked in `pnpm verify`. New tools need an ADR
(ADR-0011). TypeScript 7 has no compiler API, which tools such as TypeDoc depend on. Work is
local only, with no hosted CI (ADR-0017). Page UI uses Nowind (ADR-0025). A browser allows
only a few live WebGL contexts per page, and the std catalogue has about 40 plugins worth
showing.

## Decision
We will build the site with `tools/build-site.mjs`, a Node script with no dependencies,
into `site/dist/` (not committed), served locally by `tools/serve.mjs`:
- **One export walker.** The code in `check-api-docs.mjs` that finds public exports moves to
  `tools/lib/api.mjs`, and both tools use it, so what is checked and what is documented
  cannot differ.
- **Reference from source.** Each export's entry is its declaration's signature and its doc
  comment, rendered by a small Markdown renderer for the subset doc comments use
  (paragraphs, inline code, fenced code, lists, links), tested with `node --test`.
- **Params from schemas.** Std plugin pages list params by importing the built package and
  reading each definition's schema (FR-111).
- **Live examples are files.** Each example is a scene in `site/examples/`; its page shows
  that file's text beside a canvas running it, so the code shown is the code that runs
  (FR-112). A canvas mounts when it scrolls into view and is destroyed when it leaves, so a
  page holds few contexts.
- **Pages use Nowind**, like the other example pages.
- **Hosting is out of scope.** Where the site is published is [Q-020](open-questions.md#q-020),
  answered by [ADR-0042](ADR-0042-docs-site-on-github-pages.md).

## Consequences
- Good: no new tool; the reference cannot drift from the code, since a missing doc comment
  already fails verify; examples are tested like scenes; the site works offline.
- Bad / costs: we maintain a small renderer and page templates; signatures are shown as
  written in the source, not as resolved types.
- Follow-ups: answer Q-020 before the site is published anywhere.

## Alternatives
| Option | Why not |
|---|---|
| TypeDoc | Needs the TypeScript compiler API, which TS 7 lacks; a new tool |
| VitePress, Astro or Docusaurus | New tools and dependency trees for a site of a few dozen pages; their Markdown pipelines would still need our export walker |
| Hand-written reference pages | Drift from the code; NFR-052's comments would be written twice |
| `.d.ts` files as the source | Re-exports point across files and lose the example's source location; the walker already reads source |
