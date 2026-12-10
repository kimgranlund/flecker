import type { Definition, SignalHooks } from '@flecker/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pointerTrail } from '../src/index.js';

type Handler = (e: { clientX: number; clientY: number }) => void;

// A canvas stand-in: 200 × 100 CSS px at the page origin, recording its listeners.
function fakeCanvas() {
  const handlers = new Map<string, Handler>();
  return {
    handlers,
    canvas: {
      addEventListener: (type: string, fn: Handler) => handlers.set(type, fn),
      removeEventListener: (type: string) => handlers.delete(type),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }),
    } as unknown as HTMLCanvasElement,
  };
}

describe('pointerTrail (FR-033, signals spec)', () => {
  const def = pointerTrail.definition as Definition;
  const hooks = def.hooks as SignalHooks<Record<string, number>, unknown>;
  const values = { size: 4, life: 100, rise: 0.3, speedGain: 1e4, rate: 60, every: 0 };
  const view = { width: 200, height: 100, minSide: 100, dpr: 1 };
  const saved = { add: globalThis.addEventListener, remove: globalThis.removeEventListener };

  beforeEach(() => {
    globalThis.addEventListener = (() => {}) as typeof addEventListener;
    globalThis.removeEventListener = (() => {}) as typeof removeEventListener;
  });
  afterEach(() => {
    globalThis.addEventListener = saved.add;
    globalThis.removeEventListener = saved.remove;
  });

  it('is enabled only for a fine pointer without reduced motion (FR-034)', () => {
    expect(hooks.enabled?.({ finePointer: true, reducedMotion: false })).toBe(true);
    expect(hooks.enabled?.({ finePointer: false, reducedMotion: false })).toBe(false);
    expect(hooks.enabled?.({ finePointer: true, reducedMotion: true })).toBe(false);
  });

  it('adds one point per frame with strength min(speed² × gain, 1) and a sin envelope', () => {
    const { canvas, handlers } = fakeCanvas();
    const ctx = { dt: 1 / 60, elapsed: 0, view, values, canvas };
    const state = hooks.attach?.(ctx);
    const points = new Float32Array(values.size * 4);
    const cpu = { idleFor: Number.POSITIVE_INFINITY, lifetime: 0 };
    const u = { points };
    const move = handlers.get('pointermove') as Handler;

    move({ clientX: 100, clientY: 50 }); // the centre
    hooks.update?.(state, ctx, u, cpu);
    expect([points[0], points[1]]).toEqual([0, 0]);
    expect(points[2]).toBe(0); // first point: no speed yet
    expect(points[3]).toBe(0); // age in seconds
    expect(cpu.idleFor).toBe(0);
    expect(cpu.lifetime).toBeCloseTo(100 / 60, 6);

    // 0.5 min-side units in one frame: 0.25 × 1e4 → clamped to 1. A slow move: 0.005 → 0.25.
    move({ clientX: 150, clientY: 50 });
    hooks.update?.(state, ctx, u, cpu);
    expect([points[4], points[5]]).toEqual([50, 0]);
    expect(points[3]).toBeCloseTo(1 / 60, 6);
    move({ clientX: 150.5, clientY: 50 });
    hooks.update?.(state, ctx, u, cpu);
    // Ages are now 2, 1 and 0 frames of a 100-frame life.
    const env = (age: number) => Math.sin(((age / 100 / 0.3) * Math.PI) / 2);
    expect(points[6]).toBeCloseTo(1 * env(1), 6);
    expect(points[10]).toBeCloseTo(0.25 * env(0), 6);
    // A slot never written reads as long expired: no strength, an age far past any life.
    expect(points[14]).toBe(0);
    expect(points[15]).toBeGreaterThan(1000);

    // No movement: points age and fade out after `life` frames; idle time accumulates.
    for (let i = 0; i < 100; i++) hooks.update?.(state, ctx, u, cpu);
    expect(points[6]).toBe(0);
    expect(cpu.idleFor).toBeCloseTo(100 / 60, 6);
    hooks.detach?.(state);
    expect(handlers.size).toBe(0);
  });

  it('fades every point along the piecewise sin envelope, at any age (Q-016)', () => {
    const { canvas, handlers } = fakeCanvas();
    const ctx = { dt: 1 / 60, elapsed: 0, view, values, canvas };
    const state = hooks.attach?.(ctx);
    const points = new Float32Array(values.size * 4);
    const cpu = { idleFor: 0, lifetime: 0 };
    const move = handlers.get('pointermove') as Handler;
    move({ clientX: 100, clientY: 50 });
    hooks.update?.(state, ctx, { points }, cpu);
    move({ clientX: 160, clientY: 50 }); // strength 1
    hooks.update?.(state, ctx, { points }, cpu);
    // The reference: rise over [0, 0.3], fall over [0.3, 1], 0 from 1 on.
    const env = (a: number) =>
      a >= 1
        ? 0
        : a < 0.3
          ? Math.sin((a / 0.3) * (Math.PI / 2))
          : Math.sin(((1 - a) / 0.7) * (Math.PI / 2));
    for (let age = 1; age <= 400; age++) {
      hooks.update?.(state, ctx, { points }, cpu);
      expect(points[6], `age ${age}`).toBeCloseTo(env(age / 100), 5);
    }
    hooks.detach?.(state);
  });

  /** Run a moving pointer: `frames` updates of `dt` s, moving `step` CSS px right each. */
  function run(every: number, dt: number, frames: number, step = 2) {
    const { canvas, handlers } = fakeCanvas();
    const v = { ...values, size: 8, every };
    const ctx = { dt, elapsed: 0, view, values: v, canvas };
    const state = hooks.attach?.(ctx);
    const points = new Float32Array(v.size * 4);
    const cpu = { idleFor: 0, lifetime: 0 };
    const move = handlers.get('pointermove') as Handler;
    for (let f = 0; f < frames; f++) {
      move({ clientX: 100 + step * f, clientY: 50 });
      hooks.update?.(state, ctx, { points }, cpu);
    }
    hooks.detach?.(state);
    // Written points, newest first.
    const out: { x: number; age: number }[] = [];
    for (let i = 0; i < v.size; i++)
      if ((points[i * 4 + 3] as number) < 1000)
        out.push({ x: points[i * 4] as number, age: points[i * 4 + 3] as number });
    return out.sort((a, b) => a.age - b.age);
  }

  it('records ages in seconds that count up each frame (FR-037)', () => {
    const pts = run(0, 1 / 60, 3);
    expect(pts.map((q) => q.x)).toEqual([4, 2, 0]);
    pts.forEach((q, i) => {
      expect(q.age).toBeCloseTo(i / 60, 6);
    });
  });

  it('records on a fixed clock with `every`, placing points along the move (ADR-0041)', () => {
    // A 1/30 s frame holds two ticks of a 1/60 s clock: two points, the earlier one halfway.
    const slow = run(1 / 60, 1 / 30, 3, 4);
    expect(slow.length).toBe(5);
    expect(slow.map((q) => q.x)).toEqual([8, 6, 4, 2, 0]);
    slow.forEach((q, i) => {
      expect(q.age).toBeCloseTo(i / 60, 5);
    });
    // A 1/120 s frame: a point every other frame, so the ring holds the same 1/60 s spacing.
    const fast = run(1 / 60, 1 / 120, 9, 1);
    expect(fast.map((q) => q.x)).toEqual([8, 6, 4, 2, 0]);
    fast.forEach((q, i) => {
      expect(q.age).toBeCloseTo(i / 60, 5);
    });
  });
});
