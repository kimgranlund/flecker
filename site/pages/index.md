# Flecker

A runtime-first engine for GPU particle animations in WebGL2. A scene is plain data: sets of
particles whose positions come from composable plugins, and passes that draw them. The
player owns the rest: GPU setup, staged start-up, visibility, reduced motion, context loss,
quality tiers and fallbacks.

<<< site/guides/vanilla.js#mount

Start with the [getting started guide](guides/getting-started.html). The source is
[kimgranlund/flecker](https://github.com/kimgranlund/flecker) on GitHub: clone it to use
Flecker, since the packages are not on npm.

## Packages

- `@flecker/core`: the player, the scene API, params, signals and the GLSL linker.
- `@flecker/std`: the built-in plugins: shapes, operators, looks and signals.
- `@flecker/vanilla`, `@flecker/element` and `@flecker/react`: mount a player in a page.
- `@flecker/devtools`: panels for params, timeline, presets, the pass graph, GPU timing and GLSL.

## About this site

It is built from the source by `node tools/build-site.mjs`, so it cannot drift from the
code: every public export carries a doc comment, each plugin's params table is read from its
schema, and every piece of code in the guides and examples is a file the tests run.
