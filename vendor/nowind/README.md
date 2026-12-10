# Nowind (vendored)

`nowind.min.css` is [Nowind](https://github.com/kimgranlund/nowind) **v0.39.0**
(`dist/nowind.min.css`, commit `efacf53`), copied here for the demo pages and the devtools
panel ([ADR-0025](../../docs/06-decisions/ADR-0025-nowind-for-ui.md)).

The file is copied unchanged: since v0.38.0 Nowind's build loads no fonts from the network, so
pages use the system-font fallbacks in Nowind's font tokens.

To update, copy `dist/nowind.min.css` from a newer release tag, check that it still loads
nothing from the network (no `@import` or `url(http…)`), and change the version and commit above.

Library packages (`@flecker/core`, `@flecker/std`, adapters) never import this file.
