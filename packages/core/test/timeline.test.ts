import { describe, expect, it } from 'vitest';
import type { ParamEntry } from '../src/compile/particles.js';
import { compileTimeline, sampleTrack, type Timeline } from '../src/compile/timeline.js';
import type { Issue } from '../src/define/resolve.js';
import { p } from '../src/params/builders.js';
import type { Param } from '../src/params/types.js';

// ADR-0035: tracks compile to typed arrays and mix at scene time; bad tracks are errors.

const entry = (param: Param, extra: Partial<ParamEntry> = {}): ParamEntry => ({
  param,
  value: param.default,
  bindings: [{ pass: 'passes.0', uniform: 'u' }],
  target: null,
  key: 'x',
  ...extra,
});

const params = new Map<string, ParamEntry>([
  ['size', entry(p.float(2, { min: 0 }))],
  ['n', entry(p.int(1))],
  ['turn', entry(p.angle(0))],
  ['color', entry(p.color('#000000'))],
  ['offset', entry(p.vec2([0, 0]), { target: {}, bindings: [] })],
  ['count', entry(p.count(10), { structural: true })],
  ['on', entry(p.bool(true))],
  ['rawColor', entry(p.color('#ffffff'), { target: {} })],
]);

function build(timeline: Timeline): {
  tracks: ReturnType<typeof compileTimeline>;
  errors: Issue[];
} {
  const errors: Issue[] = [];
  return { tracks: compileTimeline(timeline, params, errors), errors };
}

describe('timeline keyframes (FR-023, ADR-0035)', () => {
  it('mixes a float between keys and holds outside them', () => {
    const [size] = build({
      size: [
        [1, 2],
        [3, 6],
      ],
    }).tracks;
    if (!size) throw new Error('no track');
    expect(sampleTrack(size, 0)[0]).toBe(2);
    expect(sampleTrack(size, 1)[0]).toBe(2);
    expect(sampleTrack(size, 2)[0]).toBe(4);
    expect(sampleTrack(size, 3)[0]).toBe(6);
    expect(sampleTrack(size, 9)[0]).toBe(6);
  });

  it('eases the segment that ends at a key', () => {
    const [size] = build({
      size: [
        [0, 0],
        [2, 4, 'easeIn'],
      ],
    }).tracks;
    if (!size) throw new Error('no track');
    expect(sampleTrack(size, 1)[0]).toBe(1); // (1/2)² × 4
  });

  it('rounds ints, keeps angles in radians for the uniform', () => {
    const { tracks } = build({
      n: [
        [0, 0],
        [1, 3],
      ],
      turn: [
        [0, 0],
        [1, 180],
      ],
    });
    expect(sampleTrack(tracks[0] as never, 0.4)[0]).toBe(1);
    expect(sampleTrack(tracks[1] as never, 0.5)[0]).toBeCloseTo(Math.PI / 2);
  });

  it('mixes colours in linear light (a colour over 5 s)', () => {
    const [color] = build({
      color: [
        [0, '#ff0000'],
        [5, '#00ff00'],
      ],
    }).tracks;
    if (!color) throw new Error('no track');
    const mid = sampleTrack(color, 2.5);
    expect(mid[0]).toBeCloseTo(0.5);
    expect(mid[1]).toBeCloseTo(0.5);
    expect(mid[3]).toBe(1);
    const q = sampleTrack(color, 1);
    expect(q[0]).toBeCloseTo(0.8);
  });

  it('writes vectors for hooks into one reused array', () => {
    const [offset] = build({
      offset: [
        [0, [0, 0]],
        [1, [2, 4]],
      ],
    }).tracks;
    expect(offset?.vec).toEqual([0, 0]);
    expect(Array.from(sampleTrack(offset as never, 0.5).subarray(0, 2))).toEqual([1, 2]);
  });

  it('reports bad tracks at timeline.<path> and keeps the good ones', () => {
    const { tracks, errors } = build({
      size: [
        [0, 1],
        [1, 2],
      ],
      nope: [[0, 1]],
      count: [[0, 5]],
      on: [[0, true]],
      rawColor: [[0, '#000000']],
      n: [
        [1, 1],
        [1, 2],
      ],
      turn: [[0, 'x']],
      color: [[0, '#000000', 'bounce' as never]],
      offset: [] as never,
    });
    expect(tracks.map((t) => t.path)).toEqual(['size']);
    expect(errors.map((e) => e.path)).toEqual([
      'timeline.nope',
      'timeline.count',
      'timeline.on',
      'timeline.rawColor',
      'timeline.n.1.0',
      'timeline.turn.0.1',
      'timeline.color.0.2',
      'timeline.offset',
    ]);
  });
});
