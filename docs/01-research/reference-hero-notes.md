---
title: Reference hero — notes on how a hand-built particle hero behaves
status: final
updated: 2026-12-10
source: notes on the behaviour of a commercial WebGL2 hero animation, 2026-12-07; rewritten without its site, code-level names or exact values, 2026-12-10
---

# Reference hero: how a hand-built particle hero behaves

These notes describe the behaviour of a commercial hero animation that Flecker's reference
scene (`scenes/reference-hero.ts`) reproduces. They record what it does, not how its code is
written: no code, shaders or assets from it are in this repository.

## Summary
A hand-written WebGL2 component (no 3D library) draws tens of thousands of point particles
that form a parametric 3D surface, morphing through four shapes on a cycle of about half a
minute, with a smaller set of sparks born on the surface. All position maths runs in vertex
shaders from per-particle parameters and time. The only per-particle state is an offset the
pointer scatters. Brightness comes from an additive density texture. Page behaviour
(off-screen pause, reduced motion, context loss, a snapshot on hide, a staged start-up) is
handled carefully but by hand.

## Behaviour

### Mounting
- One canvas behind the hero copy, sized at CSS pixels × device pixel ratio (ratio capped).
- An image layer beside it holds a snapshot of the canvas.
- Loaded on the client only, in its own small chunk.
- WebGL2 with a premultiplied-alpha canvas; without float render targets it reports ready
  and stays blank.

### Particles
- A main set whose surface coordinates come from a low-discrepancy sequence, with a random
  jitter and a random "home" position on screen for the intro.
- A spark set, also on the surface, each with a phase, a jitter and a random direction.

### Shapes
Four parametric surfaces, chosen at run time: a coiled shell, a torus knot with a tube, a
warped saddle, and a figure-eight swept into a twisted tube. Each spins and tumbles slowly.

### Morphing
- Each shape holds for several seconds, then blends into the next with a short smoothstep.
- The blend interpolates direction and radius separately, so particles do not collapse
  through the centre.
- Shape time runs slower than wall time and starts part-way through the cycle; the shape's
  radius is a fraction of the canvas's shorter side.

### Intro
- Particles start spread across the viewport, rippled by a radial wave, then converge onto
  the shape, those near the centre first.
- While arriving they are dimmer and add less density; the canvas fades in, timed with the
  page's text.

### Passes per frame
1. A simulation pass (only while the pointer is active) keeps each particle's offset and
   highlight.
2. A density pass adds every particle into a small texture.
3. The sparks: born on the shape, drifting out and fading over a few seconds.
4. The main particles: round sprites, brighter where the density is high, larger and more
   opaque when nearer.

The same shape, morph and intro maths appears in every program.

### Pointer
- Only with hover and a fine pointer. Recent pointer positions are kept in a short ring,
  each with a strength from the pointer's speed and an envelope that rises and falls over
  its life.
- The simulation pushes nearby particles each in its own random direction; offsets decay
  each frame, and the simulation stops after a few idle seconds.
- Sparks are pushed away from the trail directly, with no state.

### Lifecycle
- Start-up is staged over several frames (compile, buffers, wait for shaders, warm frame).
- The frame loop does nothing when off-screen, hidden, not ready, or under reduced motion
  with nothing to redraw; `dt` is capped.
- Reduced motion: no intro, time stands still, redraws only on resize.
- On page hide the canvas is snapshotted into the image; on show the image is hidden.
- On context loss it stops, and on restore it remounts without replaying the intro.
- Smaller screens get a fainter, masked version with no pointer interaction.

### Oddities
- Colours are linearised but written to an sRGB canvas with no output transform, so they
  render darker than their hex values.

## Implications for us
See [insights.md](insights.md). In short: keep the stateless-position architecture, the
density trick and the lifecycle behaviours; remove duplication through a linker; turn
constants into params; make sequences, intros and signals into plugins.
