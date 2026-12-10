# Scenes and JSON

A scene says what to draw; the player decides how. It is plain data, so it can be built in
code, saved as JSON and loaded again.

## The parts of a scene

- **Particle sets**, under `particles`: a count and a `position` pipeline. The pipeline
  starts with a shape or a sequence of shapes and continues with operators that move every
  particle: rotate, scale, scatter, pull towards the pointer. Position is a function of
  time and inputs, so the same time always gives the same frame.
- **Passes**, in order: `draw(set, look)` draws a set with a look, `screen(...layers)` fills
  the canvas, `density(set)` measures where particles crowd.
- **Signals** such as the pointer, scroll and viewport, which plugins read.
- **State** for the few effects that need memory, such as particles scattered by the
  pointer that drift back.
- A **clock** and a **timeline** of keyframes, covered in the
  [params guide](params.html#keyframes).

Every plugin is a function returning a reference with its params, so a whole scene reads as
one expression. This is the first [live example](../examples/morphing-shapes.html):

<<< site/examples/01-morphing-shapes.js

Each value can be changed while the scene runs through its path, such as
`passes.0.look.color`. Counts that depend on the device take `tier({ low, medium, high })`.

## Scenes as JSON

`sceneToJSON` turns a scene into plain data: each plugin becomes its name and params.
`loadScene` reads it back. It never throws: it returns `{ ok: true, scene }` or
`{ ok: false, issues }`, each issue with a path into the JSON. The plugins a JSON scene
names must be registered first; `registerStd` from `@flecker/std/register` registers every
built-in one.

<<< site/guides/rings.json

<<< site/guides/json.js#load

<<< site/guides/json.js#save

::: run site/guides/json.js

A plugin of your own is registered with `registry.register(plugin)`. A scene built in code
needs no registration: it holds its plugins.
