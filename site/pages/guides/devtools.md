# Devtools and posters

## Devtools

`attachDevtools(player)` from `@flecker/devtools` adds an overlay with six panels:

- **Params**: a control for every param, made from its type and range.
- **Timeline**: play, pause and scrub scene time; see the quality tier and the clock phases.
- **Presets**: copy the current values as a preset, or paste one to load it.
- **Graph**: the passes, what each reads and writes, and their order.
- **Perf**: GPU time per pass, where the browser can measure it.
- **GLSL**: the generated shaders, with each line marked by the plugin it came from.

It costs nothing until it is attached, so a page can add it behind a flag, such as
`?devtools` in the address. Its styles are in its own shadow root and touch nothing else.

<<< site/guides/devtools.js#attach

<<< site/guides/devtools.js#detach

::: run site/guides/devtools.js

The overlay sits at the top right of the window (`position` moves it). Here it starts
collapsed to its tabs; open a panel to see it.

## Posters

`player.poster(t, { width, height, dpr })` renders the frame at scene time `t` off screen and
returns a PNG `Blob`, without disturbing what is on screen. Use it for a still image to show
before the player is ready, when it is unavailable, or for sharing.

<<< site/guides/poster.js#poster

::: run site/guides/poster.js

A poster starts the pointer effects and simulations from rest, as a seek does, so the same
time always gives the same picture.
