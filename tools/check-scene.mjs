// Prove a gallery scene draws (ADR-0037, the particle-scene skill's step 6). Usage:
//   node tools/check-scene.mjs <id> [--tier high|medium|low] [--browsers chromium,firefox,webkit]
//                                   [--seconds 3]
// Opens the gallery (examples/m7/?tier=<tier>#<id>) in each browser on a server of its own,
// waits `seconds`, then reports errors (page errors, console errors, the gallery log's
// error and warn lines), the share of the stage lit (from an element screenshot, the scene
// alone), frame times and the quality tier. Fails on an error or a dark stage in any browser,
// and warns when the scene has no screen pass under its draws. The scene must be in the
// gallery (`SCENES` in examples/m7/index.html) with its JSON exported to examples/m7/<id>.json,
// because the gallery loads what a scene needs first (fonts, image maps, sources). Run
// `pnpm build` first. Headless Chromium draws with software GL, so its frame times are slow.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { chromium, firefox, webkit } from '@playwright/test';
import { litShare } from '../e2e/lit.ts';
import { additiveWarning, frameStats, MIN_LIT, passes } from './lib/check.mjs';

const ENGINES = { chromium, firefox, webkit };
let tier = 'high';
let browsers = Object.keys(ENGINES);
let seconds = 3;
let id;
for (const args = process.argv.slice(2); args.length; ) {
  const a = args.shift();
  if (a === '--tier') tier = args.shift();
  else if (a === '--browsers') browsers = args.shift().split(',');
  else if (a === '--seconds') seconds = Number(args.shift());
  else id = a;
}
const usage =
  'usage: node tools/check-scene.mjs <gallery id> [--tier high|medium|low] [--browsers chromium,firefox,webkit] [--seconds 3]';
if (!id || !['high', 'medium', 'low'].includes(tier) || !(seconds > 0)) {
  console.error(usage);
  process.exit(2);
}
const bad = browsers.filter((b) => !ENGINES[b]);
if (bad.length) {
  console.error(`unknown browser ${bad.join(', ')}; ${usage}`);
  process.exit(2);
}
const jsonFile = new URL(`../examples/m7/${id}.json`, import.meta.url);
if (!existsSync(jsonFile)) {
  console.error(
    `no examples/m7/${id}.json: export it (node tools/export-scene.mjs scenes/${id}.ts examples/m7/${id}.json) and add it to the gallery`,
  );
  process.exit(2);
}
const json = JSON.parse(readFileSync(jsonFile, 'utf8'));
const warning = additiveWarning(json);

// A server of its own, on a free port, so a running `tools/serve.mjs` is left alone.
const port = 41_000 + Math.floor(Math.random() * 2000);
const server = spawn(
  process.execPath,
  [new URL('serve.mjs', import.meta.url).pathname, String(port)],
  {
    stdio: 'ignore',
  },
);
const base = `http://127.0.0.1:${port}`;
for (let i = 0; ; i++) {
  try {
    if ((await fetch(`${base}/examples/m7/`)).ok) break;
  } catch {}
  if (i > 50) {
    server.kill();
    console.error(`the server on port ${port} did not start`);
    process.exit(2);
  }
  await new Promise((r) => setTimeout(r, 100));
}

const runs = [];
try {
  for (const name of browsers) {
    const browser = await ENGINES[name].launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console: ${m.text()}`);
      });
      await page.goto(`${base}/examples/m7/?tier=${tier}#${id}`);
      await page
        .locator('#log')
        .filter({ hasText: /ready at|failed/ })
        .waitFor({ timeout: 30_000 })
        .catch(() => errors.push('the gallery did not report ready within 30 s'));
      const shown = await page.evaluate(() => window.player?.params.toJSON().scene);
      if (shown !== json.name)
        errors.push(`the gallery shows ${shown}, not ${json.name}: is "${id}" in its SCENES?`);
      await page.evaluate(() => {
        window.__at = [];
        window.player?.on('frame', () => window.__at.push(performance.now()));
      });
      await page.waitForTimeout(seconds * 1000);
      // The scene alone: hide the gallery's nav and panel over the stage.
      await page.addStyleTag({ content: 'nav, #panel { visibility: hidden !important; }' });
      const lit = await litShare(page, await page.locator('#stage').screenshot());
      const frames = frameStats(await page.evaluate(() => window.__at));
      const log = (await page.locator('#log').textContent()) ?? '';
      for (const line of log.split('\n')) if (/error|warn/.test(line)) errors.push(`log: ${line}`);
      const shownTier = (await page.locator('#tierOut').textContent())?.replace('tier: ', '');
      runs.push({ name, errors, lit, frames, tier: shownTier });
    } finally {
      await browser.close();
    }
  }
} finally {
  server.kill();
}

const ms = (v) => (v === null ? '–' : `${v.toFixed(1)} ms`);
console.log(`${json.name} (#${id}, ?tier=${tier}, after ${seconds} s)`);
for (const r of runs) {
  console.log(
    `  ${passes(r) ? 'ok  ' : 'FAIL'} ${r.name.padEnd(8)} lit ${(r.lit * 100).toFixed(1)}%  frame ${ms(r.frames.medianMs)} median, ${ms(r.frames.maxMs)} max (${r.frames.frames} frames)  tier ${r.tier}`,
  );
  if (r.lit <= MIN_LIT)
    console.log(`       dark: ${(MIN_LIT * 100).toFixed(0)}% or less of the stage is lit`);
  for (const e of r.errors) console.log(`       ${e}`);
}
if (warning) console.log(`  warning: ${warning}`);
process.exit(runs.every(passes) ? 0 : 1);
