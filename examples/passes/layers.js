// Example layers and raw passes for the M2 demo and browser tests. Not part of @flecker/core.
import { defineLayer, definePass, p } from '/packages/core/dist/index.js';

/** Fills the screen with one colour. */
export const fill = defineLayer({
  name: 'demo/fill',
  params: { color: p.color('#5E8484') },
  glsl: /* glsl */ `
vec4 $fn(vec2 p) {
  return vec4($p.color, 1.0);
}`,
});

/** Fills the screen with a colour that carries alpha. */
export const tint = defineLayer({
  name: 'demo/tint',
  params: { color: p.color('#5E848480', { alpha: true }) },
  glsl: /* glsl */ `
vec4 $fn(vec2 p) {
  return vec4($p.color.rgb * $p.color.a, $p.color.a);
}`,
});

/** A soft-edged disc. `center` and `radius` are in CSS px from the canvas centre. */
export const disc = defineLayer({
  name: 'demo/disc',
  params: {
    radius: p.float(60, { min: 0, max: 2000, unit: 'px' }),
    center: p.vec2([0, 0]),
    color: p.color('#8A6E9E'),
    edge: p.float(1, { min: 0.001, max: 200, unit: 'px' }),
  },
  glsl: /* glsl */ `
vec4 $fn(vec2 p) {
  float d = length(p - $p.center) - $p.radius;
  float a = 1.0 - smoothstep(-$p.edge, 0.0, d);
  return vec4($p.color * a, a);
}`,
});

/** A pulsing ring that reads scene time. */
export const pulse = defineLayer({
  name: 'demo/pulse',
  params: {
    radius: p.float(90, { min: 0, unit: 'px' }),
    width: p.float(3, { min: 0.5, unit: 'px' }),
    speed: p.float(1.5, { min: 0 }),
    swell: p.float(0.08, { min: 0, max: 1, unit: 'ratio' }),
    color: p.color('#D9D2C3'),
  },
  glsl: /* glsl */ `
vec4 $fn(vec2 p) {
  float r = $p.radius * (1.0 + $p.swell * sin($time * $p.speed));
  float a = 1.0 - smoothstep(0.0, $p.width, abs(length(p) - r));
  return vec4($p.color * a, a);
}`,
});

/** A layer whose GLSL doesn't compile (type error on chunk line 3). */
export const broken = defineLayer({
  name: 'demo/broken',
  glsl: /* glsl */ `
vec4 $fn(vec2 p) {
  return vec3(1.0);
}`,
});

export const fxStats = { probeSetups: 0, counted: 0 };

/**
 * Reads pixels at `window.__sample` points (CSS px from the centre, y up) into
 * `window.__samples` while `window.__sample` is set. Tests only.
 */
export const probe = definePass({
  name: 'demo/probe',
  hooks: {
    execute({ gl, frame }) {
      const points = globalThis.__sample;
      if (!points) return;
      const { bufferWidth, bufferHeight, dpr } = frame;
      // Read the canvas once the frame is done, after any present pass (ADR-0007).
      queueMicrotask(() => {
        const px = new Uint8Array(4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        globalThis.__samples = points.map(([x, y]) => {
          const bx = Math.floor(bufferWidth / 2 + x * dpr);
          const by = Math.floor(bufferHeight / 2 + y * dpr);
          gl.readPixels(bx, by, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          return Array.from(px);
        });
      });
    },
  },
});

/** A raw pass with a structural param: changing `n` re-runs setup. */
export const counted = definePass({
  name: 'demo/counted',
  params: { n: p.count(1, { min: 1, max: 8 }) },
  hooks: {
    setup({ params }) {
      fxStats.counted++;
      return { n: params.n };
    },
    execute() {},
  },
});
