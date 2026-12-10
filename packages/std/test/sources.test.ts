import { describe, expect, it } from 'vitest';
import { parsePath, samplePath } from '../src/sources/path.js';
import { type Pixels, samplePixels } from '../src/sources/pixels.js';

/** A small seeded generator, so tests do not depend on core's internals. */
const seeded = (seed: number) => {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

const length = (lines: number[][]) => {
  let t = 0;
  for (const l of lines)
    for (let k = 2; k < l.length; k += 2)
      t += Math.hypot(
        (l[k] as number) - (l[k - 2] as number),
        (l[k + 1] as number) - (l[k - 1] as number),
      );
  return t;
};

/** 4×2 pixels: white, grey, black, transparent white on top; all black below. */
const img: Pixels = {
  width: 4,
  height: 2,
  data: [
    ...[255, 255, 255, 255],
    ...[128, 128, 128, 255],
    ...[0, 0, 0, 255],
    ...[255, 255, 255, 0],
    ...[0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255],
  ],
};
const opts = { by: 'luma', threshold: 0, gamma: 1, jitter: 0 } as const;
const pixelOf = (pts: Float32Array, n: number) => {
  const x = Math.floor((pts[n * 4] as number) * 2 + 2);
  const y = Math.floor(1 - (pts[n * 4 + 1] as number) * 2);
  return y * 4 + x;
};

describe('samplePixels (FR-104, ADR-0038)', () => {
  it('picks pixels in proportion to their brightness, never a dark or transparent one', () => {
    const pts = samplePixels(img, 6000, seeded(1), opts);
    const hits = new Map<number, number>();
    for (let n = 0; n < 6000; n++) hits.set(pixelOf(pts, n), (hits.get(pixelOf(pts, n)) ?? 0) + 1);
    expect([...hits.keys()].sort()).toEqual([0, 1]);
    // White weighs 1, grey 128/255: about two thirds of the picks are white.
    expect((hits.get(0) as number) / 6000).toBeCloseTo(1 / (1 + 128 / 255), 1);
  });

  it('weighs by darkness or coverage, and drops weights under the threshold', () => {
    const dark = samplePixels(img, 500, seeded(2), { ...opts, by: 'dark' });
    for (let n = 0; n < 500; n++) expect([1, 2, 4, 5, 6, 7]).toContain(pixelOf(dark, n));
    const cover = samplePixels(img, 500, seeded(3), { ...opts, by: 'alpha' });
    for (let n = 0; n < 500; n++) expect(pixelOf(cover, n)).not.toBe(3);
    const bright = samplePixels(img, 500, seeded(4), { ...opts, threshold: 0.9 });
    for (let n = 0; n < 500; n++) expect(pixelOf(bright, n)).toBe(0);
  });

  it('gives each point the tone and packed colour of its pixel, in heights from the centre', () => {
    const pts = samplePixels(img, 200, seeded(5), opts);
    for (let n = 0; n < 200; n++) {
      const white = pixelOf(pts, n) === 0;
      expect(pts[n * 4 + 2]).toBeCloseTo(white ? 1 : 128 / 255, 5);
      expect(pts[n * 4 + 3]).toBe(white ? 0xffffff : 0x808080);
      expect(pts[n * 4 + 1]).toBe(0.25);
    }
  });

  it('is the same for the same seed, and fills any count', () => {
    const a = samplePixels(img, 1000, seeded(7), { ...opts, jitter: 0.8 });
    expect(samplePixels(img, 1000, seeded(7), { ...opts, jitter: 0.8 })).toEqual(a);
    expect(samplePixels(img, 1000, seeded(8), { ...opts, jitter: 0.8 })).not.toEqual(a);
    expect(samplePixels(img, 3, seeded(7), opts).length).toBe(12);
  });

  it('gives zeros when no pixel has weight', () => {
    const none = samplePixels(img, 10, seeded(1), { ...opts, threshold: 1.1 });
    expect(none.every((v) => v === 0)).toBe(true);
  });
});

describe('parsePath (FR-105, ADR-0038)', () => {
  it('reads lines in absolute and relative form, with implicit commands after M', () => {
    expect(length(parsePath('M0 0H10V10H0Z'))).toBeCloseTo(40, 9);
    expect(length(parsePath('m0 0 l10 0 l0 10 l-10 0 z'))).toBeCloseTo(40, 9);
    expect(length(parsePath('M0 0 10 0 10 10'))).toBeCloseTo(20, 9);
    expect(length(parsePath('m5 5 10 0 0 10'))).toBeCloseTo(20, 9);
    expect(parsePath('M0 0h10v10')[0]).toEqual([0, 0, 10, 0, 10, 10]);
  });

  it('reads packed numbers and exponents as the grammar says', () => {
    expect(parsePath('M1e1 0L-1.5e-1.5')[0]).toEqual([10, 0, -0.15, 0.5]);
    expect(parsePath('M0,0L.5.5')[0]).toEqual([0, 0, 0.5, 0.5]);
  });

  it('starts a subpath at each M, and after Z from the subpath start', () => {
    const two = parsePath('M0 0H1M5 5H7');
    expect(two.length).toBe(2);
    const closed = parsePath('M0 0H4V4ZL0 9');
    expect(closed.length).toBe(2);
    expect(closed[1]).toEqual([0, 0, 0, 9]);
  });

  it('flattens cubic and quadratic curves, smooth ones reflecting the last control', () => {
    // A straight cubic and a straight quadratic have the chord's length.
    expect(length(parsePath('M0 0C3 0 6 0 9 0'))).toBeCloseTo(9, 9);
    expect(length(parsePath('M0 0Q4 0 8 0'))).toBeCloseTo(8, 9);
    // S and T continue straight when the previous control is on the line.
    expect(length(parsePath('M0 0C1 0 2 0 3 0S5 0 6 0'))).toBeCloseTo(6, 9);
    expect(length(parsePath('M0 0Q1 0 2 0T4 0'))).toBeCloseTo(4, 9);
    const s = parsePath('M0 0C0 10 10 10 10 0S20 -10 20 0')[0] as number[];
    expect(s.at(-2)).toBe(20);
    // The reflected S mirrors the first half: its midpoint lies below the axis.
    expect(s[s.length / 2 + 16] as number).toBeLessThan(0);
  });

  it('flattens arcs onto their ellipse, in both sweeps, scaling radii that are too small', () => {
    const circle = parsePath('M10 5A5 5 0 1 1 0 5A5 5 0 1 1 10 5Z', 64)[0] as number[];
    for (let k = 0; k < circle.length; k += 2)
      expect(Math.hypot((circle[k] as number) - 5, (circle[k + 1] as number) - 5)).toBeCloseTo(
        5,
        6,
      );
    expect(length(parsePath('M10 5A5 5 0 1 1 0 5A5 5 0 1 1 10 5', 256))).toBeCloseTo(
      10 * Math.PI,
      2,
    );
    // Radii of 1 between points 10 apart grow to a half circle of radius 5.
    expect(length(parsePath('M0 0A1 1 0 0 1 10 0', 256))).toBeCloseTo(5 * Math.PI, 2);
    const up = parsePath('M0 0A5 5 0 0 1 10 0')[0] as number[];
    const down = parsePath('M0 0A5 5 0 0 0 10 0')[0] as number[];
    expect(Math.sign(up[up.length / 2] as number)).toBe(
      -Math.sign(down[down.length / 2] as number),
    );
    // A rotated ellipse keeps its length; zero radii draw a line.
    expect(length(parsePath('M0 0A8 4 30 1 1 1 1A8 4 30 1 1 0 0', 512))).toBeGreaterThan(30);
    expect(parsePath('M0 0A0 5 0 0 1 10 0')[0]).toEqual([0, 0, 10, 0]);
  });

  it('keeps what parsed before a malformed token, and ignores empty input', () => {
    expect(parsePath('M0 0L10 0L5')[0]).toEqual([0, 0, 10, 0]);
    expect(parsePath('M0 0 X 9 9')[0] ?? []).toEqual([]);
    expect(parsePath('')).toEqual([]);
    expect(parsePath('M5 5')).toEqual([]);
  });
});

describe('samplePath (FR-105, ADR-0038)', () => {
  const square = parsePath('M0 0H10V10H0Z');
  const box = [0, 0, 10, 10] as const;

  it('puts every point on the path, in viewBox heights from the centre, y up', () => {
    const pts = samplePath(square, box, 2000, seeded(1), 0);
    for (let n = 0; n < 2000; n++) {
      const x = (pts[n * 4] as number) * 10 + 5;
      const y = 5 - (pts[n * 4 + 1] as number) * 10;
      const edge = Math.min(Math.abs(x), Math.abs(x - 10), Math.abs(y), Math.abs(y - 10));
      expect(edge).toBeLessThan(1e-4);
    }
  });

  it('spreads points evenly by length and gives each its arc position', () => {
    // 10 units across the top, 30 down the other three sides.
    const pts = samplePath(square, box, 8000, seeded(2), 0);
    let top = 0;
    for (let n = 0; n < 8000; n++) {
      const s = pts[n * 4 + 2] as number;
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThan(1);
      if (s < 0.25) {
        top++;
        expect(pts[n * 4 + 1]).toBeCloseTo(0.5, 6);
        expect(pts[n * 4]).toBeCloseTo(s * 4 - 0.5, 4);
      }
    }
    expect(top / 8000).toBeCloseTo(0.25, 1);
  });

  it('numbers subpaths over the last index, and keeps jitter within half its width', () => {
    const lines = parsePath('M0 0H10M0 5H10M0 10H10');
    const pts = samplePath(lines, box, 600, seeded(3), 2);
    const seen = new Set<number>();
    for (let n = 0; n < 600; n++) {
      const w = pts[n * 4 + 3] as number;
      seen.add(w);
      const line = Math.round(w * 2) * 5;
      expect(Math.abs(5 - (pts[n * 4 + 1] as number) * 10 - line)).toBeLessThanOrEqual(1);
    }
    expect([...seen].sort()).toEqual([0, 0.5, 1]);
  });

  it('is the same for the same seed; zeros for no length', () => {
    expect(samplePath(square, box, 500, seeded(4), 0.5)).toEqual(
      samplePath(square, box, 500, seeded(4), 0.5),
    );
    expect(samplePath([], box, 4, seeded(1), 0).every((v) => v === 0)).toBe(true);
  });

  it('samples a large drawing quickly', () => {
    const big = parsePath(`M0 0${' c1 2 3 4 5 6 a3 3 0 0 1 4 4'.repeat(500)}`);
    const t = performance.now();
    samplePath(big, [0, 0, 5000, 5000], 180_000, seeded(5), 0.5);
    expect(performance.now() - t).toBeLessThan(200);
  });
});
