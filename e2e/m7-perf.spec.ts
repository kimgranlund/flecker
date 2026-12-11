import { expect, test } from '@playwright/test';

// FR-100 on the real GPU (`chromium-gpu`): stepping the gallery through every scene holds no
// frame over 50 ms, including the first frames of each new scene (FR-062). Tagged @perf: one
// worker, after the rest.
test.describe('M7 gallery swap timing @perf', () => {
  test('stepping through every gallery scene drops no frame over 50 ms (FR-100)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'chromium-gpu', 'frame gaps need the real GPU');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/examples/m7/?tier=high#galaxy');
    await expect(page.locator('#log')).toContainText('ready at');
    await page.waitForTimeout(1500); // past the reveal
    await page.evaluate(() => {
      const w = window as unknown as {
        player: { on(e: string, cb: () => void): () => void };
        __at: number[];
      };
      w.__at = [];
      w.player.on('frame', () => w.__at.push(performance.now()));
    });
    for (const [id, name] of [
      ['currents', 'showcase/currents'],
      ['tide', 'showcase/tide'],
      ['attractor', 'showcase/attractor'],
      ['wordmark', 'showcase/wordmark'],
      ['portrait', 'showcase/portrait'],
      ['dandelion', 'showcase/dandelion'],
      ['seashell', 'showcase/seashell'],
      ['reference-hero', 'reference/hero'],
      ['tint-sphere', 'demo/tint-sphere'],
      ['galaxy', 'showcase/galaxy'],
    ] as const) {
      await page.evaluate((h) => {
        location.hash = h;
      }, id);
      await expect(page.locator('#log')).toContainText(`swapped to ${name}`);
      await page.waitForTimeout(1000); // the first frames draw the new programs for real
    }
    const out = await page.evaluate(() => {
      const at = (window as unknown as { __at: number[] }).__at;
      const gaps = at.slice(1).map((t, i) => t - (at[i] as number));
      return { frames: at.length, maxGap: Math.max(...gaps) };
    });
    info.annotations.push({ type: 'perf', description: JSON.stringify(out) });
    console.log(JSON.stringify(out));
    expect(errors).toEqual([]);
    expect(out.frames).toBeGreaterThan(60);
    expect(out.maxGap).toBeLessThanOrEqual(50);
  });
});
