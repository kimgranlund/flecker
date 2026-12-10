// Profile the reference scene on this machine's GPU (M5: ADR-0007, Q-012, ADR-0015).
// Usage: node tools/profile.mjs [--quick] [--only <text in a config name>]
//
// Runs Chromium on the real GPU with EXT_disjoint_timer_query_webgl2, sizes the canvas to
// the viewport, and reports per-frame JS time, GPU time and frame interval for a set of
// configurations: laptop and phone viewports, CPU throttling through the DevTools protocol,
// tiers, the linear present path against per-draw encoding, and scene variants that drop a
// pass. The GPU itself can't be throttled: GPU numbers are this machine's, so read them as
// shares of the frame and compare variants, not as a mid-laptop or mid-phone result.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const quick = process.argv.includes('--quick');
const onlyAt = process.argv.indexOf('--only');
const only = onlyAt > 0 ? process.argv[onlyAt + 1] : undefined;
const PORT = 4179;
const root = new URL('..', import.meta.url);
const perfScript = readFileSync(new URL('e2e/perf.js', root), 'utf8');
const NO_FLOAT = `(() => {
  const get = WebGL2RenderingContext.prototype.getExtension;
  WebGL2RenderingContext.prototype.getExtension = function (name) {
    return /color_buffer_(half_)?float|texture_float_linear/.test(name) ? null : get.call(this, name);
  };
})();`;

const LAPTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};

// Scene variants: which passes and sets to keep from the reference scene.
const VARIANTS = {
  full: 'scene',
  'no-density': `pp.defineScene({ ...scene, passes: scene.passes.filter((p) => p.name !== 'std/density') })`,
  'no-sparks': `pp.defineScene({ ...scene, particles: { main: scene.particles.main }, passes: scene.passes.filter((p) => p.set !== 'sparks') })`,
  // Q-012: what one more evaluation of main's pipe costs. A 16² density target rasterises
  // almost nothing, so the delta against no-density is mostly the vertex work; a second
  // main draw adds a pipe evaluation plus its rasterisation.
  'density-16': `pp.defineScene({ ...scene, passes: scene.passes.map((p) => p.name === 'std/density' ? pp.density('main', { size: 16, contribution: 0.07 }) : p) })`,
  'density-64': `pp.defineScene({ ...scene, passes: scene.passes.map((p) => p.name === 'std/density' ? pp.density('main', { size: 64, contribution: 0.07 }) : p) })`,
  'density-256': `pp.defineScene({ ...scene, passes: scene.passes.map((p) => p.name === 'std/density' ? pp.density('main', { size: 256, contribution: 0.07 }) : p) })`,
  // A second main draw at a sub-pixel point size: almost only vertex work (the pipe).
  'main-twice-tiny': `pp.defineScene({ ...scene, passes: [...scene.passes, pp.draw('main', std.depthPoint({ size: 0.01, alpha: 0 }))] })`,
  'main-twice': `pp.defineScene({ ...scene, passes: [...scene.passes, scene.passes[scene.passes.length - 1]] })`,
};

const CONFIGS = [
  { name: 'laptop high, unthrottled', device: LAPTOP, tier: 'high', cpu: 1 },
  { name: 'laptop high, CPU 4×', device: LAPTOP, tier: 'high', cpu: 4 },
  {
    name: 'laptop high, CPU 4×, per-draw encode',
    device: LAPTOP,
    tier: 'high',
    cpu: 4,
    init: NO_FLOAT,
  },
  { name: 'laptop high, no density', device: LAPTOP, tier: 'high', cpu: 4, variant: 'no-density' },
  { name: 'laptop high, no sparks', device: LAPTOP, tier: 'high', cpu: 4, variant: 'no-sparks' },
  { name: 'laptop high, 16² density', device: LAPTOP, tier: 'high', cpu: 4, variant: 'density-16' },
  {
    name: 'laptop high, main drawn twice',
    device: LAPTOP,
    tier: 'high',
    cpu: 4,
    variant: 'main-twice',
  },
  {
    name: 'laptop high, main again, vertex only',
    device: LAPTOP,
    tier: 'high',
    cpu: 4,
    variant: 'main-twice-tiny',
  },
  { name: 'laptop medium, CPU 4×', device: LAPTOP, tier: 'medium', cpu: 4 },
  { name: 'laptop low, CPU 4×', device: LAPTOP, tier: 'low', cpu: 4 },
  // Q-012: one more evaluation of main's pipe, interleaved with the plain scene.
  ...[1, 2, 3].flatMap((i) => [
    { name: `pipe A/B ${i}: laptop scene`, device: LAPTOP, tier: 'high', cpu: 1 },
    {
      name: `pipe A/B ${i}: laptop + vertex-only main`,
      device: LAPTOP,
      tier: 'high',
      cpu: 1,
      variant: 'main-twice-tiny',
    },
    { name: `pipe A/B ${i}: phone scene`, device: PHONE, tier: 'medium', cpu: 1 },
    {
      name: `pipe A/B ${i}: phone + vertex-only main`,
      device: PHONE,
      tier: 'medium',
      cpu: 1,
      variant: 'main-twice-tiny',
    },
  ]),
  // ADR-0007: present path against per-draw encode, interleaved, on the no-density scene so
  // NO_FLOAT changes only the colour path (it also turns density targets into RGBA8).
  ...[1, 2, 3].flatMap((i) => [
    {
      name: `present A/B ${i}: laptop linear`,
      device: LAPTOP,
      tier: 'high',
      cpu: 1,
      variant: 'no-density',
    },
    {
      name: `present A/B ${i}: laptop per-draw`,
      device: LAPTOP,
      tier: 'high',
      cpu: 1,
      variant: 'no-density',
      init: NO_FLOAT,
    },
    {
      name: `present A/B ${i}: phone linear`,
      device: PHONE,
      tier: 'medium',
      cpu: 1,
      variant: 'no-density',
    },
    {
      name: `present A/B ${i}: phone per-draw`,
      device: PHONE,
      tier: 'medium',
      cpu: 1,
      variant: 'no-density',
      init: NO_FLOAT,
    },
  ]),
  { name: 'laptop high, pointer idle', device: LAPTOP, tier: 'high', cpu: 4, idle: true },
  { name: 'phone medium, CPU 6×', device: PHONE, tier: 'medium', cpu: 6 },
  {
    name: 'phone medium, CPU 6×, per-draw encode',
    device: PHONE,
    tier: 'medium',
    cpu: 6,
    init: NO_FLOAT,
  },
  {
    name: 'phone medium, CPU 6×, no density',
    device: PHONE,
    tier: 'medium',
    cpu: 6,
    variant: 'no-density',
  },
  {
    name: 'phone medium, CPU 6×, density 64²',
    device: PHONE,
    tier: 'medium',
    cpu: 6,
    variant: 'density-64',
  },
  {
    name: 'phone medium, CPU 6×, density 256²',
    device: PHONE,
    tier: 'medium',
    cpu: 6,
    variant: 'density-256',
  },
  {
    name: 'laptop high, density 256',
    device: LAPTOP,
    tier: 'high',
    cpu: 4,
    variant: 'density-256',
  },
  { name: 'phone low, CPU 6×', device: PHONE, tier: 'low', cpu: 6 },
  { name: 'phone probed tier, CPU 6×, adaptive', device: PHONE, cpu: 6, adaptive: true },
];

const pct = (xs, q) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : Number.NaN;
};
const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '–');

async function waitServer() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/e2e/fixtures/index.html`);
      if (r.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

async function run(browser, cfg) {
  const context = await browser.newContext(cfg.device);
  const page = await context.newPage();
  await page.addInitScript({ content: perfScript });
  if (cfg.init) await page.addInitScript({ content: cfg.init });
  await page.goto(`http://127.0.0.1:${PORT}/e2e/fixtures/index.html`);
  await page.waitForFunction(() => window.__loaded === true);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cfg.cpu });
  const options = { reveal: false, ...(cfg.tier ? { tier: cfg.tier } : {}) };
  if (cfg.adaptive) options.adaptive = true;
  await page.evaluate(
    async ([variant, o]) => {
      // A phone layout viewport (the fixture has no viewport meta).
      const meta = document.createElement('meta');
      meta.name = 'viewport';
      meta.content = 'width=device-width, initial-scale=1';
      document.head.append(meta);
      const stage = document.getElementById('stage');
      stage.style.width = '100vw';
      stage.style.height = '100vh';
      const url = '/scenes/reference-hero.ts';
      const { default: scene } = await import(url);
      const pp = window.pp;
      const built = new Function('pp', 'std', 'scene', `return ${variant};`)(pp, window.std, scene);
      window.mountScene(built, o);
    },
    [VARIANTS[cfg.variant ?? 'full'], options],
  );
  const t0 = Date.now();
  await page.waitForFunction(() => window.log.ready.length === 1, null, { timeout: 60_000 });
  const readyMs = Date.now() - t0;
  const box = (await page.locator('canvas').boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 300,
    height: 200,
  };
  const sweep = async (ms) => {
    const end = Date.now() + ms;
    for (let i = 0; Date.now() < end; i++) {
      if (!cfg.idle) {
        const t = i / 20;
        await page.mouse.move(
          box.x + box.width * (0.5 + 0.3 * Math.cos(t)),
          box.y + box.height * (0.5 + 0.3 * Math.sin(t * 1.3)),
        );
      }
      await page.waitForTimeout(16);
    }
  };
  // Past the intro (3.75 s of scene time ≈ 11 s wall at 0.34×, minus the 4 s start offset).
  await sweep(quick ? 1500 : 4000);
  await page.evaluate(() => {
    window.__intervals = [];
    let last = 0;
    window.player.on('frame', () => {
      const now = performance.now();
      if (last) window.__intervals.push(now - last);
      last = now;
    });
    window.__perf.start(document.querySelector('canvas'));
  });
  await sweep(quick ? 2000 : 5000);
  const r = await page.evaluate(() => {
    window.__perf.stop();
    window.__perf.poll();
    const c = document.querySelector('canvas');
    return {
      js: window.__perf.js,
      gpu: window.__perf.gpu,
      timer: window.__perf.gpuTimer,
      intervals: window.__intervals,
      tiers: window.log.tiers,
      errors: window.log.errors,
      buffer: `${c.width}×${c.height}`,
      awake: window.player.awake,
    };
  });
  await context.close();
  return {
    name: cfg.name,
    buffer: r.buffer,
    tiers: r.tiers.join('→'),
    readyMs,
    jsMed: pct(r.js, 0.5),
    jsP95: pct(r.js, 0.95),
    gpuMed: pct(r.gpu, 0.5),
    gpuP95: pct(r.gpu, 0.95),
    frameMed: pct(r.intervals, 0.5),
    frameP95: pct(r.intervals, 0.95),
    fps: r.intervals.length
      ? 1000 / (r.intervals.reduce((a, b) => a + b, 0) / r.intervals.length)
      : 0,
    timer: r.timer,
    errors: r.errors,
    awake: JSON.stringify(r.awake),
  };
}

const server = spawn(
  process.execPath,
  [new URL('serve.mjs', import.meta.url).pathname, String(PORT)],
  {
    stdio: 'ignore',
  },
);
try {
  await waitServer();
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--enable-webgl-developer-extensions',
      ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
    ],
  });
  const renderer = await (async () => {
    const p = await browser.newPage();
    const r = await p.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const d = gl.getExtension('WEBGL_debug_renderer_info');
      return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown';
    });
    await p.close();
    return r;
  })();
  console.log(`Renderer: ${renderer}\n`);
  console.log(
    '| Config | Buffer | Tier | Ready ms | JS med/p95 ms | GPU med/p95 ms | Frame med/p95 ms | fps | Errors |',
  );
  console.log('|---|---|---|---|---|---|---|---|---|');
  for (const cfg of CONFIGS.filter((c) => !only || c.name.includes(only))) {
    const r = await run(browser, cfg);
    console.log(
      `| ${r.name} | ${r.buffer} | ${r.tiers} | ${r.readyMs} | ${f(r.jsMed)} / ${f(r.jsP95)} | ${r.timer ? `${f(r.gpuMed)} / ${f(r.gpuP95)}` : 'no timer'} | ${f(r.frameMed, 1)} / ${f(r.frameP95, 1)} | ${f(r.fps, 1)} | ${r.errors.length ? JSON.stringify(r.errors) : 0} |`,
    );
  }
  await browser.close();
} finally {
  server.kill();
}
