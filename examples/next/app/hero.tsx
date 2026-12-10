'use client';
// The reference scene in <Stage> (FR-082). Scenes hold plugin definitions, so they are made
// on the client, not passed from a server component.
import { defineScene, draw, particles, pipe, type Scene } from '@flecker/core';
import { Stage, usePlayer } from '@flecker/react';
import { flatPoint, scale, shape, sphere } from '@flecker/std';
import { useEffect, useMemo, useState } from 'react';
import hero from '../../../scenes/reference-hero';

const plain = defineScene({
  name: 'example/plain',
  particles: {
    main: particles({
      count: 20_000,
      position: pipe(shape(sphere()), scale(0.4, { of: 'minSide' })),
    }),
  },
  passes: [draw('main', flatPoint({ color: '#E0E0E0', size: 1.5 }))],
});

// Stable objects on purpose: <Stage> must re-apply them when the scene changes.
const PLAIN_PARAMS = { 'passes.0.look.size': 2.5 };

// Exposes the player for tests and the console.
function Expose() {
  const player = usePlayer();
  useEffect(() => {
    (window as unknown as { player: unknown }).player = player;
  }, [player]);
  return null;
}

export default function Hero() {
  const [alpha, setAlpha] = useState(0.5);
  const [which, setWhich] = useState<'hero' | 'plain'>('hero');
  const [status, setStatus] = useState('preparing');
  // Either scene; typed params are checked per scene where it's used on its own.
  const scene: Scene = which === 'hero' ? hero : plain;
  const heroParams = useMemo(() => ({ 'passes.2.look.alpha': alpha }), [alpha]);
  return (
    <section style={{ position: 'relative', height: '70vh' }}>
      {/* One Stage: a new scene swaps in the background, without a remount (FR-005). */}
      <Stage
        scene={scene}
        params={which === 'hero' ? heroParams : PLAIN_PARAMS}
        onReady={() => setStatus('ready')}
        style={{ position: 'absolute', inset: 0 }}
      >
        <Expose />
      </Stage>
      <div style={{ position: 'absolute', left: 16, bottom: 16, display: 'flex', gap: 12 }}>
        <span id="status">{status}</span>
        <label>
          Alpha{' '}
          <input
            id="alpha"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={alpha}
            onChange={(e) => setAlpha(Number(e.target.value))}
          />
        </label>
        <button
          type="button"
          id="swap"
          onClick={() => setWhich(which === 'hero' ? 'plain' : 'hero')}
        >
          Swap scene
        </button>
      </div>
    </section>
  );
}
