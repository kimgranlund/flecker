import { expect, type Page, test } from '@playwright/test';
import { log, mountScene, open, ready } from './helpers.js';

// FR-101: particles sampled from text. The fixture page loads Paper Mono Bold (as the gallery
// does) and the test rasterises the word itself, so a fallback font or a flipped axis fails.

const FONT = '700 {px} "Paper Mono"';
const PX = 60;

async function openWithFont(page: Page): Promise<void> {
  await open(page);
  await page.evaluate(async () => {
    const face = new FontFace('Paper Mono', 'url(/examples/m7/fonts/PaperMono-Bold.woff2)', {
      weight: '700',
    });
    document.fonts.add(face);
    await face.load();
  });
}

/** Mount `word` as the first slot, held still (no breathing), and capture world positions. */
async function capture(page: Page, word: string, seed = 1): Promise<number[]> {
  await mountScene(
    page,
    `const { text, textPoints, flatPoint } = std;
     const w = { text: ${JSON.stringify(word)}, font: ${JSON.stringify(FONT)}, px: ${PX}, jitter: 0 };
     return pp.defineScene({ seed: ${seed},
       particles: { main: pp.particles({ count: 3000,
         attributes: { textA: textPoints({ ...w, pair: 0 }), textB: textPoints({ ...w, pair: 1 }) },
         position: pp.pipe(text({ hold: 100, breathe: 0 })) }) },
       passes: [pp.draw('main', flatPoint())],
     });`,
    { reveal: false, capture: true },
  );
  await ready(page);
  expect((await log(page)).errors).toEqual([]);
  return (await page.evaluate(`(() => {
    const p = window.player; p.pause(); p.seek(0);
    return Array.from(p.capture('main'));
  })()`)) as number[];
}

test('std/textPoints puts every particle on the ink of the word in the loaded font (FR-101)', async ({
  page,
}) => {
  await openWithFont(page);
  const pos = await capture(page, 'ORBIT');
  // Rasterise the same word here and map each point back to a pixel: em from the ink's
  // vertical middle, y up, to canvas px, y down.
  const hits = (await page.evaluate(
    ([pts, px]) => {
      const c = document.createElement('canvas');
      const g = c.getContext('2d') as CanvasRenderingContext2D;
      g.font = `700 ${px}px "Paper Mono"`;
      c.width = Math.ceil(g.measureText('ORBIT').width + px * 0.2);
      c.height = Math.ceil(px * 1.6);
      g.font = `700 ${px}px "Paper Mono"`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('ORBIT', c.width / 2, c.height / 2);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let minY = c.height;
      let maxY = 0;
      for (let y = 0; y < c.height; y++)
        for (let x = 0; x < c.width; x++)
          if ((d[(y * c.width + x) * 4 + 3] as number) >= 128) {
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
      const cy = (minY + maxY + 1) / 2;
      let on = 0;
      let within1 = 0;
      const n = pts.length / 3;
      for (let i = 0; i < n; i++) {
        const x = Math.floor((pts[i * 3] as number) * px + c.width / 2);
        const y = Math.floor(cy - (pts[i * 3 + 1] as number) * px);
        if ((d[(y * c.width + x) * 4 + 3] as number) >= 128) on++;
        let near = false;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if ((d[((y + dy) * c.width + x + dx) * 4 + 3] as number) >= 128) near = true;
        if (near) within1++;
      }
      // Another font draws the word differently: the points must not fit it as well.
      g.clearRect(0, 0, c.width, c.height);
      g.font = `700 ${px}px serif`;
      g.fillText('ORBIT', c.width / 2, c.height / 2);
      const e = g.getImageData(0, 0, c.width, c.height).data;
      let onOther = 0;
      for (let i = 0; i < n; i++) {
        const x = Math.floor((pts[i * 3] as number) * px + c.width / 2);
        const y = Math.floor(cy - (pts[i * 3 + 1] as number) * px);
        if ((e[(y * c.width + x) * 4 + 3] as number) >= 128) onOther++;
      }
      return { on: on / n, within1: within1 / n, onOther: onOther / n };
    },
    [pos, PX] as const,
  )) as { on: number; within1: number; onOther: number };
  // Every point is on ink or at its edge: OffscreenCanvas (the generator) and a DOM canvas
  // (here) antialias edges a little differently in Chromium and Firefox (97 % exact there).
  expect(hits.within1).toBe(1);
  expect(hits.on).toBeGreaterThan(0.95);
  // Another font's ink takes under half the points (45–48 %), so the font is the one loaded.
  expect(hits.onOther).toBeLessThan(0.6);
});

test('the same text, font and seed give the same points across loads (FR-101)', async ({
  page,
}) => {
  await openWithFont(page);
  const a = await capture(page, 'BLOOM', 5);
  await openWithFont(page);
  const b = await capture(page, 'BLOOM', 5);
  expect(b).toEqual(a);
  await openWithFont(page);
  const c = await capture(page, 'BLOOM', 6);
  expect(c).not.toEqual(a);
});

test('Wordmark: the gallery loads the font, and the words control rebuilds the text (FR-100)', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/examples/m7/?tier=low#wordmark');
  await expect(page.locator('#log')).toContainText('ready at');
  await expect(page.locator('#title')).toHaveText('Wordmark');
  expect(await page.evaluate(() => document.fonts.check('700 16px "Paper Mono"'))).toBe(true);
  const words = page.locator('#c-particles-letters-attributes-textA-text');
  await expect(words).toHaveValue('DRIFT SWARM BLOOM ORBIT');
  if (!(await page.locator('#panel').evaluate((d: HTMLDetailsElement) => d.open)))
    await page.locator('#panel summary').click();
  await words.fill('WAVE FORM');
  await words.press('Enter');
  await words.blur();
  const get = (p: string) =>
    page.evaluate(
      (path) =>
        (
          window as unknown as { player: { params: { get(p: string): unknown } } }
        ).player.params.get(path),
      p,
    );
  await expect.poll(() => get('particles.letters.attributes.textB.text')).toBe('WAVE FORM');
  await expect(page.locator('#log')).not.toContainText('error');
  expect(errors).toEqual([]);
});
