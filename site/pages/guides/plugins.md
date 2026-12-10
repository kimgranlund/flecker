# Writing a plugin

Every part of a scene is a plugin made by a `define*` function: shapes, operators, morphs,
looks, layers, signals, attributes and simulations. The built-in ones in `@flecker/std` are made
the same way as yours.

A plugin has a name, typed params and a GLSL function. Names are `scope/name`; `std/*` is
kept for the built-ins. The GLSL uses placeholders that the linker fills in:

- `$fn`: this instance's function name.
- `$p.name`: one of its params.
- `$a.name`: an attribute of the particle, such as `$a.uv`.
- `$s.name.field` and `$c.name(…)`: a signal or a child plugin.
- `$helper(name)`, `$time`, `$view`: shared functions, scene time, the canvas size.

A plugin never declares its own uniforms or attributes; the linker does that.

## A shape and a look

A shape places each particle at a point of a unit-sized form. A look sets each point's size
and colours its pixels.

<<< site/guides/plugin.js#shape

<<< site/guides/plugin.js#look

Each `define*` call returns a function that takes params, like the built-in plugins:

<<< site/guides/plugin.js#scene

::: run site/guides/plugin.js

## An operator that reads signals

An operator moves every particle. This one runs in the `clip` stage, where positions are in
CSS pixels on the canvas, and reads three signals as children: the scroll position, the
pointer and the viewport. It is the [your own operator](../examples/your-own-operator.html)
example:

<<< site/examples/11-your-own-operator.js

The plugin API spec in the repository (`docs/03-specs/plugin-api.md`) gives each kind's GLSL
contract and hooks.
