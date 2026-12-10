import { expect, type Page, test } from '@playwright/test';
import { log, mountScene, open, player, ready, stats, waitFrames } from './helpers.js';

// FR-023, ADR-0035: a backdrop's colours keyframed red → green over 5 s. Posters read the
// colour at fixed times; playing never recompiles.

const SCENE = `const { backdrop } = window.std;
  return pp.defineScene({ name: 'test/timeline',
    passes: [pp.screen(backdrop({ inner: '#ff0000', outer: '#ff0000' }))],
    timeline: {
      'passes.0.layers.0.inner': [[0, '#ff0000'], [5, '#00ff00']],
      'passes.0.layers.0.outer': [[0, '#ff0000'], [5, '#00ff00']],
    },
  });`;

/** The centre pixel of a poster at `t`, as sRGB bytes. */
async function centre(page: Page, t: number): Promise<number[]> {
  return page.evaluate(async (time) => {
    const w = window as unknown as { player: { poster(t: number): Promise<Blob | null> } };
    const blob = await w.player.poster(time);
    if (!blob) return [];
    const bmp = await createImageBitmap(blob);
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
    g.drawImage(bmp, 0, 0);
    return Array.from(g.getImageData(bmp.width >> 1, bmp.height >> 1, 1, 1).data);
  }, t);
}

for (const tier of ['high', 'low']) {
  test(`a colour keyframed over 5 s mixes in linear light, ${tier} (FR-023)`, async ({ page }) => {
    await open(page);
    await mountScene(page, SCENE, { reveal: false, tier });
    await ready(page);
    const near = (got: number[], want: number[]) => {
      for (const [i, v] of want.entries())
        expect(Math.abs((got[i] as number) - v)).toBeLessThanOrEqual(2);
    };
    near(await centre(page, 0), [255, 0, 0, 255]);
    near(await centre(page, 5), [0, 255, 0, 255]);
    near(await centre(page, 9), [0, 255, 0, 255]); // the last key holds
    // Halfway in linear light is 0.5 linear in each channel: 188 in sRGB, not 128.
    near(await centre(page, 2.5), [188, 188, 0, 255]);
    expect((await log(page)).errors).toEqual([]);
  });
}

test('playing a timeline never recompiles or sets params (FR-023, FR-061)', async ({ page }) => {
  await open(page);
  await mountScene(page, SCENE, { reveal: false });
  await ready(page);
  await page.evaluate(() => {
    const w = window as unknown as {
      player: { params: { subscribe(p: string, cb: () => void): void } };
      sets: number;
    };
    w.sets = 0;
    w.player.params.subscribe('passes.0.layers.0.inner', () => w.sets++);
  });
  const compiles = (await stats(page)).compiles;
  await waitFrames(page, 30);
  expect((await stats(page)).compiles).toBe(compiles);
  expect(await page.evaluate(() => (window as unknown as { sets: number }).sets)).toBe(0);
  // params.get keeps the value set, not the track's (ADR-0035).
  expect(await player<string>(page, 'p.params.get("passes.0.layers.0.inner")')).toBe('#ff0000');
});

test('a timeline survives the JSON round trip, and bad tracks are errors at their path (FR-023)', async ({
  page,
}) => {
  await open(page);
  // A JSON scene names std plugins: register them first.
  await page.evaluate(`(async () => {
    const { registerStd } = await import('/packages/std/dist/register.js');
    registerStd(pp.registry);
  })()`);
  await mountScene(
    page,
    `const s = (() => { ${SCENE} })();
     const json = JSON.parse(JSON.stringify(pp.sceneToJSON(s)));
     json.timeline['passes.0.layers.0.radius'] = [[0, 'big']];
     json.timeline['passes.0.layers.0.nope'] = [[0, 1]];
     const r = pp.loadScene(json);
     if (!r.ok) throw new Error(JSON.stringify(r.issues));
     return r.scene;`,
    { reveal: false },
  );
  await ready(page);
  expect((await log(page)).errors.map((e) => e.path).sort()).toEqual([
    'timeline.passes.0.layers.0.nope',
    'timeline.passes.0.layers.0.radius.0.1',
  ]);
  // The good tracks still run.
  const px = await centre(page, 5);
  expect(px.slice(0, 3)).toEqual([0, 255, 0]);
});
