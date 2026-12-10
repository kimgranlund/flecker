# Params, presets and keyframes

Every value a plugin takes is a typed param: a float with a range, a colour, a choice. A
running player reads and writes them by path, saves them as presets, and plays keyframes
over them.

## Paths

A param's path says where it is in the scene: `passes.0.look.size` is the `size` of the
look of the first pass; `particles.main.position.1.spin` is the `spin` of the second
operator of set `main`. The [plugin catalogue](../plugins/index.html) lists each plugin's
params with their types, defaults and ranges, and the devtools Params panel shows every path
of a running scene.

## Reading and setting

<<< site/guides/params.js#params

Setting a value updates the GPU directly, with no recompile. A value out of range is clamped
with a `warn` event; a wrong type is an `error` event, and the old value stays. Use
`params.batch(() => { … })` to set several at once. Params marked structural, such as a
particle count, prepare the scene again in the background.

## Presets

A preset is every current value as JSON. Loading one applies it in one batch; paths the
scene does not have are skipped with a `warn`, so an old preset still loads.

<<< site/guides/params.js#preset

::: run site/guides/params.js

## Keyframes

A scene's `timeline` maps a param path to keys `[time, value, ease?]`, with time in scene
seconds. Values between keys are mixed with the ease of the key they move to (`linear`,
`easeIn`, `easeOut` or `easeInOut`); colours mix in linear light. Keyframes write straight to
the GPU each frame, so they cost no more than a set. Here the backdrop turns from blue to
orange and back over an eight-second loop:

<<< site/guides/keyframes.js#timeline

::: run site/guides/keyframes.js

The test for this page renders the scene at 0 s and 4 s with `player.poster` and checks
the colour of the centre.
