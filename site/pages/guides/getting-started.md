# Getting started

A player needs a scene and an element to fill. Every way of adding one to a page takes the
same scene and gives you the same player; they differ only in who creates and destroys it.

The packages are not on npm yet (their name is still open), so these pages load copies of
the built packages through an import map. In your own project, point an import map at the
files in each package's `dist/`, or let a bundler resolve `@flecker/*` from the workspace.

## A scene

A scene is data: sets of particles, each with a position pipeline, and passes that draw
them. This one places 20,000 particles on a sphere, tilts and spins it, sizes it to the
canvas, and draws each particle as a soft point.

<<< site/guides/vanilla.js#scene

The [scenes guide](scenes.html) covers each part; the [plugin catalogue](../plugins/index.html)
lists every shape, operator and look.

## Plain JavaScript

`mount` from `@flecker/vanilla` adds a canvas that fills the element and creates a player on it.
The element needs a size; it is made `position: relative` if it is static.

<<< site/guides/vanilla.js#mount

The player starts when the canvas is in view, pauses when it is not, follows the
reduced-motion setting and recovers from a lost WebGL context. `ready` fires exactly once,
also after a failure. Errors never throw into your code: they come as `error` events that
name the part of the scene they are about, such as `passes.0.look.size`.

Destroy it when the element goes away:

<<< site/guides/vanilla.js#unmount

::: run site/guides/vanilla.js

## A web component

`<flecker-player>` from `@flecker/element` loads a JSON scene from `src` and takes each param as a
`param-<path>` attribute. A JSON scene names its plugins, so register them before the
element is defined:

<<< site/guides/element.html#script

<<< site/guides/element.html#element

::: run site/guides/element.html

The element sends `flecker-ready` and `flecker-error` events, and its `player` property is the player.

## React

`<Stage>` from `@flecker/react` renders the canvas and creates the player in an effect, so it is
safe in a server render. A new `scene` object swaps scenes without a remount, and `params`
are set in one batch when they change. Children reach the player with `usePlayer()`; the
canvas fills the stage, so position them to show above it.

<<< examples/next/app/guide/stage.tsx#stage

This file is a page of the Next.js example in `examples/next/`, which the tests run. Make
the scene once, outside the component: a new scene object on each render would swap the
scene each time.
