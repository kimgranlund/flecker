// The React part of the docs site's getting-started guide (FR-113): the guide shows this
// file's region, and e2e/next.spec.ts checks it reaches ready and forwards params.
// #region stage
'use client';

import { defineScene, draw, particles, pipe } from '@flecker/core';
import { Stage, usePlayer } from '@flecker/react';
import { depthPoint, rotate, scale, shape, sphere } from '@flecker/std';
import { useState } from 'react';

// A module-level scene: the same object on every render, so <Stage> keeps its player.
const scene = defineScene({
  name: 'guide/sphere',
  particles: {
    main: particles({
      count: 20_000,
      position: pipe(
        shape(sphere()),
        rotate({ x: 0.3, spin: 0.2 }),
        scale(0.35, { of: 'minSide' }),
      ),
    }),
  },
  passes: [draw('main', depthPoint({ color: '#cfe8ff', size: 1.5 }))],
});

export function Hero() {
  const [size, setSize] = useState(1.5);
  const [ready, setReady] = useState(false);
  return (
    <section style={{ position: 'relative', height: '70vh' }}>
      <Stage
        scene={scene}
        params={{ 'passes.0.look.size': size }}
        onReady={() => setReady(true)}
        onError={(err) => console.warn(`${err.path}: ${err.message}`)}
        style={{ position: 'absolute', inset: 0 }}
      >
        <PauseButton />
      </Stage>
      <input
        type="range"
        min={0.5}
        max={4}
        step={0.5}
        value={size}
        onChange={(e) => setSize(Number(e.target.value))}
        aria-label="Point size"
      />
      <output>{ready ? 'ready' : 'starting'}</output>
    </section>
  );
}

// Children of <Stage> reach its player with usePlayer(). The canvas fills the stage, so
// position them to show above it.
function PauseButton() {
  const player = usePlayer();
  return (
    <button
      type="button"
      onClick={() => player?.pause()}
      style={{ position: 'absolute', top: 12, left: 12 }}
    >
      Pause
    </button>
  );
}
// #endregion
