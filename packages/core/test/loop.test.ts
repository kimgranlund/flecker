import { describe, expect, it } from 'vitest';
import { FrameLoop, type LoopEnv } from '../src/runtime/loop.js';

class FakeRaf implements LoopEnv {
  private next = 1;
  pending = new Map<number, (t: number) => void>();
  requestAnimationFrame(cb: (t: number) => void): number {
    const id = this.next++;
    this.pending.set(id, cb);
    return id;
  }
  cancelAnimationFrame(id: number): void {
    this.pending.delete(id);
  }
  flush(now: number): void {
    const cbs = [...this.pending.values()];
    this.pending.clear();
    for (const cb of cbs) cb(now);
  }
}

function setup(maxDt = 1 / 30) {
  const raf = new FakeRaf();
  const s = { wants: true, advancing: true, dts: [] as number[] };
  const loop = new FrameLoop(
    raf,
    () => s.wants,
    () => s.advancing,
    maxDt,
    (dt) => s.dts.push(dt),
  );
  return { raf, s, loop };
}

describe('FrameLoop (ADR-0013, FR-022, FR-051)', () => {
  it('keeps at most one frame pending under rapid hide/show', () => {
    const { raf, s, loop } = setup();
    for (let i = 0; i < 50; i++) {
      s.wants = i % 2 === 0;
      if (s.wants) loop.request();
      else loop.cancel();
      loop.request();
    }
    expect(raf.pending.size).toBeLessThanOrEqual(1);
  });

  it('clamps dt for a throttled tab', () => {
    const { raf, s, loop } = setup();
    loop.request();
    raf.flush(0);
    raf.flush(16);
    raf.flush(1016); // one second later
    expect(s.dts).toEqual([0, 0.016, 1 / 30]);
  });

  it('stops when not wanted and resets the timer on resume', () => {
    const { raf, s, loop } = setup(10);
    loop.request();
    raf.flush(0);
    raf.flush(16);
    s.wants = false;
    raf.flush(32);
    expect(raf.pending.size).toBe(0);
    s.wants = true;
    loop.request();
    raf.flush(5000);
    expect(s.dts).toEqual([0, 0.016, 0]);
  });

  it('gives dt 0 while not advancing and does not jump afterwards', () => {
    const { raf, s, loop } = setup(10);
    loop.request();
    raf.flush(0);
    s.advancing = false;
    raf.flush(100);
    s.advancing = true;
    raf.flush(3000);
    raf.flush(3016);
    expect(s.dts).toEqual([0, 0, 0, 0.016]);
  });

  it('cancel removes the pending frame', () => {
    const { raf, loop } = setup();
    loop.request();
    loop.cancel();
    expect(raf.pending.size).toBe(0);
    expect(loop.isPending).toBe(false);
  });
});
