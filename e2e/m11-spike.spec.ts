import { expect, test } from '@playwright/test';
import { mountScene, open, ready, waitFrames } from './helpers.js';

// M11 spike (task 2, ADR-0041): GPU time of one spring step for 70,000 particles, for the
// two force loops the CPU port compares (packages/std/test/spring-port.ts): trail points
// (the ADR's) and trail segments (the path integral). Runs only with PP_SPIKE=1; prints the
// numbers for docs/01-research/m11-spring-spike.md. Headless browsers here expose no GPU
// timer, so each frame is timed by wall clock: after the frame is submitted, a 1-pixel
// readPixels waits for the GPU to finish it. A scene with no force loop is the baseline.
test.skip(process.env.PP_SPIKE !== '1', 'spike measurement: PP_SPIKE=1');

const COUNT = 70_000;

// The spring's closed-form step and the sub-step loop, shared by both variants. `FORCE` is
// replaced by the variant's force loop. The trail is today's vec3 ring (x, y, strength); the
// heading comes from the point before, as task 3's vec4 would store it.
const OSC = /* glsl */ `
vec2 $fn(float x0, float v0, float eq, float w, float z, float h) {
  float y0 = x0 - eq;
  if (abs(z - 1.0) < 1e-3) {
    float e = exp(-w * h);
    float c = v0 + w * y0;
    return vec2(eq + e * (y0 + c * h), e * (v0 - w * h * c));
  }
  if (z < 1.0) {
    float sg = z * w;
    float wd = w * sqrt(1.0 - z * z);
    float e = exp(-sg * h);
    float co = cos(wd * h);
    float si = sin(wd * h);
    return vec2(eq + e * (y0 * co + (v0 + sg * y0) / wd * si), e * (v0 * co - (sg * v0 + w * w * y0) / wd * si));
  }
  float rt = sqrt(z * z - 1.0);
  float r1 = -w * (z - rt);
  float r2 = -w * (z + rt);
  float c2 = (v0 - r1 * y0) / (r2 - r1);
  float c1 = y0 - c2;
  float e1 = exp(r1 * h);
  float e2 = exp(r2 * h);
  return vec2(eq + c1 * e1 + c2 * e2, r1 * c1 * e1 + r2 * c2 * e2);
}`;

// The sub-step loop; `force` is the variant's loop, adding to `acc` at position `q`.
const glsl = (force: string) => /* glsl */ `
vec4 $fn(vec4 prev, Attribs a, vec2 s, float dt) {
  float t = clamp(dt, 0.0, $p.dtMax);
  int n = $p.steps > 0.5 ? int($p.steps) : int(clamp(ceil(t / $p.subMax), 1.0, $p.subStepsMax));
  float h = t / float(n);
  float mass = exp2($p.massSpread * (2.0 * a.massU - 1.0));
  float w = 6.2831853 * $p.frequency / pow(mass, $p.massExp);
  float r = $p.falloff * $view.z;
  int tn = $s.trail.points.length();
  vec2 x = prev.xy;
  vec2 v = prev.zw;
  for (int i = 0; i < 8; i++) {
    if (i >= n) break;
    vec2 q = s + x;
    vec2 acc = vec2(0.0);
    ${force}
    acc = acc / mass / (w * w);
    vec2 ox = $helper(osc)(x.x, v.x, acc.x, w, $p.dampingRatio, h);
    vec2 oy = $helper(osc)(x.y, v.y, acc.y, w, $p.dampingRatio, h);
    x = vec2(ox.x, oy.x);
    v = vec2(ox.y, oy.y);
    float sp = length(v);
    if (sp > $p.maxSpeed) v *= $p.maxSpeed / sp;
  }
  return vec4(x, v);
}`;

const POINTS = /* glsl */ `
  for (int k = 0; k < tn; k++) {
    vec3 p = $s.trail.points[k].xyz;
    if (p.z <= 0.0) continue;
    vec2 d = q - p.xy;
    float d2 = dot(d, d);
    float rr = r * r;
    float plummer = rr / ($p.plummerPeak * pow(d2 + rr, 1.5));
    acc += $p.push * p.z * d * plummer;
    vec2 hd = normalize(p.xy - $s.trail.points[(k + 1) % tn].xy + vec2(1e-6, 0.0));
    float reach = p.z * rr / (d2 + rr);
    float side = sign(hd.x * d.y - hd.y * d.x);
    acc += reach * ($p.drag * hd + $p.swirl * side * vec2(-hd.y, hd.x));
  }`;

const SEGMENTS = /* glsl */ `
  for (int k = 0; k + 1 < tn; k++) {
    vec3 p1 = $s.trail.points[k].xyz;
    vec3 p0 = $s.trail.points[k + 1].xyz;
    float st = 0.5 * (p0.z + p1.z);
    if (st <= 0.0) continue;
    vec2 sg = p1.xy - p0.xy;
    float len = length(sg);
    if (len < 1e-6) continue;
    vec2 hd = sg / len;
    vec2 rel = q - p0.xy;
    float tt = dot(rel, hd);
    float nn = hd.x * rel.y - hd.y * rel.x;
    float aa = sqrt(nn * nn + r * r);
    float wgt = st * (r / aa) * (atan((len - tt) / aa) - atan(-tt / aa));
    vec2 dd = q - (p0.xy + clamp(tt, 0.0, len) * hd);
    vec2 away = dd / max(length(dd), 1.0);
    float side = sign(nn);
    acc += wgt * ($p.push * away + $p.drag * hd + $p.swirl * side * vec2(-hd.y, hd.x));
  }`;

const scene = (force: string, steps: number) => `
  const std = window.std;
  const osc = pp.defineHelper({ name: 'spike/osc', glsl: ${JSON.stringify(OSC)} });
  const spring = pp.defineSimulation({
    name: 'spike/spring',
    params: {
      frequency: pp.p.float(3), dampingRatio: pp.p.float(0.35), push: pp.p.float(20000),
      falloff: pp.p.float(0.06), drag: pp.p.float(10000), swirl: pp.p.float(6000),
      maxSpeed: pp.p.float(4000), massSpread: pp.p.float(1), massExp: pp.p.float(0.25),
      plummerPeak: pp.p.float(0.3849), dtMax: pp.p.float(0.1), subMax: pp.p.float(1 / 120),
      subStepsMax: pp.p.float(8), steps: pp.p.float(${steps}),
    },
    children: { trail: { kind: 'signal', type: 'std/pointerTrail' } },
    attributes: { massU: pp.random() },
    requires: [osc],
    glsl: ${JSON.stringify(glsl(force))},
  });
  return pp.defineScene({
    particles: {
      main: pp.particles({
        count: ${COUNT},
        position: pp.pipe(std.shape(std.sphere()), std.scale(0.48, { of: 'minSide' }), std.displace(pp.state('spring'))),
      }),
    },
    signals: { pointer: std.pointerTrail() },
    state: { spring: pp.simulate('main', spring({ trail: pp.signal('pointer') })) },
    passes: [pp.draw('main', std.depthPoint())],
  });`;

/** Median ms the GPU takes to finish a frame after it is submitted, while the mouse sweeps. */
async function median(
  page: import('@playwright/test').Page,
  n = 120,
): Promise<{ median: number; mean: number }> {
  await page.evaluate(() => {
    const w = window as unknown as {
      player: { on(e: string, f: () => void): void };
      __sync: number[];
    };
    const gl = (document.querySelector('canvas') as HTMLCanvasElement).getContext(
      'webgl2',
    ) as WebGL2RenderingContext;
    const px = new Uint8Array(4);
    w.__sync = [];
    w.player.on('frame', () => {
      const t = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      w.__sync.push(performance.now() - t);
    });
  });
  for (let i = 0; i < n; i++) {
    await page.mouse.move(20 + ((i * 37) % 260), 40 + ((i * 23) % 120));
    await waitFrames(page, 1);
  }
  const out = await page.evaluate(() =>
    (window as unknown as { __sync: number[] }).__sync.slice(5),
  );
  // WebKit rounds performance.now to whole ms, so report the mean as well as the median.
  out.sort((a, b) => a - b);
  return {
    median: out[Math.floor(out.length / 2)] ?? Number.NaN,
    mean: out.reduce((x, y) => x + y, 0) / out.length,
  };
}

for (const [label, force] of [
  ['no force loop', ''],
  ['trail points', POINTS],
  ['trail segments', SEGMENTS],
] as const) {
  for (const steps of [0, 8]) {
    test(`spring step, ${label}, ${steps ? '8 sub-steps' : 'sub-steps from dt'}`, async ({
      page,
    }, info) => {
      test.skip(info.project.name === 'chromium', 'software GL: the time means nothing');
      await open(page);
      await mountScene(page, scene(force, steps));
      await ready(page);
      const early = await page.evaluate(
        () => (window as unknown as { log: { errors: unknown[]; frames: number } }).log,
      );
      expect(early.errors).toEqual([]);
      await waitFrames(page, 10);
      const ms = await median(page);
      const errors = await page.evaluate(
        () => (window as unknown as { log: { errors: unknown[] } }).log.errors,
      );
      console.log(
        `[m11 spike] ${info.project.name}: ${label}, ${steps ? '8 sub-steps' : 'dt sub-steps'}: median ${ms.median.toFixed(2)} ms, mean ${ms.mean.toFixed(2)} ms`,
      );
      expect(errors).toEqual([]);
    });
  }
}
