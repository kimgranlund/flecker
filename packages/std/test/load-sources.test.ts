import { defineScene, particles, pipe, sceneToJSON } from '@flecker/core';
import { describe, expect, it } from 'vitest';
import { imagePoints, pathPoints, scale } from '../src/index.js';
import { store } from '../src/sources/cache.js';
import { findSources } from '../src/sources/walk.js';
import { loadSources } from '../src/sources.js';

const rng = () => {
  let s = 7;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
};
const gen = (ref: { name: string; params: object }, count: number) => {
  const def = (imagePoints.definition.name === ref.name ? imagePoints : pathPoints)
    .definition as unknown as {
    params: Record<string, { default: unknown }>;
    generate: (n: number, r: () => number, v: object) => Float32Array;
  };
  const v = Object.fromEntries(Object.entries(def.params).map(([k, p]) => [k, p.default]));
  return def.generate(count, rng(), { ...v, ...ref.params });
};

const scene = defineScene({
  name: 'test/sources',
  particles: {
    a: particles({
      count: 100,
      attributes: {
        pic: imagePoints({ src: '/art/a.png' }),
        line: pathPoints({ src: '/art/b.svg' }),
        inline: pathPoints({ d: 'M0 0L10 0' }),
        none: imagePoints(),
      },
      position: pipe(scale(1)),
    }),
    b: particles({
      count: 10,
      attributes: { again: imagePoints({ src: '/art/a.png', size: 64 }) },
      position: pipe(scale(1)),
    }),
  },
});

describe('loadSources (FR-106, ADR-0038)', () => {
  it('finds each named source once, in a scene and in its JSON', () => {
    const want = ['image /art/a.png', 'path /art/b.svg'];
    expect(findSources(scene).sort()).toEqual(want);
    expect(findSources(JSON.parse(JSON.stringify(sceneToJSON(scene)))).sort()).toEqual(want);
  });

  it('finds nothing in a scene without sources, or in junk', () => {
    expect(findSources({ particles: { a: { attributes: { x: imagePoints() } } } })).toEqual([]);
    expect(findSources(null)).toEqual([]);
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(findSources(loop)).toEqual([]);
  });

  it('does nothing in Node', async () => {
    expect(await loadSources(scene)).toEqual([]);
    expect(store().size).toBe(0);
  });

  it('gives zeros for images and file paths in Node, and samples inline paths', () => {
    expect(gen(imagePoints({ src: '/art/a.png' }), 8).every((x) => x === 0)).toBe(true);
    expect(gen(pathPoints({ src: '/art/b.svg' }), 8).every((x) => x === 0)).toBe(true);
    const pts = gen(pathPoints({ d: 'M0 50L100 50', viewBox: '0 0 100 100' }), 8);
    for (let i = 0; i < 8; i++) {
      expect(pts[i * 4]).toBeGreaterThanOrEqual(-0.5);
      expect(pts[i * 4]).toBeLessThanOrEqual(0.5);
      expect(pts[i * 4 + 1]).toBeCloseTo(0);
    }
  });

  it('rejects a viewBox that is not four numbers', () => {
    expect(() => gen(pathPoints({ viewBox: '0 0 100' }), 4)).toThrow(/viewBox/);
    expect(() => gen(pathPoints({ viewBox: '0 0 100 0' }), 4)).toThrow(/viewBox/);
  });
});
