import { expect, type Page, test } from '@playwright/test';
import { log, mountScene, open, player, ready, waitFrames } from './helpers.js';

// FR-093: `player.poster(t)` renders one frame off screen and returns a PNG. A spinning
// sphere changes with time, so the poster must show the frame at `t`, not the live one.

const SCENE = `const std = window.std; const { shape, sphere, rotate, scale, flatPoint } = std;
  return pp.defineScene({ name: 'test/poster',
    particles: { main: pp.particles({ count: 3000,
      position: pp.pipe(shape(sphere()), rotate({ x: 0.4, spin: 0.8 }), scale(0.35, { of: 'minSide' })) }) },
    passes: [pp.draw('main', flatPoint({ size: 3 }))],
  });`;

type W = Window & { posters: Record<string, Blob | null> };

/** Make a poster in the page and keep the Blob there under `key`; returns its size and type. */
async function poster(page: Page, key: string, args: string) {
  return page.evaluate(
    async ([k, a]) => {
      const w = window as unknown as W & {
        player: { poster(...x: unknown[]): Promise<Blob | null> };
      };
      w.posters ??= {};
      const b = await w.player.poster(...(JSON.parse(a) as unknown[]));
      w.posters[k] = b;
      if (!b) return null;
      const bmp = await createImageBitmap(b);
      return { type: b.type, width: bmp.width, height: bmp.height };
    },
    [key, args] as const,
  );
}

/**
 * Mean absolute difference (0–255) between two images drawn at the canvas's CSS size over
 * the page colour. Each is a stored poster key or a PNG data URL.
 */
async function diff(page: Page, a: string, b: string): Promise<number> {
  return page.evaluate(
    async ([x, y]) => {
      const w = window as unknown as W;
      const canvas = document.querySelector('canvas') as HTMLCanvasElement;
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      // The screenshot shows the canvas over the page, which is white where nothing paints.
      const css = getComputedStyle(document.body).backgroundColor;
      const bg = css === 'rgba(0, 0, 0, 0)' || css === 'transparent' ? '#fff' : css;
      const load = async (s: string) =>
        createImageBitmap(
          s.startsWith('data:') ? await (await fetch(s)).blob() : (w.posters[s] as Blob),
        );
      const draw = async (s: string) => {
        const c = new OffscreenCanvas(cw, ch);
        const g = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
        g.fillStyle = bg;
        g.fillRect(0, 0, cw, ch);
        g.drawImage(await load(s), 0, 0, cw, ch);
        return g.getImageData(0, 0, cw, ch).data;
      };
      const [p, q] = [await draw(x), await draw(y)];
      let sum = 0;
      for (let i = 0; i < p.length; i += 4)
        for (let j = 0; j < 3; j++) sum += Math.abs((p[i + j] as number) - (q[i + j] as number));
      return sum / ((p.length / 4) * 3);
    },
    [a, b] as const,
  );
}

async function shot(page: Page): Promise<string> {
  const png = await page.locator('canvas').screenshot();
  return `data:image/png;base64,${png.toString('base64')}`;
}

async function start(page: Page, tier = 'high'): Promise<void> {
  await open(page);
  await mountScene(page, SCENE, { reveal: false, tier });
  await ready(page);
}

for (const tier of ['high', 'low']) {
  // high draws in linear colour and presents (ADR-0007); low draws straight to the screen.
  test(`poster(t) is the frame the canvas shows at t, and leaves the canvas as it was, ${tier} (FR-093)`, async ({
    page,
  }) => {
    await start(page, tier);
    await player(page, 'p.pause()');
    // Count from before the seek: a paused player draws once, maybe before a wait could start.
    const frames = (await log(page)).frames;
    await player(page, 'p.seek(3)');
    await page.waitForFunction(
      (n) => (window as unknown as { log: { frames: number } }).log.frames > n,
      frames,
    );
    const before = await shot(page);
    const info = await poster(page, 'at3', '[3]');
    const size = await page.evaluate(() => {
      const c = document.querySelector('canvas') as HTMLCanvasElement;
      return { width: c.width, height: c.height };
    });
    expect(info).toEqual({ type: 'image/png', ...size });
    // Equal frames measure 0–0.03, except where the screenshot was scaled: a capped DPR (low
    // tier, WebKit at DPR 2) shows the buffer upscaled, and scaling it back blurs edges (2.0).
    // Different times measure about 13.
    expect(await diff(page, 'at3', before)).toBeLessThan(3);
    // The canvas redraws once at the time it had: still t = 3.
    expect(await player<number>(page, 'p.clock.elapsed')).toBe(3);
    expect(await diff(page, await shot(page), before)).toBeLessThan(1);
    // Another time is another picture; the same time is the same picture.
    await poster(page, 'at0', '[0]');
    expect(await diff(page, 'at0', 'at3')).toBeGreaterThan(8);
    await poster(page, 'again', '[3]');
    expect(await diff(page, 'again', 'at3')).toBe(0);
    expect((await log(page)).errors).toEqual([]);
  });
}

test('poster takes a size in CSS px and a pixel ratio (FR-093)', async ({ page }) => {
  await start(page);
  const info = await poster(page, 'og', JSON.stringify([1, { width: 320, height: 200, dpr: 2 }]));
  expect(info).toEqual({ type: 'image/png', width: 640, height: 400 });
  // A bad size is an error event and null, never a throw (NFR-040).
  expect(await poster(page, 'bad', JSON.stringify([1, { width: -1 }]))).toBeNull();
  expect((await log(page)).errors.map((e) => e.path)).toEqual(['poster']);
});

test('a running player keeps playing through a poster (FR-093)', async ({ page }) => {
  await start(page);
  const t0 = await player<number>(page, 'p.clock.elapsed');
  await poster(page, 'live', '[10]');
  await waitFrames(page, 5);
  const t1 = await player<number>(page, 'p.clock.elapsed');
  expect(t1).toBeGreaterThan(t0);
  expect(t1).toBeLessThan(t0 + 5);
  expect(await player<string>(page, 'p.state')).toBe('running');
  expect((await log(page)).errors).toEqual([]);
});

test('poster resolves null after destroy (FR-093)', async ({ page }) => {
  await start(page);
  await player(page, 'p.destroy()');
  expect(await poster(page, 'gone', '[1]')).toBeNull();
});
