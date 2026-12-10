import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

const instrument = readFileSync(new URL('./instrument.js', import.meta.url), 'utf8');

export interface Log {
  ready: number[];
  errors: { path: string; message: string }[];
  warnings: { path: string; message: string }[];
  tiers: string[];
  frames: number;
  lost: number;
  restored: number;
  readyAt: number;
}

/** Open the fixture page with GL, listener and observer counters installed. */
export async function open(page: Page, extraInit?: string): Promise<void> {
  await page.addInitScript({ content: instrument });
  if (extraInit) await page.addInitScript({ content: extraInit });
  await page.goto('/e2e/fixtures/index.html');
  await page.waitForFunction(() => (window as unknown as { __loaded?: boolean }).__loaded === true);
}

/** Mount a player on the fixture canvas; returns once the call has been made. */
export async function mount(
  page: Page,
  options: Record<string, unknown> = {},
  passes: string[] = ['gradient'],
  clock: Record<string, unknown> = {},
): Promise<void> {
  await page.evaluate(
    ([o, p, c]) => {
      (window as unknown as { mount: (...a: unknown[]) => void }).mount(o, p, c);
    },
    [options, passes, clock] as const,
  );
}

export function log(page: Page): Promise<Log> {
  return page.evaluate(() => (window as unknown as { log: Log }).log);
}

export function stats(page: Page): Promise<{
  live: number;
  draws: number;
  listeners: number;
  observers: number;
  compiles: number;
}> {
  return page.evaluate(() => ({
    ...(
      window as unknown as {
        __stats: {
          live: number;
          draws: number;
          listeners: number;
          observers: number;
          compiles: number;
        };
      }
    ).__stats,
  }));
}

/**
 * Mount a scene built in the page. `build` is the body of a function of `(pp, L)`, where
 * `L` is `examples/passes/layers.js`, returning the scene.
 */
export async function mountScene(
  page: Page,
  build: string,
  options: Record<string, unknown> = {},
): Promise<void> {
  await page.evaluate(
    ([body, o]) => {
      const w = window as unknown as {
        pp: unknown;
        layers: unknown;
        mountScene: (scene: unknown, o: unknown) => void;
      };
      const scene = new Function('pp', 'L', body)(w.pp, w.layers);
      w.mountScene(scene, o);
    },
    [build, options] as const,
  );
}

/** Wait until ready has fired. */
export async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as unknown as { log?: Log }).log?.ready.length === 1);
}

/**
 * Pixels at `points` (CSS px from the canvas centre, y up) from the next frame, read by the
 * `demo/probe` pass. `action` (an expression on `window.player` as `p`) runs after sampling is on.
 */
export async function sample(
  page: Page,
  points: [number, number][],
  action = 'p.seek(p.clock.elapsed)',
): Promise<number[][]> {
  await page.evaluate(`(() => {
    window.__samples = undefined;
    window.__sample = ${JSON.stringify(points)};
    const p = window.player;
    ${action};
  })()`);
  await page.waitForFunction(
    () => (window as unknown as { __samples?: number[][] }).__samples !== undefined,
  );
  return page.evaluate(() => {
    const w = window as unknown as { __sample?: unknown; __samples: number[][] };
    w.__sample = undefined;
    return w.__samples;
  });
}

/** Evaluate an expression on `window.player`. */
export function player<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate(`(() => { const p = window.player; return ${fn}; })()`) as Promise<T>;
}

export async function waitFrames(page: Page, n: number): Promise<void> {
  const start = (await log(page)).frames;
  await page.waitForFunction(
    (target) => (window as unknown as { log: Log }).log.frames >= target,
    start + n,
  );
}

/**
 * Read the centre pixel drawn by the next frame. `action` (an expression on `window.player`
 * as `p`) runs right after probing is switched on, so a paused player's single redraw is caught.
 */
export async function probePixel(page: Page, action = ''): Promise<number[]> {
  await page.evaluate(`(() => {
    window.__pixel = undefined;
    window.__probe = true;
    const p = window.player;
    ${action};
  })()`);
  await page.waitForFunction(
    () => (window as unknown as { __pixel?: number[] }).__pixel !== undefined,
  );
  return page.evaluate(() => {
    const w = window as unknown as { __probe: boolean; __pixel: number[] };
    w.__probe = false;
    return w.__pixel;
  });
}
