import { expect, type Page, test } from '@playwright/test';
import { log, open, player, ready, waitFrames } from './helpers.js';

// Reference-scene parity checks 6 and 9 (docs/04-plans/reference-scene-plan.md). Check 10
// (frame rate) is in e2e/m5-perf.spec.ts on the real GPU.

async function mountReference(page: Page, options: Record<string, unknown> = {}): Promise<void> {
  await page.evaluate(async (o) => {
    // A URL the test server serves, not a module path TypeScript resolves.
    const url = '/scenes/reference-hero.ts';
    const { default: scene } = await import(url);
    (window as unknown as { mountScene: (s: unknown, o: unknown) => void }).mountScene(scene, o);
  }, options);
}

const draws = (page: Page) =>
  page.evaluate(() => (window as unknown as { __stats: { draws: number } }).__stats.draws);

test.describe('M5 reference parity', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('6: sparks drift outward from where they are born', async ({ page }) => {
    await mountReference(page, { reveal: false, capture: true, tier: 'high' });
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    // Same scene time with and without drift: the difference is each spark's drift.
    const at = async (distance: number) =>
      player<number[]>(
        page,
        `(p.pause(), p.params.set('particles.sparks.position.1.distance', ${distance}), p.seek(2), Array.from(p.capture('sparks')))`,
      );
    const born = await at(0);
    const drifted = await at(1.4);
    expect(born.length).toBe(4000 * 3);
    let outward = 0;
    let moved = 0;
    for (let i = 0; i < born.length; i += 3) {
      const [x, y, z] = [born[i] ?? 0, born[i + 1] ?? 0, born[i + 2] ?? 0];
      const d = [(drifted[i] ?? 0) - x, (drifted[i + 1] ?? 0) - y, (drifted[i + 2] ?? 0) - z];
      if (Math.hypot(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0) < 0.01) continue; // just born
      moved++;
      if ((d[0] ?? 0) * x + (d[1] ?? 0) * y + (d[2] ?? 0) * z > 0) outward++;
    }
    expect(moved).toBeGreaterThan(3900);
    expect(outward / moved).toBeGreaterThan(0.99);
  });

  test('6: sparks dodge the pointer; far ones stay put', async ({ page }, info) => {
    test.skip(info.project.name === 'webkit-iphone', 'touch devices have no hover pointer');
    await mountReference(page, { reveal: false, capture: true, tier: 'high' });
    await ready(page);
    // Sweep through the centre along y = 0 (the fixture canvas is 300×200 at the page origin).
    for (let i = 0; i <= 20; i++) {
      await page.mouse.move(50 + i * 10, 100);
      await waitFrames(page, 1);
    }
    const [near, far] = await player<[number, number]>(
      page,
      `(() => {
        p.pause();
        const w = p.capture('sparks'), s = p.capture('sparks', 'screen');
        let near = 0, far = 0;
        for (let i = 0; i < w.length / 3; i++) {
          const d = Math.hypot(s[i * 3] - w[i * 3], s[i * 3 + 1] - w[i * 3 + 1]);
          if (Math.abs(w[i * 3 + 1]) < 10 && Math.abs(w[i * 3]) < 90) { if (d > 0.5) near++; }
          else if (Math.abs(w[i * 3 + 1]) > 80) far = Math.max(far, d);
        }
        return [near, far];
      })()`,
    );
    expect(near).toBeGreaterThan(10);
    expect(far).toBeLessThan(0.5);
  });

  test('9: off-screen draws nothing, and drawing resumes in view', async ({ page }) => {
    await mountReference(page, { reveal: false, tier: 'high' });
    await ready(page);
    await waitFrames(page, 3);
    await page.evaluate(() => {
      document.body.style.height = '4000px';
      window.scrollTo(0, 3000);
    });
    await page.waitForTimeout(300); // the IntersectionObserver reports asynchronously
    const before = await draws(page);
    await page.waitForTimeout(500);
    expect(await draws(page)).toBe(before);
    await page.evaluate(() => window.scrollTo(0, 0));
    await waitFrames(page, 3);
    expect(await draws(page)).toBeGreaterThan(before);
  });

  test('9: reduced motion shows a static post-intro frame', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mountReference(page, { reveal: false, capture: true, tier: 'high' });
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    const a = await player<number[]>(page, `Array.from(p.capture('main'))`);
    const time = await player<number>(page, 'p.clock.elapsed');
    const before = await draws(page);
    await page.waitForTimeout(500);
    expect(await draws(page)).toBe(before);
    const b = await player<number[]>(page, `Array.from(p.capture('main'))`);
    expect(b).toEqual(a);
    // Frozen at the end of the last phase: the intro (delay 3 s + 0.75 s) has run.
    expect(time).toBeGreaterThanOrEqual(3.75);
    expect(await player<number>(page, "p.clock.phases['main.intro']")).toBe(1);
  });
});
