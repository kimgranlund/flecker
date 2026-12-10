import { describe, expect, it } from 'vitest';
import type { PrepareStep } from '../src/backend/types.js';
import { drain, runTask, type SchedulerEnv } from '../src/runtime/scheduler.js';

function fakeEnv() {
  let t = 0;
  const posted: (() => void)[] = [];
  const timers: (() => void)[] = [];
  const env: SchedulerEnv = {
    now: () => t,
    post: (cb) => posted.push(cb),
    later: (cb) => timers.push(cb),
  };
  return { env, posted, timers, advance: (ms: number) => (t += ms) };
}

describe('scheduler (NFR-004)', () => {
  it('yields to a new task once the budget is spent, with no animation frames', () => {
    const f = fakeEnv();
    const ran: number[] = [];
    function* steps(): Generator<PrepareStep, string> {
      for (let i = 0; i < 6; i++) {
        ran.push(i);
        f.advance(3);
        yield;
      }
      return 'done';
    }
    let result = '';
    runTask(
      steps(),
      f.env,
      8,
      (r) => (result = r),
      () => {},
    );
    expect(ran).toEqual([]); // starts in a new task
    f.posted.shift()?.();
    expect(ran).toEqual([0, 1, 2]); // 9 ms ≥ 8 ms budget
    expect(f.posted).toHaveLength(1);
    f.posted.shift()?.();
    expect(ran).toEqual([0, 1, 2, 3, 4, 5]);
    f.posted.shift()?.();
    expect(result).toBe('done');
  });

  it('waits on a timer while the GPU compiles', () => {
    const f = fakeEnv();
    let busy = 2;
    function* steps(): Generator<PrepareStep, number> {
      while (busy > 0) yield 'wait';
      return 1;
    }
    let done = 0;
    runTask(
      steps(),
      f.env,
      8,
      (r) => (done = r),
      () => {},
    );
    f.posted.shift()?.();
    expect(f.timers).toHaveLength(1);
    busy = 0;
    f.timers.shift()?.();
    expect(done).toBe(1);
  });

  it('cancel runs the generator cleanup and stops further steps', () => {
    const f = fakeEnv();
    let cleaned = false;
    let steps = 0;
    function* gen(): Generator<PrepareStep, void> {
      try {
        for (;;) {
          steps++;
          f.advance(10);
          yield;
        }
      } finally {
        cleaned = true;
      }
    }
    const task = runTask(
      gen(),
      f.env,
      8,
      () => {},
      () => {},
    );
    f.posted.shift()?.();
    task.cancel();
    f.posted.shift()?.();
    expect(cleaned).toBe(true);
    expect(steps).toBe(1);
  });

  it('cancel from inside a step (a listener) ends the task after that step, without throwing', () => {
    const f = fakeEnv();
    let cleaned = false;
    let after = 0;
    const errors: unknown[] = [];
    let task: { cancel(): void } | null = null;
    function* gen(): Generator<PrepareStep, void> {
      try {
        task?.cancel(); // as an error listener calling destroy() would
        after++;
        yield;
        after++;
        yield;
      } finally {
        cleaned = true;
      }
    }
    task = runTask(
      gen(),
      f.env,
      8,
      () => {},
      (e) => errors.push(e),
    );
    f.posted.shift()?.();
    expect(errors).toEqual([]);
    expect(after).toBe(1);
    expect(cleaned).toBe(true);
    expect(f.posted).toHaveLength(0);
  });

  it('reports a throwing step instead of throwing', () => {
    const f = fakeEnv();
    function* gen(): Generator<PrepareStep, void> {
      yield;
      throw new Error('boom');
    }
    const errors: unknown[] = [];
    runTask(
      gen(),
      f.env,
      8,
      () => {},
      (e) => errors.push(e),
    );
    f.posted.shift()?.();
    expect(errors).toHaveLength(1);
  });

  it('drain runs to the end', () => {
    function* gen(): Generator<PrepareStep, number> {
      yield;
      yield 'wait';
      return 7;
    }
    expect(drain(gen())).toBe(7);
  });
});
