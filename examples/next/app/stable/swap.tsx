'use client';
import { defineScene, draw, particles, pipe, type Scene } from '@flecker/core';
import { Stage, usePlayer } from '@flecker/react';
import { flatPoint, scale, shape, sphere } from '@flecker/std';
import { useEffect, useState } from 'react';

const make = (count: number): Scene =>
  defineScene({
    particles: {
      main: particles({ count, position: pipe(shape(sphere()), scale(0.3, { of: 'minSide' })) }),
    },
    passes: [draw('main', flatPoint())],
  });
const scenes = [make(1000), make(2000)];
// One object for both scenes: a scene change alone must re-apply it.
const PARAMS = { 'passes.0.look.size': 4.5 };

function Expose() {
  const player = usePlayer();
  useEffect(() => {
    (window as unknown as { player: unknown }).player = player;
  }, [player]);
  return null;
}

export default function Swap() {
  const [i, setI] = useState(0);
  return (
    <section style={{ position: 'relative', height: '50vh' }}>
      <Stage scene={scenes[i] as Scene} params={PARAMS} style={{ position: 'absolute', inset: 0 }}>
        <Expose />
      </Stage>
      <button type="button" id="swap" onClick={() => setI(1 - i)} style={{ position: 'absolute' }}>
        Swap
      </button>
    </section>
  );
}
