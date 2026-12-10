import { expect, test } from '@playwright/test';
import { log, mountScene, open, ready, waitFrames } from './helpers.js';

// FR-062 on the real GPU (`chromium-gpu`, 1440×900 at DPR 2): swapping in the 70k + 4k
// reference scene while another scene runs must not hold any frame over 50 ms, including
// the first frames that draw the new programs. Tagged @perf: one worker, after the rest.
test.describe('M6 background swap timing @perf', () => {
  // `low` draws to the canvas directly, so its programs warm in the off-screen RGBA8 target.
  for (const tier of ['high', 'low'] as const)
    test(`setScene to the reference scene drops no frame over 50 ms on ${tier} (FR-062)`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'chromium-gpu', 'frame gaps need the real GPU');
      await open(page);
      await page.evaluate(() => {
        const stage = document.getElementById('stage') as HTMLElement;
        stage.style.width = '100vw';
        stage.style.height = '100vh';
      });
      await mountScene(
        page,
        `const { shape, sphere, scale, flatPoint } = std;
       return pp.defineScene({
         particles: { main: pp.particles({ count: 20000, position: pp.pipe(shape(sphere()), scale(0.3, { of: 'minSide' })) }) },
         passes: [pp.draw('main', flatPoint())],
       });`,
        { reveal: false, tier },
      );
      await ready(page);
      await waitFrames(page, 30);
      const out = await page.evaluate(async () => {
        const w = window as unknown as {
          player: {
            on(e: string, cb: () => void): () => void;
            setScene(s: unknown): Promise<void>;
          };
        };
        const at: number[] = [];
        const off = w.player.on('frame', () => at.push(performance.now()));
        const url = '/scenes/reference-hero.ts';
        const { default: hero } = await import(url);
        const start = performance.now();
        await w.player.setScene(hero);
        const swapped = performance.now();
        // The first frames after the swap draw the new programs for real.
        await new Promise((r) => setTimeout(r, 1000));
        off();
        const gaps = at.slice(1).map((t, i) => t - (at[i] as number));
        const after = at.findIndex((t) => t >= swapped);
        return {
          prepareMs: swapped - start,
          frames: at.length,
          maxGap: Math.max(...gaps),
          maxGapAfterSwap: Math.max(...gaps.slice(Math.max(0, after - 1), after + 10)),
        };
      });
      info.annotations.push({ type: 'perf', description: JSON.stringify(out) });
      console.log(JSON.stringify(out));
      expect((await log(page)).errors).toEqual([]);
      expect(out.frames).toBeGreaterThan(30);
      expect(out.maxGap).toBeLessThanOrEqual(50);
    });
});
