---
title: ADR-0042 The docs site is published to GitHub Pages from a local build
status: accepted
updated: 2026-12-10
deciders: project lead
related: [FR-114, FR-110, FR-111, FR-112, ADR-0036, ADR-0017, ADR-0039]
---

# ADR-0042: The docs site is published to GitHub Pages from a local build

> Amended 2026-12-10, the day it was accepted: the packages are not published to npm, so
> the site is published when the repository becomes public, not with an npm release.

## Context
- [ADR-0036](ADR-0036-docs-site-built-in-repo.md) builds the site with `tools/build-site.mjs`
  into `site/dist/` (not committed) and left hosting to [Q-020](open-questions.md#q-020).
- Work has no hosted CI ([ADR-0017](ADR-0017-local-verification.md)): `pnpm verify` is the
  gate, run locally. `.github/workflows/` exist but are not relied on.
- The built site is self-contained: every link and asset path is relative (pages, `lib/`,
  example scenes, `face-map.png`, the Dandelion drawings), so it can be served from a
  sub-path such as `/flecker/`.
- The repository `kimgranlund/flecker` is private. GitHub Pages serves a private
  repository only on a paid plan, and the site it serves is public either way.
- The site names the `@flecker/*` packages and their import paths. Those packages stay
  `private` and are not published to npm (decided 2026-12-10): people who use Flecker clone
  the repository. The name checks of [ADR-0039](ADR-0039-name-flecker.md) are done; the name
  stays ([name check](../01-research/name-check.md)).

## Decision
We will publish the docs site to GitHub Pages from the `gh-pages` branch of the project's
repository, at its default address (`https://<owner>.github.io/flecker/`), from a local
build: a script builds the site, checks it, and pushes `site/dist/` as that branch's only
commit. We publish it when the repository becomes public, and again whenever the site
changes in a way worth publishing; there is no npm release to wait for.

## Consequences
- Good: no new hosting account or tool; publishing stays a local step like verify; old
  builds are not kept on the branch.
- Bad / costs: a publish script to write and test; the repository must become public (or
  the account pay for Pages on a private one) before the site can go live; the published
  site can fall behind `main` until someone publishes again; GitHub Pages
  caches for up to 10 minutes, so a fix takes that long to show.
- Follow-ups: the first-publish milestone writes the script (with a dry run that builds and
  checks without pushing), sets the repository's Pages source to `gh-pages`, and links the
  site from `README.md`. A custom domain, if the ADR-0039 domain check gets one, is a
  `CNAME` file added by the script, under a later ADR.

## Alternatives
| Option | Why not |
|---|---|
| A static host (Netlify, Cloudflare Pages) fed by a local upload | Another account and deploy tool for the same static files; its easier custom domains are not needed yet |
| GitHub Pages built by an Actions workflow | Hosted CI is not relied on (ADR-0017): publishing would depend on a remote run of a build that is checked locally |
| Publish with an npm release | There is no npm release: the packages stay private (2026-12-10) |
