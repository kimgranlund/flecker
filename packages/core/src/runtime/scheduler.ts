import type { PrepareStep } from '../backend/types.js';

/** What the scheduler needs from its environment; injectable for tests. */
export interface SchedulerEnv {
  now(): number;
  /** Run `cb` in a new task soon. Not rAF, so hidden tabs still make progress. */
  post(cb: () => void): void;
  /** Run `cb` after a short delay, while the GPU is busy compiling. */
  later(cb: () => void): void;
}

/** A running task. */
export interface TaskHandle {
  /** Stop the task; its generator's `finally` blocks release partial work. */
  cancel(): void;
}

let channel: MessageChannel | null = null;
const queue: (() => void)[] = [];

/** The browser environment: `MessageChannel` tasks and a 4 ms timer. */
export const browserEnv: SchedulerEnv = {
  now: () => performance.now(),
  post(cb) {
    if (typeof MessageChannel !== 'function') {
      setTimeout(cb, 0);
      return;
    }
    if (!channel) {
      channel = new MessageChannel();
      channel.port1.onmessage = () => queue.shift()?.();
    }
    queue.push(cb);
    channel.port2.postMessage(null);
  },
  later: (cb) => setTimeout(cb, 4),
};

/**
 * Run a staged task within a time budget per macrotask (scheduler spec, NFR-004). Steps run
 * until `budgetMs` is spent, then the task yields to the event loop; a `'wait'` step waits on
 * a timer. Exceptions end the task and go to `onError`.
 *
 * @example
 * ```ts
 * const task = runTask(backend.prepare(ir, raw, opts), browserEnv, 8, (r) => start(r), report);
 * ```
 */
export function runTask<R>(
  steps: Generator<PrepareStep, R>,
  env: SchedulerEnv,
  budgetMs: number,
  done: (result: R) => void,
  onError: (err: unknown) => void,
): TaskHandle {
  let over = false;
  let running = false;
  const stop = () => {
    try {
      steps.return(undefined as R);
    } catch (err) {
      onError(err);
    }
  };
  const tick = () => {
    if (over) return;
    running = true;
    const start = env.now();
    try {
      for (;;) {
        const r = steps.next();
        // Cancelled from inside the step (a host listener): end the generator here.
        if (over) {
          if (!r.done) stop();
          return;
        }
        if (r.done) {
          over = true;
          done(r.value);
          return;
        }
        if (r.value === 'wait') {
          env.later(tick);
          return;
        }
        if (env.now() - start >= budgetMs) {
          env.post(tick);
          return;
        }
      }
    } catch (err) {
      over = true;
      onError(err);
    } finally {
      running = false;
    }
  };
  // The first step runs in a new task, so a task started from inside another task's step
  // (a listener calling setScene) begins only after that step has finished.
  env.post(tick);
  return {
    cancel() {
      if (over) return;
      over = true;
      // A generator can't be returned while it runs; the tick loop does it after the step.
      if (!running) stop();
    },
  };
}

/** Run a staged task to the end now (sync swaps, context restore). */
export function drain<R>(steps: Generator<PrepareStep, R>): R {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
