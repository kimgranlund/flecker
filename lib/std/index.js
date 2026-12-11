// src/std.ts
import {
  defineAttribute,
  defineHelper,
  defineLayer,
  defineLook,
  defineMorph,
  defineOperator,
  defineShape,
  defineSignal,
  defineSimulation,
  STD
} from "@flecker/core";
function std(define) {
  return ((def5) => define({ ...def5, [STD]: true }));
}
var defineStdAttribute = std(defineAttribute);
var defineStdHelper = std(defineHelper);
var defineStdShape = std(defineShape);
var defineStdMorph = std(defineMorph);
var defineStdLook = std(defineLook);
var defineStdLayer = std(defineLayer);
var defineStdOperator = std(defineOperator);
var defineStdSimulation = std(defineSimulation);
var defineStdSignal = std(defineSignal);
function withDefinition(factory, wrapper) {
  return Object.defineProperty(wrapper, "definition", {
    value: factory.definition,
    enumerable: true
  });
}

// src/helpers.ts
var pi = /* @__PURE__ */ defineStdHelper({
  name: "std/pi",
  glsl: "float $fn() { return acos(-1.0); }"
});
var rotateX = /* @__PURE__ */ defineStdHelper({
  name: "std/rotateX",
  glsl: "vec3 $fn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }"
});
var rotateY = /* @__PURE__ */ defineStdHelper({
  name: "std/rotateY",
  glsl: "vec3 $fn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }"
});
var rotateZ = /* @__PURE__ */ defineStdHelper({
  name: "std/rotateZ",
  glsl: "vec3 $fn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }"
});
var hash = /* @__PURE__ */ defineStdHelper({
  name: "std/hash",
  glsl: `uint pp_lowbias32(uint x) {
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u;
  return x;
}
float $fn(vec3 p) {
  uint h = pp_lowbias32(floatBitsToUint(p.x));
  h = pp_lowbias32(h ^ floatBitsToUint(p.y));
  h = pp_lowbias32(h ^ floatBitsToUint(p.z));
  return float(h >> 8u) / 16777216.0;
}`
});
var noise = /* @__PURE__ */ defineStdHelper({
  name: "std/noise",
  requires: [hash],
  glsl: `vec3 $fn(vec2 q, float salt) {
  vec2 i = floor(q);
  vec2 f = q - i;
  float a = $helper(hash)(vec3(i, salt));
  float b = $helper(hash)(vec3(i + vec2(1.0, 0.0), salt));
  float c = $helper(hash)(vec3(i + vec2(0.0, 1.0), salt));
  float d = $helper(hash)(vec3(i + vec2(1.0, 1.0), salt));
  vec2 u = f * f * (1.0 + 2.0 * (1.0 - f));
  vec2 du = (2.0 + 2.0 + 2.0) * f * (1.0 - f);
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
              du * vec2(b - a + k * u.y, c - a + k * u.x));
}`
});
var curl = /* @__PURE__ */ defineStdHelper({
  name: "std/curl",
  requires: [noise],
  glsl: `vec2 $fn(vec2 q, float shift, float detail) {
  vec2 o = vec2(shift, -shift * 0.5);
  vec3 n1 = $helper(noise)(q + o, 1.0);
  vec3 n2 = $helper(noise)(q * 2.0 - o, 2.0);
  vec2 g = n1.yz + detail * 2.0 * n2.yz;
  return vec2(g.y, -g.x);
}`
});
var oscillate = /* @__PURE__ */ defineStdHelper({
  name: "std/oscillate",
  glsl: (
    /* glsl */
    `
vec2 $fn(float x0, float v0, float eq, float w, float z, float h, float band) {
  float y0 = x0 - eq;
  if (abs(z - 1.0) < band) {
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
}`
  )
});

// src/layers.ts
import { p } from "@flecker/core";
var backdrop = /* @__PURE__ */ defineStdLayer({
  name: "std/backdrop",
  params: {
    /** Colour at the canvas centre, as sRGB hex. */
    inner: /* @__PURE__ */ p.color("#1A1430"),
    /** Colour at `radius` and beyond, as sRGB hex. */
    outer: /* @__PURE__ */ p.color("#05050A"),
    /** Distance where the gradient reaches `outer`, relative to maxSide. */
    radius: /* @__PURE__ */ p.float(0.7, { min: 0.01 }),
    /** Exponent on the gradient; higher values keep `inner` further out. */
    falloff: /* @__PURE__ */ p.float(1.5, { min: 0.1 })
  },
  glsl: (
    /* glsl */
    `
vec4 $fn(vec2 p) {
  float d = clamp(length(p) / ($p.radius * max($view.x, $view.y)), 0.0, 1.0);
  return vec4(mix($p.inner, $p.outer, pow(d, $p.falloff)), 1.0);
}`
  )
});

// src/looks.ts
import { p as p2 } from "@flecker/core";
var flatPoint = /* @__PURE__ */ defineStdLook({
  name: "std/flatPoint",
  params: {
    /** Point colour, as sRGB hex. */
    color: /* @__PURE__ */ p2.color("#5E8484"),
    /** Point opacity. */
    alpha: /* @__PURE__ */ p2.float(1, { min: 0, max: 1 }),
    /** Point size on screen. */
    size: /* @__PURE__ */ p2.float(2, { min: 0, unit: "px" })
  },
  vertex: "float $fn(vec3 w, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size; }",
  fragment: (
    /* glsl */
    `
vec4 $fn(vec2 c, float depth, float jitter, Extra x) {
  float m = step(dot(c, c), 1.0) * $p.alpha;
  return vec4($p.color * m, m);
}`
  )
});
var depthPoint = /* @__PURE__ */ defineStdLook({
  name: "std/depthPoint",
  params: {
    /** Point colour, as sRGB hex. */
    color: /* @__PURE__ */ p2.color("#5E8484"),
    /** Overall point opacity. */
    alpha: /* @__PURE__ */ p2.float(0.9, { min: 0, max: 1 }),
    /** Base point size, before depth and jitter scaling. */
    size: /* @__PURE__ */ p2.float(1.6, { min: 0, unit: "px" }),
    /** Depth from the centre to the near or far end, relative to minSide. */
    depthRange: /* @__PURE__ */ p2.float(0.48, { min: 0.01 }),
    /** Size multiplier for the nearest points; the farthest use 1. */
    sizeNear: /* @__PURE__ */ p2.float(1.3, { min: 0 }),
    /** Size factor every point gets, before its random `jitter` adds more. */
    jitterBase: /* @__PURE__ */ p2.float(0.8, { min: 0 }),
    /** How much each point's random `jitter` adds to its size factor. */
    jitterAmp: /* @__PURE__ */ p2.float(0.6, { min: 0 }),
    /** Opacity multiplier for the nearest points. */
    alphaNear: /* @__PURE__ */ p2.float(0.85, { min: 0, max: 1 }),
    /** Fraction of the near opacity left at the far end of the depth range. */
    alphaFalloff: /* @__PURE__ */ p2.float(0.5, { min: 0, max: 1 }),
    /** Opacity multiplier before the intro runs; rises to 1 with `x.intro`. */
    introOpacity: /* @__PURE__ */ p2.float(0.82, { min: 0, max: 1 }),
    /** Glow strength in dense regions once the particle has arrived. */
    densityBoost: /* @__PURE__ */ p2.float(1.4, { min: 0 }),
    /** Scale on density inside the glow's logarithm. */
    densityScale: /* @__PURE__ */ p2.float(6, { min: 0 }),
    /** Glow strength in dense regions before the particle has arrived. */
    introDensityBoost: /* @__PURE__ */ p2.float(0.6, { min: 0 }),
    /** Colour touched points tint towards, as sRGB hex. */
    touchAccent: /* @__PURE__ */ p2.color("#FFFFFF"),
    /** How far touched points tint towards `touchAccent`, scaled by `x.highlight`. */
    touchTint: /* @__PURE__ */ p2.float(0.045, { min: 0, max: 1 }),
    /** Extra brightness on touched points, scaled by `x.highlight`. */
    touchBrightness: /* @__PURE__ */ p2.float(0.85, { min: 0 })
  },
  vertex: (
    /* glsl */
    `
float $fn(vec3 w, Attribs a, Extra x, out float depth) {
  depth = clamp(0.5 - 0.5 * w.z / ($p.depthRange * $view.z), 0.0, 1.0);
  float near = mix($p.sizeNear, 1.0, depth);
  return $p.size * near * ($p.jitterBase + $p.jitterAmp * $a.jitter);
}`
  ),
  fragment: (
    /* glsl */
    `
vec4 $fn(vec2 c, float depth, float jitter, Extra x) {
  float m = 1.0 - smoothstep(0.5, 1.0, length(c));
  float fade = $p.alphaNear * mix(1.0, $p.alphaFalloff, depth);
  float a = m * $p.alpha * fade * mix($p.introOpacity, 1.0, x.intro);
  float boost = mix($p.introDensityBoost, $p.densityBoost, x.intro);
  float glow = 1.0 + boost * log(1.0 + $p.densityScale * x.density);
  vec3 col = mix($p.color, $p.touchAccent, x.highlight * $p.touchTint);
  col *= glow * (1.0 + x.highlight * $p.touchBrightness);
  return vec4(col * a, a);
}`
  )
});
var glowPoint = /* @__PURE__ */ defineStdLook({
  name: "std/glowPoint",
  params: {
    /** Point colour, as sRGB hex. */
    color: /* @__PURE__ */ p2.color("#E0E0E0"),
    /** Overall point opacity. */
    alpha: /* @__PURE__ */ p2.float(0.45, { min: 0, max: 1 }),
    /** Base point size, before jitter scaling. */
    size: /* @__PURE__ */ p2.float(4, { min: 0, unit: "px" }),
    /** Fraction of the radius that stays solid before the halo falls off. */
    core: /* @__PURE__ */ p2.float(0.2, { min: 0, max: 1 }),
    /** Size factor every point gets, before its random `jitter` adds more. */
    jitterBase: /* @__PURE__ */ p2.float(0.8, { min: 0 }),
    /** How much each point's random `jitter` adds to its size factor. */
    jitterAmp: /* @__PURE__ */ p2.float(0.6, { min: 0 }),
    /** Fraction of `x.life` over which the point fades in; 0 turns it off. */
    fadeIn: /* @__PURE__ */ p2.float(0.04, { min: 0, max: 1 }),
    /** Start and end of the fade-out, as fractions of `x.life`. */
    fadeOut: /* @__PURE__ */ p2.vec2([0.3, 1], { min: 0, max: 1 }),
    /** Blends from painting over (0) to adding light (1). */
    additive: /* @__PURE__ */ p2.float(1, { min: 0, max: 1 })
  },
  vertex: (
    /* glsl */
    `
float $fn(vec3 w, Attribs a, Extra x, out float depth) {
  depth = 0.5;
  return $p.size * ($p.jitterBase + $p.jitterAmp * $a.jitter);
}`
  ),
  fragment: (
    /* glsl */
    `
vec4 $fn(vec2 c, float depth, float jitter, Extra x) {
  float h = 1.0 - smoothstep($p.core, 1.0, length(c));
  float fin = $p.fadeIn > 0.0 ? smoothstep(0.0, $p.fadeIn, x.life) : 1.0;
  float fout = 1.0 - smoothstep($p.fadeOut.x, max($p.fadeOut.y, $p.fadeOut.x), x.life);
  float a = h * h * $p.alpha * fin * fout * x.intro;
  return vec4($p.color * a, a * (1.0 - $p.additive));
}`
  )
});
var ramp = /* @__PURE__ */ defineStdLook({
  name: "std/ramp",
  params: {
    /** What places each point on the ramp: radius, depth or life. */
    by: /* @__PURE__ */ p2.enum(["radius", "depth", "life"], "radius"),
    /** Distance the ramp spans for `radius` and `depth`, relative to minSide. */
    extent: /* @__PURE__ */ p2.float(0.5, { min: 0.01 }),
    /** Ramp colour at the start, as sRGB hex. */
    from: /* @__PURE__ */ p2.color("#FFE7C2"),
    /** Ramp colour at `midAt`, as sRGB hex. */
    mid: /* @__PURE__ */ p2.color("#FF8FA3"),
    /** Ramp colour at the end, as sRGB hex. */
    to: /* @__PURE__ */ p2.color("#6A8CFF"),
    /** Place on the ramp where `mid` sits. */
    midAt: /* @__PURE__ */ p2.float(0.35, { min: 0.01, max: 0.99 }),
    /** Overall point opacity. */
    alpha: /* @__PURE__ */ p2.float(0.6, { min: 0, max: 1 }),
    /** Base point size, before ramp and jitter scaling. */
    size: /* @__PURE__ */ p2.float(1.6, { min: 0, unit: "px" }),
    /** Size multiplier at the start of the ramp. */
    sizeFrom: /* @__PURE__ */ p2.float(1, { min: 0 }),
    /** Size multiplier at the end of the ramp. */
    sizeTo: /* @__PURE__ */ p2.float(1, { min: 0 }),
    /** Size factor every point gets, before its random `jitter` adds more. */
    jitterBase: /* @__PURE__ */ p2.float(0.8, { min: 0 }),
    /** How much each point's random `jitter` adds to its size factor. */
    jitterAmp: /* @__PURE__ */ p2.float(0.6, { min: 0 }),
    /** Fraction of the radius over which the point's edge fades out. */
    softness: /* @__PURE__ */ p2.float(0.5, { min: 0, max: 1 }),
    /** How much `x.highlight` brightens points. */
    glint: /* @__PURE__ */ p2.float(0, { min: 0 }),
    /** Fraction of `x.life` to fade in over at the start and out at the end. */
    fade: /* @__PURE__ */ p2.float(0, { min: 0, max: 0.5 }),
    /** Blends from painting over (0) to adding light (1). */
    additive: /* @__PURE__ */ p2.float(1, { min: 0, max: 1 })
  },
  // The ramp position travels to the fragment in `depth`, the look's own varying.
  vertex: (
    /* glsl */
    `
float $fn(vec3 w, Attribs a, Extra x, out float depth) {
  float span = $p.extent * $view.z;
  float t = $p.by == 0 ? length(w) / span : ($p.by == 1 ? 0.5 - 0.5 * w.z / span : x.life);
  depth = clamp(t, 0.0, 1.0);
  return $p.size * mix($p.sizeFrom, $p.sizeTo, depth) * ($p.jitterBase + $p.jitterAmp * $a.jitter);
}`
  ),
  fragment: (
    /* glsl */
    `
vec4 $fn(vec2 c, float t, float jitter, Extra x) {
  float m = 1.0 - smoothstep(1.0 - $p.softness, 1.0, length(c));
  vec3 col = t < $p.midAt
    ? mix($p.from, $p.mid, t / $p.midAt)
    : mix($p.mid, $p.to, (t - $p.midAt) / (1.0 - $p.midAt));
  float f = $p.fade > 0.0 ? smoothstep(0.0, $p.fade, x.life) * (1.0 - smoothstep(1.0 - $p.fade, 1.0, x.life)) : 1.0;
  float a = m * $p.alpha * x.intro * f;
  return vec4(col * a * (1.0 + $p.glint * x.highlight), a * (1.0 - $p.additive));
}`
  )
});

// src/morphs.ts
var polarLerp = /* @__PURE__ */ defineStdMorph({
  name: "std/polarLerp",
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 a, vec3 b, float k) {
  float la = length(a);
  float lb = length(b);
  vec3 da = la > 0.0 ? a / la : vec3(0.0);
  vec3 db = lb > 0.0 ? b / lb : vec3(0.0);
  vec3 d = mix(da, db, k);
  float ld = length(d);
  d = ld > 0.0 ? d / ld : da;
  return d * mix(la, lb, k);
}`
  )
});
var linear = /* @__PURE__ */ defineStdMorph({
  name: "std/linear",
  glsl: "vec3 $fn(vec3 a, vec3 b, float k) { return mix(a, b, k); }"
});

// src/operators/attractors.ts
import { p as p3 } from "@flecker/core";
function orbit(count, rng, k, f, start, dt) {
  const out = new Float32Array(count * 4);
  const chains = 16;
  const q = new Float64Array(3);
  const a = new Float64Array(3);
  const b = new Float64Array(3);
  const c = new Float64Array(3);
  const d = new Float64Array(3);
  const h = dt / 2;
  const step = () => {
    const x = q[0];
    const y = q[1];
    const z = q[2];
    f(x, y, z, k, a);
    f(x + h * a[0], y + h * a[1], z + h * a[2], k, b);
    f(x + h * b[0], y + h * b[1], z + h * b[2], k, c);
    f(x + dt * c[0], y + dt * c[1], z + dt * c[2], k, d);
    for (let j = 0; j < 3; j++)
      q[j] = q[j] + dt / 6 * (a[j] + 2 * b[j] + 2 * c[j] + d[j]);
  };
  let i = 0;
  for (let ch = 0; ch < chains; ch++) {
    q[0] = start[0] + rng() - 0.5;
    q[1] = start[1] + rng() - 0.5;
    q[2] = start[2] + rng() - 0.5;
    for (let s = 0; s < 2e3; s++) step();
    const end = Math.round((ch + 1) * count / chains);
    for (; i < end; i++) {
      const n = 1 + Math.floor(rng() * 6);
      for (let s = 0; s < n; s++) step();
      out[i * 4] = q[0];
      out[i * 4 + 1] = q[1];
      out[i * 4 + 2] = q[2];
      out[i * 4 + 3] = rng();
    }
  }
  return out;
}
var slide = (attr, field) => (
  /* glsl */
  `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec4 o = $a.${attr};
  float u = fract($time / $p.life + o.w);
  x.life = u;
  float h = u * $p.life * $p.speed / float($p.steps);
  vec3 q = o.xyz;
  for (int i = 0; i < $p.steps; i++) {
    vec3 m = q;
    vec3 d = ${field};
    m = q + 0.5 * h * d;
    q += h * ${field};
  }
  return (q - $p.center) * $p.size;
}`
);
function withSlide(k, speed, center, size, steps = 12) {
  return Object.assign({}, k, {
    /** Seconds each particle slides along the orbit before it starts over. */
    life: p3.float(3, { min: 0.1, unit: "s" }),
    /** Units of the system's time travelled per second of the particle's life. */
    speed: p3.float(speed, { min: 0 }),
    /** Midpoint steps per slide; a longer or faster slide needs more to stay on the orbit. */
    steps: p3.int(steps, { min: 1, max: 64 }),
    /** Point of the system's space placed at the origin. */
    center: p3.vec3(center),
    /** Scale from the system's units to output units. */
    size: p3.float(size, { min: 0 })
  });
}
var lorenzField = (x, y, z, k, out) => {
  out[0] = k.sigma * (y - x);
  out[1] = x * (k.rho - z) - y;
  out[2] = x * y - k.beta * z;
};
var lorenzParams = {
  /** The σ coefficient of the Lorenz system, in dx = σ(y − x). */
  sigma: /* @__PURE__ */ p3.float(10),
  /** The ρ coefficient of the Lorenz system, in dy = x(ρ − z) − y. */
  rho: /* @__PURE__ */ p3.float(28),
  /** The β coefficient of the Lorenz system, in dz = xy − βz. */
  beta: /* @__PURE__ */ p3.float(8 / 3)
};
var lorenzOrbit = /* @__PURE__ */ defineStdAttribute({
  name: "std/lorenzOrbit",
  size: 4,
  params: lorenzParams,
  generate: (count, rng, k) => orbit(count, rng, k, lorenzField, [1, 1, 25], 5e-3)
});
var lorenz = /* @__PURE__ */ defineStdOperator({
  name: "std/lorenz",
  params: /* @__PURE__ */ withSlide(lorenzParams, 0.35, [0, 0, 25], 0.042, 28),
  attributes: { lorenzOrbit: /* @__PURE__ */ lorenzOrbit() },
  glsl: /* @__PURE__ */ slide(
    "lorenzOrbit",
    "vec3($p.sigma * (m.y - m.x), m.x * ($p.rho - m.z) - m.y, m.x * m.y - $p.beta * m.z)"
  )
});
var aizawaField = (x, y, z, k, out) => {
  out[0] = (z - k.b) * x - k.d * y;
  out[1] = k.d * x + (z - k.b) * y;
  out[2] = k.c + k.a * z - z * z * z / 3 - (x * x + y * y) * (1 + k.e * z) + k.f * z * x * x * x;
};
var aizawaParams = {
  /** The a coefficient of the Aizawa system, in the `az` term of dz. */
  a: /* @__PURE__ */ p3.float(0.95),
  /** The b coefficient of the Aizawa system, in the `(z − b)` terms of dx and dy. */
  b: /* @__PURE__ */ p3.float(0.7),
  /** The c coefficient of the Aizawa system, the constant term of dz. */
  c: /* @__PURE__ */ p3.float(0.6),
  /** The d coefficient of the Aizawa system, which spins x and y about the axis. */
  d: /* @__PURE__ */ p3.float(3.5),
  /** The e coefficient of the Aizawa system, in the `(1 + ez)` term of dz. */
  e: /* @__PURE__ */ p3.float(0.25),
  /** The f coefficient of the Aizawa system, in the `fzx³` term of dz. */
  f: /* @__PURE__ */ p3.float(0.1)
};
var aizawaOrbit = /* @__PURE__ */ defineStdAttribute({
  name: "std/aizawaOrbit",
  size: 4,
  params: aizawaParams,
  generate: (count, rng, k) => orbit(count, rng, k, aizawaField, [0.1, 0, 0], 0.01)
});
var aizawa = /* @__PURE__ */ defineStdOperator({
  name: "std/aizawa",
  params: /* @__PURE__ */ withSlide(aizawaParams, 1, [0, 0, 0.6], 0.75),
  attributes: { aizawaOrbit: /* @__PURE__ */ aizawaOrbit() },
  glsl: /* @__PURE__ */ slide(
    "aizawaOrbit",
    "vec3((m.z - $p.b) * m.x - $p.d * m.y, $p.d * m.x + (m.z - $p.b) * m.y, $p.c + $p.a * m.z - m.z * m.z * m.z / (1.0 + 2.0) - (m.x * m.x + m.y * m.y) * (1.0 + $p.e * m.z) + $p.f * m.z * m.x * m.x * m.x)"
  )
});
var thomasField = (x, y, z, k, out) => {
  out[0] = Math.sin(y) - k.b * x;
  out[1] = Math.sin(z) - k.b * y;
  out[2] = Math.sin(x) - k.b * z;
};
var thomasParams = {
  /** The b coefficient of the Thomas system, the damping in each `− b·x` term. */
  b: /* @__PURE__ */ p3.float(0.19, { min: 0 })
};
var thomasOrbit = /* @__PURE__ */ defineStdAttribute({
  name: "std/thomasOrbit",
  size: 4,
  params: thomasParams,
  generate: (count, rng, k) => orbit(count, rng, k, thomasField, [1, 0, -1], 0.05)
});
var thomas = /* @__PURE__ */ defineStdOperator({
  name: "std/thomas",
  params: /* @__PURE__ */ withSlide(thomasParams, 2, [0, 0, 0], 0.2),
  attributes: { thomasOrbit: /* @__PURE__ */ thomasOrbit() },
  glsl: /* @__PURE__ */ slide(
    "thomasOrbit",
    "vec3(sin(m.y) - $p.b * m.x, sin(m.z) - $p.b * m.y, sin(m.x) - $p.b * m.z)"
  )
});

// src/operators/drift.ts
import { p as p4, random, unitVector } from "@flecker/core";
var drift = /* @__PURE__ */ defineStdOperator({
  name: "std/drift",
  params: {
    /** Length of each particle's repeating lifetime. */
    life: /* @__PURE__ */ p4.float(5, { min: 0.01, unit: "s" }),
    /** Distance travelled per lifetime, relative to the particle's distance from the centre. */
    distance: /* @__PURE__ */ p4.float(1.4, { min: 0 }),
    /** How much a per-particle random direction bends the outward path. */
    dirJitter: /* @__PURE__ */ p4.float(0.6, { min: 0 })
  },
  attributes: { driftPhase: /* @__PURE__ */ random(), driftDir: /* @__PURE__ */ unitVector() },
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float life = fract($time / $p.life + $a.driftPhase);
  x.life = life;
  float r = length(p);
  vec3 outward = r > 0.0 ? p / r : vec3(0.0, 1.0, 0.0);
  vec3 dir = normalize(outward + $p.dirJitter * $a.driftDir);
  return p + dir * r * $p.distance * life;
}`
  )
});

// src/operators/fields.ts
import { p as p5, random2 } from "@flecker/core";
var screenField = /* @__PURE__ */ defineStdOperator({
  name: "std/screenField",
  params: {
    /** How far the home positions spread, as a multiple of the canvas size. */
    spread: /* @__PURE__ */ p5.float(1, { min: 0 }),
    /** Height of the tide's vertical wave; 0 turns the tide off. */
    tideAmp: /* @__PURE__ */ p5.float(0, { unit: "px" }),
    /** Length across x of the tide's base wave. */
    tideWavelength: /* @__PURE__ */ p5.float(480, { min: 1, unit: "px" }),
    /** How fast the tide moves, in radians per second for the base wave. */
    tideSpeed: /* @__PURE__ */ p5.float(0.6, { unit: "rad" }),
    /** Number of sine harmonics summed into the tide, each smaller and faster. */
    tideHarmonics: /* @__PURE__ */ p5.int(2, { min: 0, max: 6 })
  },
  attributes: { home: /* @__PURE__ */ random2() },
  requires: [pi],
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec2 q = ($a.home - 0.5) * $view.xy * $p.spread;
  float w = $helper(pi)() * 2.0 * q.x / $p.tideWavelength;
  float tide = 0.0;
  for (int k = 1; k <= $p.tideHarmonics; k++) {
    float fk = float(k);
    tide += sin(w * fk + $time * $p.tideSpeed * fk) / fk;
  }
  return vec3(q.x, q.y + $p.tideAmp * tide, 0.0);
}`
  )
});
var point = /* @__PURE__ */ defineStdOperator({
  name: "std/point",
  params: {
    /** Horizontal position of the point from the canvas centre. */
    x: /* @__PURE__ */ p5.float(0, { unit: "px" }),
    /** Vertical position of the point from the canvas centre, y up. */
    y: /* @__PURE__ */ p5.float(0, { unit: "px" })
  },
  glsl: "vec3 $fn(vec3 p, Attribs a, inout Extra x) { return vec3($p.x, $p.y, 0.0); }"
});

// src/operators/flow.ts
import { p as p6 } from "@flecker/core";
var streams = /* @__PURE__ */ defineStdAttribute({
  name: "std/streams",
  size: 4,
  params: {
    /** Particles per run that share a spawn seed and draw one streamline. */
    group: /* @__PURE__ */ p6.int(8, { min: 1, max: 64 })
  },
  generate(count, rng, { group }) {
    const out = new Float32Array(count * 4);
    for (let g = 0; g * group < count; g++) {
      const u = rng();
      const v = rng();
      const ph = rng();
      for (let k = 0; k < group && g * group + k < count; k++) {
        const i = (g * group + k) * 4;
        out[i] = u;
        out[i + 1] = v;
        out[i + 2] = ph;
        out[i + 3] = k / group;
      }
    }
    return out;
  }
});
var flow = /* @__PURE__ */ defineStdOperator({
  name: "std/flow",
  params: {
    /** Seconds of each particle's lifetime before it respawns at a new point. */
    life: /* @__PURE__ */ p6.float(6, { min: 0.1, unit: "s" }),
    /** Midpoint steps used to integrate the path over the particle's age. */
    steps: /* @__PURE__ */ p6.int(8, { min: 1, max: 32 }),
    /** Speed along the field, in fractions of the shorter side per second. */
    speed: /* @__PURE__ */ p6.float(0.12, { min: 0 }),
    /** Size of a noise cell, as a fraction of the canvas's shorter side. */
    scale: /* @__PURE__ */ p6.float(0.4, { min: 0.01 }),
    /** How fast the noise field drifts, in cells per second. */
    evolve: /* @__PURE__ */ p6.float(0.05, { min: 0 }),
    /** Weight of the finer noise octave in the field. */
    detail: /* @__PURE__ */ p6.float(0.5, { min: 0, max: 1 }),
    /** Size of the spawn area relative to the view. */
    spread: /* @__PURE__ */ p6.float(1.1, { min: 0 }),
    /** Seconds between the head and the tail of each stream's run. */
    trail: /* @__PURE__ */ p6.float(0.6, { min: 0, unit: "s" })
  },
  attributes: { flowStream: /* @__PURE__ */ streams() },
  requires: [hash, curl],
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec4 s = $a.flowStream;
  float c = $time / $p.life + s.z - s.w * $p.trail / $p.life;
  float n = floor(c);
  float age = (c - n) * $p.life;
  float born = (n - s.z) * $p.life;
  x.life = c - n;
  vec2 sp = vec2($helper(hash)(vec3(s.xy, n)), $helper(hash)(vec3(s.yx, n)));
  float cell = $p.scale * $view.z;
  vec2 q = (sp - 0.5) * $view.xy * $p.spread / cell;
  float dt = age / float($p.steps);
  float k = $p.speed / $p.scale;
  for (int i = 0; i < $p.steps; i++) {
    float t = born + dt * float(i);
    vec2 mid = q + 0.5 * dt * k * $helper(curl)(q, t * $p.evolve, $p.detail);
    q += dt * k * $helper(curl)(mid, (t + 0.5 * dt) * $p.evolve, $p.detail);
  }
  return vec3(q * cell, 0.0);
}`
  )
});
var vortexDef = /* @__PURE__ */ defineStdOperator({
  name: "std/vortex",
  stage: "clip",
  params: {
    /** Largest angle a trail point turns nearby positions by. */
    strength: /* @__PURE__ */ p6.float(2.5, { unit: "rad" }),
    /** Reach of each trail point's swirl, as a fraction of the shorter side. */
    radius: /* @__PURE__ */ p6.float(0.12, { min: 1e-3 })
  },
  children: { trail: { kind: "signal", type: "std/pointerTrail" } },
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 s, Attribs a, inout Extra x) {
  float r = $p.radius * $view.z;
  vec2 off = vec2(0.0);
  for (int i = 0; i < $s.trail.points.length(); i++) {
    vec3 q = $s.trail.points[i].xyz;
    vec2 d = s.xy - q.xy;
    float w = q.z * exp(-0.5 * dot(d, d) / (r * r));
    float an = $p.strength * w;
    float co = cos(an), si = sin(an);
    off += vec2(co * d.x - si * d.y, si * d.x + co * d.y) - d;
    x.highlight = max(x.highlight, w);
  }
  return s + vec3(off, 0.0);
}`
  )
});
var vortex = /* @__PURE__ */ withDefinition(
  vortexDef,
  (trail, opts = {}) => vortexDef({ ...opts, trail })
);

// src/operators/image.ts
import { p as p7 } from "@flecker/core";

// src/sources/cache.ts
function store() {
  const g = globalThis;
  const key = /* @__PURE__ */ Symbol.for("pp.std.sources");
  let m = g[key];
  if (!m) {
    m = /* @__PURE__ */ new Map();
    g[key] = m;
  }
  return m;
}
function cached(kind, url) {
  const s = store().get(`${kind} ${url}`);
  if (!s) throw new Error(`${url} is not loaded: await loadSources(scene) before mounting it`);
  if (s.error) throw new Error(s.error);
  return s;
}

// src/sources/pixels.ts
var luma = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
function samplePixels(img, count, rng, o) {
  const { width: W, height: H, data } = img;
  const out = new Float32Array(count * 4);
  const cdf = new Float64Array(W * H);
  let total = 0;
  for (let i = 0; i < W * H; i++) {
    const a = data[i * 4 + 3] / 255;
    const l = luma(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    const w = o.by === "alpha" ? a : (o.by === "dark" ? 1 - l : l) * a;
    if (w > 0 && w >= o.threshold) total += w ** o.gamma;
    cdf[i] = total;
  }
  if (total === 0 || H === 0) return out;
  for (let n = 0; n < count; n++) {
    const r = rng() * total;
    let lo = 0;
    let hi = W * H - 1;
    while (lo < hi) {
      const mid = lo + hi >> 1;
      if (cdf[mid] <= r) lo = mid + 1;
      else hi = mid;
    }
    const x = lo % W;
    const y = lo / W | 0;
    const j = lo * 4;
    const R = data[j];
    const G = data[j + 1];
    const B = data[j + 2];
    out[n * 4] = (x + 0.5 + (rng() - 0.5) * o.jitter - W / 2) / H;
    out[n * 4 + 1] = (H / 2 - (y + 0.5 + (rng() - 0.5) * o.jitter)) / H;
    out[n * 4 + 2] = luma(R, G, B);
    out[n * 4 + 3] = R * 65536 + G * 256 + B;
  }
  return out;
}

// src/operators/image.ts
function raster(img, size) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const s = size / Math.max(iw, ih, 1);
  const w = Math.max(1, Math.round(iw * s));
  const h = Math.max(1, Math.round(ih * s));
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  return { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data };
}
var imagePoints = /* @__PURE__ */ defineStdAttribute({
  name: "std/imagePoints",
  size: 4,
  params: {
    /** URL of the image: PNG, JPG, SVG or a `data:` URL; another origin needs CORS. */
    src: /* @__PURE__ */ p7.text("", { maxLength: 16777216 }),
    /** Pixels on the image's long side when it is sampled; larger is finer. */
    size: /* @__PURE__ */ p7.int(256, { min: 8, max: 1024 }),
    /** What draws particles to a pixel: its brightness, its darkness, or its coverage. */
    by: /* @__PURE__ */ p7.enum(["luma", "dark", "alpha"], "luma"),
    /** Weights below this, 0–1, draw no particles. */
    threshold: /* @__PURE__ */ p7.float(0.05, { min: 0, max: 1 }),
    /** Power applied to each weight: above 1 favours the strongest pixels. */
    gamma: /* @__PURE__ */ p7.float(1, { min: 0.1, max: 8 }),
    /** Random offset of each particle within its pixel and around it, in pixels. */
    jitter: /* @__PURE__ */ p7.float(1, { min: 0, unit: "px" })
  },
  generate(count, rng, v) {
    const out = new Float32Array(count * 4);
    if (!v.src || typeof document === "undefined") return out;
    const px = raster(cached("image", v.src).img, v.size);
    return px ? samplePixels(px, count, rng, v) : out;
  }
});
var image = /* @__PURE__ */ defineStdOperator({
  name: "std/image",
  params: {
    /** Depth each particle is lifted by its tone, in image heights (light comes forward). */
    relief: /* @__PURE__ */ p7.float(0.1),
    /** Radius of the cloud particles assemble from, in image heights. */
    scatter: /* @__PURE__ */ p7.float(1.2, { min: 0 }),
    /** Seconds each particle takes to fly home; 0 starts the picture assembled. */
    assemble: /* @__PURE__ */ p7.float(2.4, { min: 0, unit: "s" }),
    /** Longest delay before a particle sets off, in seconds, varied per particle. */
    stagger: /* @__PURE__ */ p7.float(1.2, { min: 0, unit: "s" }),
    /** Depth of the slow motion that keeps the picture alive, in image heights. */
    breathe: /* @__PURE__ */ p7.float(0.01, { min: 0 }),
    /** Speed of the breathing motion, in radians per second. */
    breatheSpeed: /* @__PURE__ */ p7.float(0.8, { unit: "rad" })
  },
  // By name only, so this operator's size leaves out the sampler (NFR-011).
  attributes: { pixels: { kind: "attribute", name: "std/imagePoints", params: {} } },
  requires: [hash, pi],
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec4 s = $a.pixels;
  x.life = s.z;
  float ph = $time * $p.breatheSpeed + $a.jitter * 2.0 * $helper(pi)();
  vec3 home = vec3(s.xy, $p.relief * s.z + $p.breathe * sin(ph));
  float k = $p.assemble > 0.0 ? clamp(($time - $p.stagger * $a.jitter) / $p.assemble, 0.0, 1.0) : 1.0;
  float e = smoothstep(0.0, 1.0, k);
  vec3 dir = normalize(vec3(
    $helper(hash)(vec3($a.uv, 1.0)),
    $helper(hash)(vec3($a.uv, 2.0)),
    $helper(hash)(vec3($a.uv, 1.0 + 2.0))) * 2.0 - 1.0) * $helper(hash)(vec3($a.uv, 2.0 + 2.0));
  x.highlight = max(x.highlight, sin($helper(pi)() * e));
  return home + dir * $p.scatter * (1.0 - e);
}`
  )
});

// src/operators/intro.ts
import { p as p8, random as random3 } from "@flecker/core";
var def = /* @__PURE__ */ defineStdOperator({
  name: "std/intro",
  params: {
    /** Scene time before the intro phase starts. */
    delay: /* @__PURE__ */ p8.float(0, { min: 0, unit: "s" }),
    /** Length of the intro phase. */
    duration: /* @__PURE__ */ p8.float(1, { min: 0, unit: "s" }),
    /** Which particles arrive first: by distance from centre, randomly, by index, or `introOrder`. */
    order: /* @__PURE__ */ p8.enum(["center-out", "random", "linear", "custom"], "center-out"),
    /** Share of the intro over which arrivals are staggered by order; 0 arrives together. */
    orderSpread: /* @__PURE__ */ p8.float(0.6, { min: 0, max: 0.95 })
  },
  children: { field: { kind: "operator" } },
  attributes: { introOrder: /* @__PURE__ */ random3() },
  outputs: { last: "float" },
  hooks: {
    phases: (v) => ({ intro: { delay: v.delay, duration: v.duration } }),
    frame: ({ count }, out) => {
      out.last = Math.max(count - 1, 1);
    }
  },
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float o = $a.introOrder;
  if ($p.order == 0) o = clamp(length(p) / ($view.z * 0.5), 0.0, 1.0);
  else if ($p.order == 2) o = $a.index / $o.last;
  float local = clamp(($phase(intro) - $p.orderSpread * o) / (1.0 - $p.orderSpread), 0.0, 1.0);
  float k = smoothstep(0.0, 1.0, local);
  vec3 from = $c.field(p, a, x);
  x.intro = k;
  return mix(from, p, k);
}`
  )
});
var intro = /* @__PURE__ */ withDefinition(
  def,
  (field, opts = {}) => def({ ...opts, field })
);

// src/operators/light.ts
import { p as p9 } from "@flecker/core";
var light = /* @__PURE__ */ defineStdOperator({
  name: "std/light",
  params: {
    /** The way the light comes from (x right, y up, z towards the viewer); any length. */
    direction: /* @__PURE__ */ p9.vec3([-0.4, 0.6, 0.7]),
    /** The shade in shadow, and of particles with no normal. */
    ambient: /* @__PURE__ */ p9.float(0.15, { min: 0, max: 1 }),
    /** How far the light reaches round the edge: 0 a hard edge, 1 all but the far side. */
    wrap: /* @__PURE__ */ p9.float(0.3, { min: 0, max: 1 })
  },
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float d = dot(x.normal, normalize($p.direction));
  float lit = clamp((d + $p.wrap * length(x.normal)) / (1.0 + $p.wrap), 0.0, 1.0);
  x.life = $p.ambient + (1.0 - $p.ambient) * lit;
  return p;
}`
  )
});

// src/operators/mesh.ts
import { p as p10 } from "@flecker/core";

// src/sources/mesh.ts
var BITS = 4096;
function packNormal(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l;
  let v = y / l;
  if (z < 0)
    [u, v] = [(1 - Math.abs(v)) * Math.sign(u || 1), (1 - Math.abs(u)) * Math.sign(v || 1)];
  const q = (t) => Math.round((t * 0.5 + 0.5) * (BITS - 1));
  return q(u) * BITS + q(v);
}
function meshStream(src, seed) {
  let a = 2166136261 ^ seed;
  for (let i = 0; i < src.length; i++) a = Math.imul(a ^ src.charCodeAt(i), 16777619);
  return () => {
    a = a + 1831565813 | 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function sampleMesh(mesh2, count, rng, size = 4) {
  const { tris, normals, cdf } = mesh2;
  const out = new Float32Array(count * size);
  const total = cdf[cdf.length - 1] ?? 0;
  if (!(total > 0)) return out;
  for (let p27 = 0; p27 < count; p27++) {
    const r = rng() * total;
    let lo = 0;
    let hi = cdf.length - 1;
    while (lo < hi) {
      const mid = lo + hi >> 1;
      if (cdf[mid] <= r) lo = mid + 1;
      else hi = mid;
    }
    let s = rng();
    let t = rng();
    if (s + t > 1) {
      s = 1 - s;
      t = 1 - t;
    }
    if (size === 3) {
      out.set(normals.subarray(lo * 3, lo * 3 + 3), p27 * 3);
      continue;
    }
    const o = lo * 9;
    for (let a = 0; a < 3; a++) {
      const A = tris[o + a];
      out[p27 * 4 + a] = A + s * (tris[o + 3 + a] - A) + t * (tris[o + 6 + a] - A);
    }
    out[p27 * 4 + 3] = packNormal(
      normals[lo * 3],
      normals[lo * 3 + 1],
      normals[lo * 3 + 2]
    );
  }
  return out;
}

// src/operators/mesh.ts
var meshPoints = /* @__PURE__ */ defineStdAttribute({
  name: "std/meshPoints",
  size: 4,
  params: {
    /** URL of the model: a `.glb`, or a `.gltf` with embedded buffers; another origin needs CORS. */
    src: /* @__PURE__ */ p10.text("", { maxLength: 16777216 }),
    /** Seed of the picks; give `std/meshNormals` the same to get these points' normals. */
    seed: /* @__PURE__ */ p10.int(1, { structural: true })
  },
  generate(count, _rng, v) {
    if (!v.src || typeof document === "undefined") return new Float32Array(count * 4);
    return sampleMesh(cached("mesh", v.src).mesh, count, meshStream(v.src, v.seed));
  }
});
var meshNormals = /* @__PURE__ */ defineStdAttribute({
  name: "std/meshNormals",
  size: 3,
  params: {
    /** URL of the model, the same as its `std/meshPoints`. */
    src: /* @__PURE__ */ p10.text("", { maxLength: 16777216 }),
    /** Seed of the picks, the same as its `std/meshPoints`. */
    seed: /* @__PURE__ */ p10.int(1, { structural: true })
  },
  generate(count, _rng, v) {
    if (!v.src || typeof document === "undefined") return new Float32Array(count * 3);
    return sampleMesh(cached("mesh", v.src).mesh, count, meshStream(v.src, v.seed), 3);
  }
});
var mesh = /* @__PURE__ */ defineStdOperator({
  name: "std/mesh",
  params: {
    /** Seconds each particle takes to reach the model; 0 starts it in place. */
    arrive: /* @__PURE__ */ p10.float(2.4, { min: 0, unit: "s" }),
    /** Longest delay before a particle sets off, in seconds, varied per particle. */
    stagger: /* @__PURE__ */ p10.float(1.2, { min: 0, unit: "s" }),
    /** The model's depth in mesh heights that `x.life` spans, from back to front. */
    depth: /* @__PURE__ */ p10.float(1, { min: 0 })
  },
  // `surface` by name only, so this operator's size leaves out the sampler (NFR-011);
  // `normals` with a default, so a set that leaves it out gets zeros, not an error.
  attributes: {
    surface: { kind: "attribute", name: "std/meshPoints", params: {} },
    normals: /* @__PURE__ */ meshNormals()
  },
  children: { morph: { kind: "morph", default: /* @__PURE__ */ polarLerp() } },
  requires: [pi],
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec3 home = $a.surface.xyz;
  x.life = $p.depth > 0.0 ? clamp(home.z / $p.depth + 0.5, 0.0, 1.0) : 0.5;
  float k = $p.arrive > 0.0 ? clamp(($time - $p.stagger * $a.jitter) / $p.arrive, 0.0, 1.0) : 1.0;
  float e = smoothstep(0.0, 1.0, k);
  x.highlight = max(x.highlight, sin($helper(pi)() * e));
  x.normal = mix(x.normal, $a.normals, e);
  return e >= 1.0 ? home : $c.morph(p, home, e);
}`
  )
});

// src/operators/path.ts
import { p as p11 } from "@flecker/core";

// src/sources/path.ts
var TAU = 2 * Math.PI;
function parsePath(d, seg = 16) {
  const tok = d.match(/[a-df-z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? [];
  const lines = [];
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cx = 0;
  let cy = 0;
  let line = [];
  const n = () => {
    const t = tok[i++];
    return t === void 0 || /^[a-z]$/i.test(t) ? Number.NaN : +t;
  };
  const start = (px, py) => {
    line = [px, py];
    lines.push(line);
  };
  const put = (px, py) => {
    if (!line.length) start(x, y);
    line.push(px, py);
    x = px;
    y = py;
  };
  const curve = (pieces, at) => {
    for (let k = 1; k <= pieces; k++) {
      const [px, py] = at(k / pieces);
      line.push(px, py);
    }
  };
  while (i < tok.length) {
    if (/^[a-z]$/i.test(tok[i])) cmd = tok[i++];
    const C = cmd.toUpperCase();
    const rel = cmd !== C;
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    let nx = x;
    let ny = y;
    let kx = Number.NaN;
    let ky = Number.NaN;
    if (C === "Z") {
      if (line.length) put(sx, sy);
      line = [];
      x = sx;
      y = sy;
      cx = x;
      cy = y;
      cmd = "";
      if (i < tok.length && !/^[a-z]$/i.test(tok[i])) break;
      continue;
    }
    if (C === "M") {
      nx = ox + n();
      ny = oy + n();
      if (Number.isNaN(nx + ny)) break;
      start(nx, ny);
      x = nx;
      y = ny;
      sx = nx;
      sy = ny;
      cmd = rel ? "l" : "L";
      cx = x;
      cy = y;
      continue;
    }
    if (C === "L" || C === "H" || C === "V") {
      nx = C === "V" ? x : ox + n();
      ny = C === "H" ? y : oy + n();
      if (Number.isNaN(nx + ny)) break;
      put(nx, ny);
    } else if (C === "C" || C === "S" || C === "Q" || C === "T") {
      const quad = C === "Q" || C === "T";
      const smooth = C === "S" || C === "T";
      const x0 = x;
      const y0 = y;
      const x1 = smooth ? 2 * x0 - cx : ox + n();
      const y1 = smooth ? 2 * y0 - cy : oy + n();
      const x2 = quad ? x1 : ox + n();
      const y2 = quad ? y1 : oy + n();
      nx = ox + n();
      ny = oy + n();
      if (Number.isNaN(x1 + y1 + x2 + y2 + nx + ny)) break;
      if (!line.length) start(x0, y0);
      curve(seg, (t) => {
        const u = 1 - t;
        return quad ? [u * u * x0 + 2 * u * t * x1 + t * t * nx, u * u * y0 + 2 * u * t * y1 + t * t * ny] : [
          u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * nx,
          u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ny
        ];
      });
      x = nx;
      y = ny;
      kx = x2;
      ky = y2;
    } else if (C === "A") {
      let rx = Math.abs(n());
      let ry = Math.abs(n());
      const phi = n() * Math.PI / 180;
      const large = n();
      const sweep = n();
      nx = ox + n();
      ny = oy + n();
      if (Number.isNaN(rx + ry + phi + large + sweep + nx + ny)) break;
      if (!line.length) start(x, y);
      if (!rx || !ry) line.push(nx, ny);
      else {
        const co = Math.cos(phi);
        const si = Math.sin(phi);
        const hx = (x - nx) / 2;
        const hy = (y - ny) / 2;
        const px = co * hx + si * hy;
        const py = -si * hx + co * hy;
        const l = px * px / (rx * rx) + py * py / (ry * ry);
        if (l > 1) {
          rx *= Math.sqrt(l);
          ry *= Math.sqrt(l);
        }
        const num = rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px;
        const den = rx * rx * py * py + ry * ry * px * px;
        const s = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num) / (den || 1));
        const qx = s * rx * py / ry;
        const qy = -s * ry * px / rx;
        const mx = co * qx - si * qy + (x + nx) / 2;
        const my = si * qx + co * qy + (y + ny) / 2;
        const a0 = Math.atan2((py - qy) / ry, (px - qx) / rx);
        let da = Math.atan2((-py - qy) / ry, (-px - qx) / rx) - a0;
        if (sweep && da < 0) da += TAU;
        if (!sweep && da > 0) da -= TAU;
        curve(Math.max(1, Math.ceil(Math.abs(da) / Math.PI * seg)), (t) => {
          const a = a0 + da * t;
          const ex = rx * Math.cos(a);
          const ey = ry * Math.sin(a);
          return [mx + co * ex - si * ey, my + si * ex + co * ey];
        });
      }
      x = nx;
      y = ny;
    } else break;
    cx = Number.isNaN(kx) ? x : kx;
    cy = Number.isNaN(ky) ? y : ky;
  }
  return lines.filter((l) => l.length > 2);
}
function samplePath(lines, viewBox, count, rng, jitter) {
  const out = new Float32Array(count * 4);
  const cum = [];
  const at = [];
  let total = 0;
  for (let li = 0; li < lines.length; li++) {
    const l = lines[li];
    for (let k = 2; k < l.length; k += 2) {
      const dx = l[k] - l[k - 2];
      const dy = l[k + 1] - l[k - 1];
      total += Math.hypot(dx, dy);
      cum.push(total);
      at.push(li, k);
    }
  }
  const [vx, vy, vw, vh] = viewBox;
  if (total === 0 || !vh) return out;
  const last = Math.max(1, lines.length - 1);
  for (let p27 = 0; p27 < count; p27++) {
    const r = rng() * total;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = lo + hi >> 1;
      if (cum[mid] <= r) lo = mid + 1;
      else hi = mid;
    }
    const l = lines[at[lo * 2]];
    const k = at[lo * 2 + 1];
    const before = lo ? cum[lo - 1] : 0;
    const f = (r - before) / (cum[lo] - before || 1);
    const px = l[k - 2] + (l[k] - l[k - 2]) * f;
    const py = l[k - 1] + (l[k + 1] - l[k - 1]) * f;
    out[p27 * 4] = (px + (rng() - 0.5) * jitter - vx - vw / 2) / vh;
    out[p27 * 4 + 1] = (vy + vh / 2 - (py + (rng() - 0.5) * jitter)) / vh;
    out[p27 * 4 + 2] = r / total;
    out[p27 * 4 + 3] = at[lo * 2] / last;
  }
  return out;
}

// src/operators/path.ts
var pathPoints = /* @__PURE__ */ defineStdAttribute({
  name: "std/pathPoints",
  size: 4,
  params: {
    /** SVG path data: every command, absolute or relative. */
    d: /* @__PURE__ */ p11.text("M50 10A40 40 0 1 1 49.99 10Z", { maxLength: 16777216 }),
    /** The frame of `d`: min x, min y, width and height, as in an SVG `viewBox`. */
    viewBox: /* @__PURE__ */ p11.text("0 0 100 100"),
    /** URL of an `.svg` file to take the paths from instead of `d`. */
    src: /* @__PURE__ */ p11.text("", { maxLength: 16777216 }),
    /** Random spread of each particle across the stroke, in path units. */
    jitter: /* @__PURE__ */ p11.float(0, { min: 0 })
  },
  generate(count, rng, v) {
    let d = v.d;
    let box = v.viewBox.trim().split(/[\s,]+/).map(Number);
    if (v.src) {
      if (typeof document === "undefined") return new Float32Array(count * 4);
      const s = cached("path", v.src);
      d = s.d;
      box = s.viewBox;
    }
    if (box.length !== 4 || !box.every(Number.isFinite) || !box[3])
      throw new Error(`viewBox "${v.viewBox}" is not four numbers with a height`);
    return samplePath(parsePath(d), box, count, rng, v.jitter);
  }
});
var path = /* @__PURE__ */ defineStdOperator({
  name: "std/path",
  params: {
    /** Seconds the pen takes over the whole drawing; 0 shows it at once. */
    draw: /* @__PURE__ */ p11.float(3, { min: 0, unit: "s" }),
    /** Seconds the finished drawing holds before it lets go. */
    hold: /* @__PURE__ */ p11.float(2, { min: 0, unit: "s" }),
    /** Seconds the drawing takes to drift apart and fade. */
    release: /* @__PURE__ */ p11.float(1.2, { min: 0, unit: "s" }),
    /** Draw, hold and let go again and again; off, the drawing stays once drawn. */
    loop: /* @__PURE__ */ p11.bool(true),
    /** Share of the drawing behind the pen that glints, 0–1. */
    tip: /* @__PURE__ */ p11.float(0.03, { min: 0, max: 1 }),
    /** How far particles drift as the drawing lets go, in viewBox heights. */
    drift: /* @__PURE__ */ p11.float(0.08, { min: 0 })
  },
  // By name only, so this operator's size leaves out the parser (NFR-011).
  attributes: { line: { kind: "attribute", name: "std/pathPoints", params: {} } },
  requires: [hash],
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec4 s = $a.line;
  float period = $p.draw + $p.hold + $p.release;
  float t = $p.loop && period > 0.0 ? mod($time, period) : $time;
  float pen = $p.draw > 0.0 ? clamp(t / $p.draw, 0.0, 1.0) : 1.0;
  float gone = $p.loop && $p.release > 0.0 ? clamp((t - $p.draw - $p.hold) / $p.release, 0.0, 1.0) : 0.0;
  float on = step(s.z, pen);
  x.life = s.z;
  x.intro *= on * (1.0 - gone);
  x.highlight = max(x.highlight, pen < 1.0 && $p.tip > 0.0 ? on * (1.0 - smoothstep(0.0, $p.tip, pen - s.z)) : 0.0);
  vec3 dir = vec3(
    $helper(hash)(vec3($a.uv, 1.0)),
    $helper(hash)(vec3($a.uv, 2.0)),
    $helper(hash)(vec3($a.uv, 1.0 + 2.0))) * 2.0 - 1.0;
  return vec3(s.xy, 0.0) + dir * $p.drift * gone;
}`
  )
});

// src/operators/pointer.ts
import { p as p12 } from "@flecker/core";
var displaceDef = /* @__PURE__ */ defineStdOperator({
  name: "std/displace",
  stage: "clip",
  params: {
    /** Multiplier on the simulation's `xy` offset. */
    amount: /* @__PURE__ */ p12.float(1),
    /**
     * 0 takes the highlight from the state's `z` (`scatter`); above 0, from the speed in
     * `zw` (`spring`), full at this many px/s.
     */
    speedHighlight: /* @__PURE__ */ p12.float(0, { min: 0 })
  },
  children: { by: { kind: "state" } },
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 s, Attribs a, inout Extra x) {
  vec4 st = $st.by;
  float hl = $p.speedHighlight > 0.0 ? min(length(st.zw) / $p.speedHighlight, 1.0) : st.z;
  x.highlight = max(x.highlight, hl);
  return s + vec3(st.xy * $p.amount, 0.0);
}`
  )
});
var displace = /* @__PURE__ */ withDefinition(
  displaceDef,
  (by, opts = {}) => displaceDef({ ...opts, by })
);
var repelDef = /* @__PURE__ */ defineStdOperator({
  name: "std/repel",
  stage: "clip",
  params: {
    /** Largest push from one trail point, scaled by that point's strength. */
    impulsePx: /* @__PURE__ */ p12.float(6, { min: 0, unit: "px" }),
    /** Width of each trail point's Gaussian push, relative to minSide. */
    radius: /* @__PURE__ */ p12.float(0.0625, { min: 1e-3 })
  },
  children: { trail: { kind: "signal", type: "std/pointerTrail" } },
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 s, Attribs a, inout Extra x) {
  float r = $p.radius * $view.z;
  vec2 push = vec2(0.0);
  for (int i = 0; i < $s.trail.points.length(); i++) {
    vec3 q = $s.trail.points[i].xyz;
    vec2 d = s.xy - q.xy;
    float w = q.z * exp(-0.5 * dot(d, d) / (r * r));
    push += d / max(length(d), 1.0) * w;
  }
  return s + vec3(push * $p.impulsePx, 0.0);
}`
  )
});
var repel = /* @__PURE__ */ withDefinition(
  repelDef,
  (trail, opts = {}) => repelDef({ ...opts, trail })
);

// src/operators/scale.ts
import { p as p13 } from "@flecker/core";
var def2 = /* @__PURE__ */ defineStdOperator({
  name: "std/scale",
  params: {
    /** Multiplier applied to positions, times the chosen canvas dimension. */
    factor: /* @__PURE__ */ p13.float(1),
    /** Canvas dimension in CSS px that `factor` is multiplied by; `none` uses 1. */
    of: /* @__PURE__ */ p13.enum(["none", "minSide", "maxSide", "width", "height"], "none")
  },
  outputs: { s: "float" },
  hooks: {
    frame: ({ values, view }, out) => {
      const of = values.of;
      const base = of === "minSide" ? view.minSide : of === "maxSide" ? Math.max(view.width, view.height) : of === "width" ? view.width : of === "height" ? view.height : 1;
      out.s = values.factor * base;
    }
  },
  glsl: "vec3 $fn(vec3 p, Attribs a, inout Extra x) { return p * $o.s; }"
});
var scale = /* @__PURE__ */ withDefinition(
  def2,
  (factor, opts = {}) => def2({ ...opts, factor })
);

// src/operators/sequence.ts
import { p as p14 } from "@flecker/core";
var def3 = /* @__PURE__ */ defineStdOperator({
  name: "std/sequence",
  params: {
    /** How long each shape is held before morphing to the next. */
    hold: /* @__PURE__ */ p14.float(6, { min: 0, unit: "s" }),
    /** How long each morph to the next shape takes. */
    blend: /* @__PURE__ */ p14.float(0.5, { min: 0, unit: "s" }),
    /** Easing curve applied to the morph's progress. */
    ease: /* @__PURE__ */ p14.enum(["smoothstep", "linear"], "smoothstep"),
    /** Radius passed to every shape. */
    radius: /* @__PURE__ */ p14.float(1, { min: 0 })
  },
  children: {
    shapes: { kind: "shape", many: true },
    morph: { kind: "morph", default: /* @__PURE__ */ polarLerp() }
  },
  outputs: { from: "int", to: "int", k: "float" },
  hooks: {
    // Step timing on the CPU (clock-timeline spec): hold each shape, then blend to the next.
    frame: ({ time, values, children }, out) => {
      const n = children.shapes ?? 1;
      const step = values.hold + values.blend;
      if (n < 2 || step <= 0) {
        out.from = 0;
        out.to = 0;
        out.k = 0;
        return;
      }
      const t = (time % (step * n) + step * n) % (step * n);
      const i = Math.min(Math.floor(t / step), n - 1);
      const local = t - i * step;
      const x = values.blend > 0 ? (local - values.hold) / values.blend : 0;
      let k = Math.min(Math.max(x, -0), 1);
      if (values.ease === "smoothstep") k = k * k * (3 - 2 * k);
      out.from = i;
      out.to = (i + 1) % n;
      out.k = k;
    }
  },
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec3 f = $c.shapes($o.from, $p.radius, $time, $a.uv);
  if ($o.k <= 0.0) return f;
  vec3 g = $c.shapes($o.to, $p.radius, $time, $a.uv);
  return $c.morph(f, g, $o.k);
}`
  )
});
var sequence = /* @__PURE__ */ withDefinition(
  def3,
  (shapes, opts = {}) => def3({ ...opts, shapes })
);

// src/operators/shape.ts
import { p as p15 } from "@flecker/core";
var def4 = /* @__PURE__ */ defineStdOperator({
  name: "std/shape",
  params: {
    /** Radius passed to the shape. */
    radius: /* @__PURE__ */ p15.float(1, { min: 0 })
  },
  children: { shape: { kind: "shape" } },
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  return $c.shape($p.radius, $time, $a.uv);
}`
  )
});
var shape = /* @__PURE__ */ withDefinition(
  def4,
  (s, opts = {}) => def4({ ...opts, shape: s })
);

// src/operators/text.ts
import { p as p16 } from "@flecker/core";
function ink(word, font, px) {
  const make = (w2, h2) => typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w2, h2) : typeof document !== "undefined" ? Object.assign(document.createElement("canvas"), { width: w2, height: h2 }) : null;
  const probe = make(1, 1)?.getContext("2d");
  if (!probe || !word) return new Float32Array(0);
  const full = `${font.replace("{px}", `${px}px`)}`;
  probe.font = full;
  const w = Math.max(1, Math.ceil(probe.measureText(word).width + px * 0.2));
  const h = Math.ceil(px * 1.6);
  const ctx = make(w, h)?.getContext("2d", { willReadFrequently: true });
  if (!ctx) return new Float32Array(0);
  ctx.font = full;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  ctx.fillText(word, w / 2, h / 2);
  const data = ctx.getImageData(0, 0, w, h).data;
  const out = [];
  let minY = h;
  let maxY = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] >= 128) {
        out.push(x + 0.5, y + 0.5);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  const cy = (minY + maxY + 1) / 2;
  const pts = new Float32Array(out.length);
  for (let i = 0; i < out.length; i += 2) {
    pts[i] = (out[i] - w / 2) / px;
    pts[i + 1] = (cy - out[i + 1]) / px;
  }
  return pts;
}
var textPoints = /* @__PURE__ */ defineStdAttribute({
  name: "std/textPoints",
  size: 4,
  params: {
    /** Space-separated words to sample; the list wraps round to fill both slots. */
    text: /* @__PURE__ */ p16.text("FLECKER"),
    /** CSS font for the words, with `{px}` where the size goes. */
    font: /* @__PURE__ */ p16.text("700 {px} sans-serif"),
    /** Which two words to take: word `2 × pair` and the next. */
    pair: /* @__PURE__ */ p16.int(0, { min: 0, max: 1 }),
    /** Pixel size the words are drawn at for sampling; larger is finer. */
    px: /* @__PURE__ */ p16.int(120, { min: 8, max: 400 }),
    /** Random offset of each particle from its ink pixel, in drawn pixels. */
    jitter: /* @__PURE__ */ p16.float(0.8, { min: 0, unit: "px" })
  },
  generate(count, rng, v) {
    const words = v.text.trim().split(/\s+/).filter(Boolean);
    const out = new Float32Array(count * 4);
    if (words.length === 0) return out;
    for (let slot = 0; slot < 2; slot++) {
      const word = words[(v.pair * 2 + slot) % words.length];
      const pts = ink(word, v.font, v.px);
      const n = pts.length / 2;
      if (n === 0) continue;
      const j = v.jitter / v.px;
      for (let i = 0; i < count; i++) {
        const k = Math.floor(rng() * n) * 2;
        out[i * 4 + slot * 2] = pts[k] + (rng() - 0.5) * j;
        out[i * 4 + slot * 2 + 1] = pts[k + 1] + (rng() - 0.5) * j;
      }
    }
    return out;
  }
});
var text = /* @__PURE__ */ defineStdOperator({
  name: "std/text",
  params: {
    /** Seconds each word holds before the next starts to form. */
    hold: /* @__PURE__ */ p16.float(3, { min: 0, unit: "s" }),
    /** Seconds the change from one word to the next takes. */
    blend: /* @__PURE__ */ p16.float(1.6, { min: 0.01, unit: "s" }),
    /** How far points fly apart mid-change, in em. */
    scatter: /* @__PURE__ */ p16.float(0.9, { min: 0 }),
    /** Peak turn about the centre mid-change, in radians, varied per particle. */
    swirl: /* @__PURE__ */ p16.float(1.2, { unit: "rad" }),
    /** Depth of the slow motion that keeps a held word alive, in em. */
    breathe: /* @__PURE__ */ p16.float(0.05, { min: 0 }),
    /** Speed of the breathing motion, in radians per second. */
    breatheSpeed: /* @__PURE__ */ p16.float(0.8, { unit: "rad" })
  },
  attributes: {
    textA: /* @__PURE__ */ textPoints({ pair: 0 }),
    textB: /* @__PURE__ */ textPoints({ pair: 1 })
  },
  requires: [hash, pi],
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float slots = 2.0 + 2.0;
  float period = $p.hold + $p.blend;
  float c = $time / period;
  float k = mod(floor(c), slots);
  float m = smoothstep($p.hold, period, fract(c) * period);
  float n = mod(k + 1.0, slots);
  vec4 A = $a.textA;
  vec4 B = $a.textB;
  vec2 from = k < 0.5 ? A.xy : (k < 2.0 - 0.5 ? A.zw : (k < 2.0 + 0.5 ? B.xy : B.zw));
  vec2 to = n < 0.5 ? A.xy : (n < 2.0 - 0.5 ? A.zw : (n < 2.0 + 0.5 ? B.xy : B.zw));
  float e = m * m * (1.0 + 2.0 * (1.0 - m));
  vec3 dir = normalize(vec3(
    $helper(hash)(vec3($a.uv, 1.0)),
    $helper(hash)(vec3($a.uv, 2.0)),
    $helper(hash)(vec3($a.uv, 1.0 + 2.0))) * 2.0 - 1.0) * $helper(hash)(vec3($a.uv, 2.0 + 2.0));
  float bump = sin($helper(pi)() * m);
  x.highlight = max(x.highlight, bump);
  float ph = $time * $p.breatheSpeed + $a.jitter * 2.0 * $helper(pi)();
  vec3 q = vec3(mix(from, to, e), $p.breathe * sin(ph)) + dir * bump * $p.scatter;
  float an = $p.swirl * bump * (0.5 + $a.jitter);
  float co = cos(an), si = sin(an);
  return vec3(co * q.x - si * q.y, si * q.x + co * q.y, q.z);
}`
  )
});

// src/operators/tide.ts
import { p as p17 } from "@flecker/core";
var grid = /* @__PURE__ */ defineStdOperator({
  name: "std/grid",
  params: {
    /** Points per row of the lattice. */
    cols: /* @__PURE__ */ p17.int(200, { min: 1 }),
    /** Rows of the lattice. */
    rows: /* @__PURE__ */ p17.int(120, { min: 1 }),
    /** Width of the lattice along x. */
    width: /* @__PURE__ */ p17.float(2, { min: 0 }),
    /** Height of the lattice along y. */
    depth: /* @__PURE__ */ p17.float(1.2, { min: 0 })
  },
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float c = float($p.cols);
  float r = float($p.rows);
  float row = floor($a.index / c);
  float col = $a.index - row * c;
  vec2 f = vec2(col / max(c - 1.0, 1.0), row / max(r - 1.0, 1.0)) - 0.5;
  return vec3(f.x * $p.width, f.y * $p.depth, 0.0);
}`
  )
});
var waves = /* @__PURE__ */ defineStdOperator({
  name: "std/waves",
  params: {
    /** Number of waves summed. */
    count: /* @__PURE__ */ p17.int(4, { min: 0, max: 8 }),
    /** Height of the first wave; each later wave scales it by `falloff`. */
    amplitude: /* @__PURE__ */ p17.float(0.035, { min: 0 }),
    /** Length of the first wave; each later wave scales it by `falloff`. */
    wavelength: /* @__PURE__ */ p17.float(0.6, { min: 1e-3 }),
    /** Factor applied to amplitude and wavelength from one wave to the next. */
    falloff: /* @__PURE__ */ p17.float(0.62, { min: 0, max: 1 }),
    /** Speed of the first wave; shorter waves move slower, as in deep water. */
    speed: /* @__PURE__ */ p17.float(0.25, { min: 0 }),
    /** Mean heading of the waves in the x–y plane. */
    direction: /* @__PURE__ */ p17.float(1.2, { unit: "rad" }),
    /** How far each wave's heading may turn from `direction`. */
    spread: /* @__PURE__ */ p17.float(1.1, { min: 0, unit: "rad" }),
    /** How strongly points are pulled towards the crests, sharpening them. */
    choppy: /* @__PURE__ */ p17.float(0.6, { min: 0, max: 1 })
  },
  requires: [hash, pi],
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec3 o = p;
  float amp = $p.amplitude;
  float len = $p.wavelength;
  float total = 0.0;
  for (int k = 0; k < $p.count; k++) {
    float fk = float(k);
    float ang = $p.direction + $p.spread * ($helper(hash)(vec3(fk, 1.0, 2.0)) - 0.5) * 2.0;
    vec2 d = vec2(cos(ang), sin(ang));
    float w = 2.0 * $helper(pi)() / len;
    float c = $p.speed * sqrt(len / $p.wavelength);
    float ph = w * (dot(d, p.xy) - c * $time) + 2.0 * $helper(pi)() * $helper(hash)(vec3(fk, 2.0, 1.0));
    o.xy -= d * ($p.choppy * amp * cos(ph));
    o.z += amp * sin(ph);
    total += amp;
    amp *= $p.falloff;
    len *= $p.falloff;
  }
  x.highlight = max(x.highlight, total > 0.0 ? 0.5 + 0.5 * (o.z - p.z) / total : 0.0);
  return o;
}`
  )
});
var rippleDef = /* @__PURE__ */ defineStdOperator({
  name: "std/ripple",
  stage: "clip",
  params: {
    /** Largest screen-y lift of the rings. */
    amplitude: /* @__PURE__ */ p17.float(14, { unit: "px" }),
    /** Distance between rings, as a fraction of the canvas's shorter side. */
    wavelength: /* @__PURE__ */ p17.float(0.06, { min: 1e-3 }),
    /** How fast the rings spread, in fractions of the shorter side per second. */
    speed: /* @__PURE__ */ p17.float(0.22, { min: 0 }),
    /** Number of wavelengths behind the front over which the rings decay. */
    rings: /* @__PURE__ */ p17.float(2.5, { min: 0.1 }),
    /** Seconds over which each drop's rings fade out. */
    life: /* @__PURE__ */ p17.float(3, { min: 0.01, unit: "s" }),
    /** Squash of the rings in y, the cosine of the sheet's tilt. */
    squash: /* @__PURE__ */ p17.float(0.45, { min: 0.01, max: 1 })
  },
  children: { drops: { kind: "signal", type: "std/drops" } },
  requires: [pi],
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 s, Attribs a, inout Extra x) {
  float side = $view.z;
  float lambda = $p.wavelength * side;
  float lift = 0.0;
  for (int i = 0; i < $s.drops.points.length(); i++) {
    vec4 q = $s.drops.points[i];
    vec2 d = s.xy - q.xy;
    float dist = length(vec2(d.x, d.y / $p.squash));
    float front = q.z * $p.speed * side;
    float behind = (front - dist) / lambda;
    float env = step(0.0, behind) * exp(-behind / $p.rings) * max(1.0 - q.z / $p.life, 0.0);
    float wave = sin(2.0 * $helper(pi)() * behind);
    float fade = side / (side + dist);
    lift += q.w * env * fade * wave;
  }
  x.highlight = max(x.highlight, clamp(abs(lift), 0.0, 1.0));
  return s + vec3(0.0, lift * $p.amplitude, 0.0);
}`
  )
});
var ripple = /* @__PURE__ */ withDefinition(
  rippleDef,
  (drops2, opts = {}) => rippleDef({ ...opts, drops: drops2 })
);

// src/operators/transform.ts
import { p as p18 } from "@flecker/core";
var rotate = /* @__PURE__ */ defineStdOperator({
  name: "std/rotate",
  params: {
    /** Rotation about the x axis, applied first. */
    x: /* @__PURE__ */ p18.float(0, { unit: "rad" }),
    /** Rotation about the y axis, applied after x. */
    y: /* @__PURE__ */ p18.float(0, { unit: "rad" }),
    /** Rotation about the z axis, applied last. */
    z: /* @__PURE__ */ p18.float(0, { unit: "rad" }),
    /** Steady rotation about y, in radians per second of scene time. */
    spin: /* @__PURE__ */ p18.float(0, { unit: "rad" })
  },
  requires: [rotateX, rotateY, rotateZ],
  glsl: (
    /* glsl */
    `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float y = $p.y + $p.spin * $time;
  x.normal = $helper(rotateZ)($helper(rotateY)($helper(rotateX)(x.normal, $p.x), y), $p.z);
  return $helper(rotateZ)($helper(rotateY)($helper(rotateX)(p, $p.x), y), $p.z);
}`
  )
});
var translate = /* @__PURE__ */ defineStdOperator({
  name: "std/translate",
  params: {
    /** Offset to the right. */
    x: /* @__PURE__ */ p18.float(0, { unit: "px" }),
    /** Offset upwards. */
    y: /* @__PURE__ */ p18.float(0, { unit: "px" }),
    /** Offset along the z axis. */
    z: /* @__PURE__ */ p18.float(0, { unit: "px" })
  },
  glsl: "vec3 $fn(vec3 p, Attribs a, inout Extra x) { return p + vec3($p.x, $p.y, $p.z); }"
});

// src/shapes/braid.ts
import { p as p19 } from "@flecker/core";
var braid = /* @__PURE__ */ defineStdShape({
  name: "std/braid",
  params: {
    /** Times the knot winds around the ring's central axis. */
    knotP: /* @__PURE__ */ p19.int(2, { min: 1, max: 9 }),
    /** Times the knot loops through the ring's hole. */
    knotQ: /* @__PURE__ */ p19.int(5, { min: 1, max: 15 }),
    /** Tube thickness against the ring; the whole knot is refitted to `r`. */
    tube: /* @__PURE__ */ p19.float(0.43, { min: 0, max: 1 }),
    /** Ring radius against the tube; the whole knot is refitted to `r`. */
    majorR: /* @__PURE__ */ p19.float(0.95, { min: 0, max: 2 }),
    /** Speed particles travel along the knot, in radians per second. */
    spin: /* @__PURE__ */ p19.float(0.4, { unit: "rad" }),
    /** Rotation speed about the x axis, in radians per second. */
    tumble: /* @__PURE__ */ p19.float(0.5, { unit: "rad" })
  },
  requires: [rotateX],
  glsl: (
    /* glsl */
    `
vec3 $fn(float r, float t, vec2 uv) {
  float a = uv.x + t * $p.spin;
  float kp = float($p.knotP) * a;
  float kq = float($p.knotQ) * a;
  // Fit the furthest point (ring + wobble + tube) to r.
  float k = r / ($p.majorR * 0.5 * (1.0 + 0.5) + $p.tube * 0.5);
  float R = k * $p.majorR * 0.5;
  float m = R * 0.5;
  float ring = R + m * cos(kq);
  vec3 radial = vec3(cos(kp), sin(kp), 0.0);
  vec3 c = vec3(ring * radial.xy, m * sin(kq));
  vec3 off = (cos(uv.y) * radial + sin(uv.y) * vec3(0.0, 0.0, 1.0)) * k * $p.tube * 0.5;
  return $helper(rotateX)(c + off, t * $p.tumble);
}`
  )
});

// src/shapes/galaxy.ts
import { p as p20 } from "@flecker/core";
var galaxy = /* @__PURE__ */ defineStdShape({
  name: "std/galaxy",
  params: {
    /** Number of spiral arms, rounded down. */
    arms: /* @__PURE__ */ p20.float(2, { min: 1, max: 8 }),
    /** How far each arm turns from the inner edge to the rim, in radians. */
    wind: /* @__PURE__ */ p20.float(4.5, { unit: "rad" }),
    /** How far particles stray from an arm's centre line, in radians. */
    spread: /* @__PURE__ */ p20.float(0.55, { min: 0, unit: "rad" }),
    /** Bunches particles toward each arm's centre line; higher is tighter. */
    spreadPow: /* @__PURE__ */ p20.float(2.2, { min: 1 }),
    /** Fraction of disc particles spread evenly between the arms instead. */
    field: /* @__PURE__ */ p20.float(0.2, { min: 0, max: 1 }),
    /** Random radial scatter, as a fraction of each particle's radius. */
    radialJitter: /* @__PURE__ */ p20.float(0.06, { min: 0 }),
    /** Radius where the arms start, as a fraction of the rim. */
    inner: /* @__PURE__ */ p20.float(0.12, { min: 0, max: 1 }),
    /** Crowds disc and bulge particles toward the centre; higher is denser there. */
    falloff: /* @__PURE__ */ p20.float(1.3, { min: 0.1 }),
    /** Fraction of particles in the central bulge. */
    bulge: /* @__PURE__ */ p20.float(0.18, { min: 0, max: 1 }),
    /** Radius of the central bulge, as a fraction of the disc. */
    bulgeSize: /* @__PURE__ */ p20.float(0.22, { min: 0 }),
    /** How much the bulge is squashed toward the disc plane; 1 is flat. */
    bulgeFlat: /* @__PURE__ */ p20.float(0.6, { min: 0, max: 1 }),
    /** Disc thickness, thinning to half at the rim. */
    thickness: /* @__PURE__ */ p20.float(0.05, { min: 0 }),
    /** Rotation speed of the spiral pattern, in radians per second. */
    spin: /* @__PURE__ */ p20.float(0.12, { unit: "rad" }),
    /** Extra bulge speed as a multiple of `spin`, so the core outruns the arms. */
    coreSpin: /* @__PURE__ */ p20.float(1.5, { min: 0 })
  },
  requires: [pi, hash],
  glsl: (
    /* glsl */
    `
vec3 $fn(float r, float t, vec2 uv) {
  float tau = $helper(pi)() * 2.0;
  float u = uv.x / tau;
  float v = uv.y / tau;
  float n = max(floor($p.arms), 1.0);
  float s = fract(u * n);
  float h = $helper(hash)(vec3(uv, 1.0)) * 2.0 - 1.0;
  if (v < $p.bulge) {
    float br = $p.bulgeSize * pow(v / $p.bulge, $p.falloff);
    float lon = u * tau - t * $p.spin * (1.0 + $p.coreSpin);
    float cap = sqrt(max(1.0 - br * br / ($p.bulgeSize * $p.bulgeSize), 0.0));
    float z = h * cap * $p.bulgeSize * (1.0 - $p.bulgeFlat);
    return r * vec3(br * cos(lon), br * sin(lon), z);
  }
  float w = (v - $p.bulge) / (1.0 - $p.bulge);
  float rho = mix($p.inner, 1.0, pow(w, $p.falloff)) * (1.0 + $p.radialJitter * h);
  float d = s * 2.0 - 1.0;
  float field = step($helper(hash)(vec3(uv, 2.0)), $p.field);
  float off = sign(d) * pow(abs(d), mix($p.spreadPow, 1.0, field)) * mix($p.spread, $helper(pi)() / n, field);
  float ang = floor(u * n) / n * tau + rho * $p.wind + off - t * $p.spin;
  float z = $p.thickness * (1.0 - 0.5 * rho) * h;
  return r * vec3(rho * cos(ang), rho * sin(ang), z);
}`
  )
});

// src/shapes/lemniscate.ts
import { p as p21 } from "@flecker/core";
var lemniscate = /* @__PURE__ */ defineStdShape({
  name: "std/lemniscate",
  params: {
    /** Depth gap where the figure-eight crosses itself, relative to the lobe size. */
    cross: /* @__PURE__ */ p21.float(0.8),
    /** Figure-eight size against the tube; the whole shape is refitted to `r`. */
    lobeSize: /* @__PURE__ */ p21.float(1.05, { min: 0 }),
    /** Tube thickness against the lobes; the whole shape is refitted to `r`. */
    thickness: /* @__PURE__ */ p21.float(0.35, { min: 0 }),
    /** How far the tube twists per radian along the curve. */
    twist: /* @__PURE__ */ p21.float(0.8),
    /** Speed particles travel along the curve, in radians per second. */
    spin: /* @__PURE__ */ p21.float(0.75, { unit: "rad" }),
    /** Rotation speed about the y axis, in radians per second. */
    tumble: /* @__PURE__ */ p21.float(0.65, { unit: "rad" })
  },
  requires: [rotateY],
  glsl: (
    /* glsl */
    `
vec3 $fn(float r, float t, vec2 uv) {
  float s = uv.x + t * $p.spin;
  float sn = sin(s);
  float cs = cos(s);
  float d = 1.0 + sn * sn;
  // Fit the lobe tips plus the tube to r.
  float k = r / ($p.lobeSize + $p.thickness * 0.5);
  float a = k * $p.lobeSize;
  vec2 c = a * vec2(cs, sn * cs) / d;
  vec2 dc = vec2(-sn * (d + 2.0 * cs * cs), cos(s * 2.0) * d - 2.0 * sn * sn * cs * cs);
  vec2 n = length(dc) > 0.0 ? normalize(vec2(-dc.y, dc.x)) : vec2(0.0, 1.0);
  float b = uv.y + s * $p.twist;
  vec3 spine = vec3(c, a * $p.cross * 0.5 * sn / d);
  vec3 off = (cos(b) * vec3(0.0, 0.0, 1.0) + sin(b) * vec3(n, 0.0)) * k * $p.thickness * 0.5;
  return $helper(rotateY)(spine + off, t * $p.tumble);
}`
  )
});

// src/shapes/saddle.ts
import { p as p22 } from "@flecker/core";
var saddle = /* @__PURE__ */ defineStdShape({
  name: "std/saddle",
  params: {
    /** Height of the saddle's two rises and two dips. */
    saddle: /* @__PURE__ */ p22.float(1.15),
    /** Disc radius against the height; larger gives a steeper saddle. */
    spread: /* @__PURE__ */ p22.float(0.8, { min: 0, max: 2 }),
    /** Inner radius of the annulus, as a fraction of the outer radius. */
    hole: /* @__PURE__ */ p22.float(0.45, { min: 0, max: 1 }),
    /** Height of a second saddle, turned 45 degrees, that ripples over time. */
    warp: /* @__PURE__ */ p22.float(0.35),
    /** How far the rim is turned against the inner edge, in radians. */
    curl: /* @__PURE__ */ p22.float(1.15, { unit: "rad" }),
    /** Rotation speed about the surface's own axis, in radians per second. */
    spin: /* @__PURE__ */ p22.float(0.3, { unit: "rad" }),
    /** Rotation speed about the x axis, in radians per second. */
    tumble: /* @__PURE__ */ p22.float(0.45, { unit: "rad" })
  },
  requires: [pi, rotateX],
  glsl: (
    /* glsl */
    `
vec3 $fn(float r, float t, vec2 uv) {
  float k = sqrt(uv.y / ($helper(pi)() * 2.0));
  float n = $p.spread * mix($p.hole, 1.0, k);
  float ang = uv.x + t * $p.spin + $p.curl * k;
  float lift = (abs($p.saddle) + abs($p.warp)) * 0.5;
  float z = n * n * ($p.saddle * cos(ang * 2.0) + $p.warp * sin(ang * 2.0 + t)) * 0.5;
  // Fit the rim at its highest lift to r.
  float bound = $p.spread * length(vec2(1.0, $p.spread * lift));
  vec3 q = vec3(n * cos(ang), n * sin(ang), z) * (r / bound);
  return $helper(rotateX)(q, t * $p.tumble);
}`
  )
});

// src/shapes/shell.ts
import { p as p23 } from "@flecker/core";
var shell = /* @__PURE__ */ defineStdShape({
  name: "std/shell",
  params: {
    /** How many times the radius swells along the spine; the swells drift over time. */
    coils: /* @__PURE__ */ p23.float(0.95, { min: 0, max: 4 }),
    /** How deeply the radius shrinks between swells. */
    radMod: /* @__PURE__ */ p23.float(0.6, { min: 0, max: 1 }),
    /** How far the ring turns per radian along the spine. */
    twist: /* @__PURE__ */ p23.float(1),
    /** Length of the spine relative to the ring radius. */
    height: /* @__PURE__ */ p23.float(1.05),
    /** Speed particles travel around the ring, in radians per second. */
    spin: /* @__PURE__ */ p23.float(1.05, { unit: "rad" }),
    /** Rotation speed about the x axis, in radians per second. */
    tumble: /* @__PURE__ */ p23.float(0.3, { unit: "rad" }),
    /** How much the ring narrows toward the middle of the spine. */
    pinch: /* @__PURE__ */ p23.float(0.25, { min: 0, max: 1 }),
    /** Depth of a wave that folds the ring, strongest mid-spine. */
    fold: /* @__PURE__ */ p23.float(0.9)
  },
  requires: [pi, rotateX],
  glsl: (
    /* glsl */
    `
vec3 $fn(float r, float t, vec2 uv) {
  float u = uv.x + t * $p.spin;
  float v = uv.y;
  float s = sin(v * 0.5);
  float swell = 1.0 - $p.radMod * (0.5 + 0.5 * sin(v * $p.coils + t));
  float rr = swell * (1.0 - $p.pinch * s * s);
  float tw = v * $p.twist + u;
  vec3 q = vec3(rr * cos(tw), $p.height * (v / $helper(pi)() - 1.0) * 0.5, rr * sin(tw));
  q.z += $p.fold * 0.5 * sin(u * 2.0 + v) * s;
  // Fit the furthest point to r: the rim at either end, plus part of the fold.
  float bound = length(vec2(1.0, $p.height * 0.5)) + $p.fold * 0.5 * 0.5;
  return $helper(rotateX)(q * (r / bound), t * $p.tumble);
}`
  )
});

// src/shapes/sphere.ts
import { p as p24 } from "@flecker/core";
var sphere = /* @__PURE__ */ defineStdShape({
  name: "std/sphere",
  params: {
    /** Rotation speed about the vertical axis, in radians per second. */
    spin: /* @__PURE__ */ p24.float(0, { unit: "rad" })
  },
  glsl: (
    /* glsl */
    `
    vec3 $fn(float r, float t, vec2 uv) {
      float lon = uv.x + t * $p.spin;
      float lat = uv.y * 0.5;
      return r * vec3(sin(lat) * cos(lon), cos(lat), sin(lat) * sin(lon));
    }`
  )
});

// src/signals.ts
import { p as p25 } from "@flecker/core";
var NEVER = 1 / 0;
function track(canvas) {
  let rect = null;
  const stale = () => {
    rect = null;
  };
  const t = {
    x: 0,
    y: 0,
    moved: false,
    down: false,
    inside: false,
    off: () => {
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointerleave", leave);
      removeEventListener("resize", stale);
      removeEventListener("scroll", stale, true);
    }
  };
  const move = (e) => {
    if (!rect) rect = canvas.getBoundingClientRect();
    t.x = e.clientX - rect.left - rect.width / 2;
    t.y = rect.height / 2 - (e.clientY - rect.top);
    t.moved = true;
    t.inside = true;
  };
  const down = (e) => {
    move(e);
    t.down = true;
  };
  const up = () => {
    t.down = false;
  };
  const leave = () => {
    t.inside = false;
    t.down = false;
  };
  const opts = { passive: true };
  canvas.addEventListener("pointermove", move, opts);
  canvas.addEventListener("pointerdown", down, opts);
  canvas.addEventListener("pointerup", up, opts);
  canvas.addEventListener("pointerleave", leave, opts);
  addEventListener("resize", stale, opts);
  addEventListener("scroll", stale, { passive: true, capture: true });
  return t;
}
var finePointer = (env) => env.finePointer && !env.reducedMotion;
var viewport = /* @__PURE__ */ defineStdSignal({
  name: "std/viewport",
  uniforms: () => ({ size: "vec4" }),
  cpu: { width: 0, height: 0 },
  hooks: {
    update: (_s, ctx, u, cpu) => {
      const v = ctx.view;
      const size = u.size;
      size[0] = v.width;
      size[1] = v.height;
      size[2] = v.minSide;
      size[3] = v.dpr;
      cpu.width = v.width;
      cpu.height = v.height;
    }
  }
});
var pointer = /* @__PURE__ */ defineStdSignal({
  name: "std/pointer",
  uniforms: () => ({ pos: "vec2", down: "float", velocity: "vec2" }),
  cpu: { active: 0, idleFor: NEVER },
  hooks: {
    enabled: finePointer,
    attach: (ctx) => track(ctx.canvas),
    update: (t, ctx, u, cpu) => {
      const pos = u.pos;
      const vel = u.velocity;
      const dt = ctx.dt;
      if (t.moved && dt > 0) {
        vel[0] = (t.x - pos[0]) / dt;
        vel[1] = (t.y - pos[1]) / dt;
        cpu.idleFor = 0;
      } else {
        vel[0] = vel[1] = 0;
        cpu.idleFor = cpu.idleFor + dt;
      }
      t.moved = false;
      pos[0] = t.x;
      pos[1] = t.y;
      u.down[0] = t.down ? 1 : 0;
      cpu.active = t.inside ? 1 : 0;
    },
    detach: (t) => t.off()
  }
});
var UNWRITTEN_AGE = 1e6;
function unwritten(size) {
  const ring = new Float32Array(size * 4);
  for (let i = 0; i < size; i++) ring[i * 4 + 2] = UNWRITTEN_AGE;
  return ring;
}
var pointerTrail = /* @__PURE__ */ defineStdSignal({
  name: "std/pointerTrail",
  params: {
    /** Number of trail points kept in the ring buffer. */
    size: /* @__PURE__ */ p25.int(24, { min: 1, max: 64, structural: true }),
    /** Lifetime of each trail point, in frames at `rate`. */
    life: /* @__PURE__ */ p25.float(100, { min: 1 }),
    /** Fraction of a point's life spent rising to full strength. */
    rise: /* @__PURE__ */ p25.float(0.3, { min: 0.01, max: 0.99 }),
    /** Multiplier on squared pointer speed that gives a point's strength. */
    speedGain: /* @__PURE__ */ p25.float(1e4, { min: 0 }),
    /** Frames per second that `life` and pointer speed are measured in. */
    rate: /* @__PURE__ */ p25.float(60, { min: 1 }),
    /** Seconds between recorded points; 0 records once a frame the pointer moves. */
    every: /* @__PURE__ */ p25.float(0, { min: 0, unit: "s" })
  },
  uniforms: (v) => ({ points: { type: "vec4", array: v.size } }),
  cpu: { idleFor: NEVER, lifetime: 0 },
  hooks: {
    enabled: finePointer,
    attach: (ctx) => ({
      t: track(ctx.canvas),
      ring: unwritten(ctx.values.size),
      head: 0,
      num: Float64Array.of(0, 0, NEVER, 0),
      hasLast: false
    }),
    // Straight-line code on purpose: a path that steady pointer motion never takes (the fade's
    // falling half, a frame with no move) deopts the optimised function the first time it
    // runs, and unoptimised code boxes every double for ~100 frames (ADR-0027, Q-016).
    update: (s, ctx, u, cpu) => {
      const v = ctx.values;
      const ring = s.ring;
      const n = ring.length / 4;
      const num = s.num;
      const frames = ctx.dt * v.rate;
      const life = v.life;
      const rise = v.rise;
      const fall = 1 - rise;
      for (let i = 0; i < n; i++) ring[i * 4 + 2] = ring[i * 4 + 2] + frames;
      const moved = s.t.moved && ctx.dt > 0;
      s.t.moved = false;
      const side = Math.max(ctx.view.minSide, 1);
      const x0 = num[0];
      const y0 = num[1];
      const speed = s.hasLast ? Math.hypot(s.t.x - x0, s.t.y - y0) / side / Math.max(frames, 1e-6) : 0;
      const strength = Math.min(speed * speed * v.speedGain, 1);
      const every = v.every;
      const clock = every > 0;
      let due = clock ? num[3] - ctx.dt : 0;
      for (let k = 0; k < n && due <= 0 && (moved || clock); k++) {
        const before = s.hasLast ? Math.max(-due, 0) : 0;
        const f = 1 - Math.min(before / Math.max(ctx.dt, 1e-6), 1);
        if (moved) {
          const i = s.head;
          const g = s.hasLast ? f : 1;
          ring[i * 4] = g >= 1 ? s.t.x : x0 + (s.t.x - x0) * g;
          ring[i * 4 + 1] = g >= 1 ? s.t.y : y0 + (s.t.y - y0) * g;
          ring[i * 4 + 2] = before * v.rate;
          ring[i * 4 + 3] = strength;
          s.head = (i + 1) % n;
        }
        due = clock && s.hasLast ? due + every : clock ? every : 1;
      }
      num[3] = clock ? Math.max(due, 0) : 0;
      if (moved) {
        num[0] = s.t.x;
        num[1] = s.t.y;
        s.hasLast = true;
      }
      num[2] = moved ? 0 : num[2] + ctx.dt;
      const out = u.points;
      for (let i = 0; i < n; i++) {
        const age = ring[i * 4 + 2] / life;
        const env = Math.sin(Math.max(Math.min(age / rise, (1 - age) / fall), 0) * (Math.PI / 2));
        out[i * 4] = ring[i * 4];
        out[i * 4 + 1] = ring[i * 4 + 1];
        out[i * 4 + 2] = ring[i * 4 + 3] * env;
        out[i * 4 + 3] = ring[i * 4 + 2] / v.rate;
      }
      cpu.idleFor = num[2];
      cpu.lifetime = life / v.rate;
    },
    detach: (s) => s.t.off()
  }
});
var scroll = /* @__PURE__ */ defineStdSignal({
  name: "std/scroll",
  uniforms: () => ({ progress: "float", velocity: "float" }),
  cpu: { progress: 0 },
  hooks: {
    attach: () => {
      const s = {
        dirty: true,
        first: true,
        off: () => {
          removeEventListener("scroll", mark);
          removeEventListener("resize", mark);
        }
      };
      const mark = () => {
        s.dirty = true;
      };
      addEventListener("scroll", mark, { passive: true });
      addEventListener("resize", mark, { passive: true });
      return s;
    },
    update: (s, ctx, u, cpu) => {
      const progress = u.progress;
      const velocity = u.velocity;
      if (!s.dirty) {
        velocity[0] = 0;
        return;
      }
      s.dirty = false;
      const r = ctx.canvas.getBoundingClientRect();
      const h = innerHeight;
      const next = Math.min(Math.max((h - r.top) / (h + r.height), 0), 1);
      velocity[0] = !s.first && ctx.dt > 0 ? (next - progress[0]) / ctx.dt : 0;
      s.first = false;
      progress[0] = next;
      cpu.progress = next;
    },
    detach: (s) => s.off()
  }
});
var drops = /* @__PURE__ */ defineStdSignal({
  name: "std/drops",
  params: {
    /** Number of recent drops kept. */
    size: /* @__PURE__ */ p25.int(8, { min: 1, max: 32, structural: true }),
    /** Shortest time between drops from pointer moves; 0 turns move drops off. */
    interval: /* @__PURE__ */ p25.float(0.25, { min: 0, unit: "s" }),
    /** Strength of a drop made by moving the pointer; a press gives 1. */
    moveStrength: /* @__PURE__ */ p25.float(0.35, { min: 0, max: 1 })
  },
  uniforms: (v) => ({ points: { type: "vec4", array: v.size } }),
  hooks: {
    enabled: (env) => !env.reducedMotion,
    attach: (ctx) => ({
      t: track(ctx.canvas),
      ring: new Float32Array(ctx.values.size * 4),
      head: 0,
      wasDown: false,
      since: Float64Array.of(NEVER)
    }),
    update: (s, ctx, u) => {
      const v = ctx.values;
      const ring = s.ring;
      const n = ring.length / 4;
      const t = s.t;
      for (let i = 0; i < n; i++) ring[i * 4 + 2] = ring[i * 4 + 2] + ctx.dt;
      s.since[0] = s.since[0] + ctx.dt;
      const press = t.down && !s.wasDown;
      const move = t.moved && t.inside && v.interval > 0 && s.since[0] >= v.interval;
      if (press || move) {
        const i = s.head;
        ring[i * 4] = t.x;
        ring[i * 4 + 1] = t.y;
        ring[i * 4 + 2] = 0;
        ring[i * 4 + 3] = press ? 1 : v.moveStrength;
        s.head = (i + 1) % n;
        s.since[0] = 0;
      }
      t.moved = false;
      s.wasDown = t.down;
      u.points.set(ring);
    },
    detach: (s) => s.t.off()
  }
});

// src/simulations.ts
import { p as p26, random as random4 } from "@flecker/core";
var scatter = /* @__PURE__ */ defineStdSimulation({
  name: "std/scatter",
  params: {
    /** Push a full touch gives per `1/rate` s, before jitter scaling. */
    impulsePx: /* @__PURE__ */ p26.float(1.5, { min: 0, unit: "px" }),
    /** Width of the Gaussian around each trail point, relative to minSide. */
    radius: /* @__PURE__ */ p26.float(0.0625, { min: 1e-3 }),
    /** Impulse factor every particle gets, before its random `jitter` adds more. */
    jitterBase: /* @__PURE__ */ p26.float(0.5, { min: 0 }),
    /** Fraction of the offset kept per `1/rate` s. */
    damping: /* @__PURE__ */ p26.float(0.96, { min: 0, max: 1 }),
    /** Fraction of the highlight kept per `1/rate` s. */
    highlightDecay: /* @__PURE__ */ p26.float(0.95, { min: 0, max: 1 }),
    /** Frames per second that `damping`, `highlightDecay` and `impulsePx` are measured in. */
    rate: /* @__PURE__ */ p26.float(60, { min: 1 }),
    /** Time without pointer movement before the simulation sleeps. */
    sleepAfter: /* @__PURE__ */ p26.float(3, { min: 0, unit: "s" })
  },
  children: { trail: { kind: "signal", type: "std/pointerTrail" } },
  attributes: { scatterAngle: /* @__PURE__ */ random4() },
  requires: [pi],
  hooks: {
    sleepWhen: ({ values, signals }) => (signals.trail?.idleFor ?? Number.POSITIVE_INFINITY) > values.sleepAfter
  },
  glsl: (
    /* glsl */
    `
vec4 $fn(vec4 prev, Attribs a, vec2 s, float dt) {
  float r = $p.radius * $view.z;
  float touch = 0.0;
  for (int i = 0; i < $s.trail.points.length(); i++) {
    vec3 q = $s.trail.points[i].xyz;
    vec2 d = (s - q.xy) / r;
    touch += q.z * exp(-0.5 * dot(d, d));
  }
  touch = min(touch, 1.0);
  float k = dt * $p.rate;
  float ang = $a.scatterAngle * 2.0 * $helper(pi)();
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 off = prev.xy * pow($p.damping, k) + dir * touch * ($p.jitterBase + $a.jitter) * $p.impulsePx * k;
  float hl = max(touch, prev.z * pow($p.highlightDecay, k));
  return vec4(off, hl, 0.0);
}`
  )
});
function settleTime(v) {
  const w = 2 * Math.PI * v.frequency / 2 ** (v.massSpread / 4);
  const z = v.dampingRatio;
  const rate = z < 1 ? z * w : w * (z - Math.sqrt(z * z - 1));
  const reach = v.maxSpeed / w;
  return Math.log(Math.max(reach / v.settlePx, 1)) / Math.max(rate, 1e-9);
}
var spring = /* @__PURE__ */ defineStdSimulation({
  name: "std/spring",
  params: {
    /** How fast the spring answers, in Hz, for a particle of mass 1. */
    frequency: /* @__PURE__ */ p26.float(3, { min: 0.01 }),
    /** 1 returns without overshoot; below 1 overshoots and wobbles; above 1 creeps. */
    dampingRatio: /* @__PURE__ */ p26.float(0.5, { min: 0 }),
    /** Acceleration away from the pointer's path, per unit of trail strength. */
    push: /* @__PURE__ */ p26.float(2e4, { min: 0 }),
    /** Width of the path's reach, relative to minSide. */
    falloff: /* @__PURE__ */ p26.float(0.06, { min: 1e-3 }),
    /** Acceleration along the pointer's motion: the wake. */
    drag: /* @__PURE__ */ p26.float(1e4, { min: 0 }),
    /** Acceleration away from the path on each side, across the pointer's motion: eddies. */
    swirl: /* @__PURE__ */ p26.float(6e3, { min: 0 }),
    /** Spread of seeded masses: 0 gives every particle mass 1; s gives 2^−s to 2^s. */
    massSpread: /* @__PURE__ */ p26.float(0.5, { min: 0 }),
    /** Cap on a particle's speed. */
    maxSpeed: /* @__PURE__ */ p26.float(4e3, { min: 0 }),
    /** Trail points recorded further apart than this are not joined into a segment. */
    maxGap: /* @__PURE__ */ p26.float(0.1, { min: 0, unit: "s" }),
    /** Sub-steps per second the pointer's force is held over (each at most `1 / subRate` s). */
    subRate: /* @__PURE__ */ p26.float(120, { min: 1 }),
    /** Most sub-steps in a frame. */
    subSteps: /* @__PURE__ */ p26.int(4, { min: 1, max: 8 }),
    /** Longest frame a step integrates; a stalled tab resumes from here. */
    dtMax: /* @__PURE__ */ p26.float(0.1, { min: 0, unit: "s" }),
    /** Offset under which a particle counts as settled, for sleeping. */
    settlePx: /* @__PURE__ */ p26.float(0.5, { min: 1e-3, unit: "px" }),
    /** Distance of the damping ratio from 1 inside which the critically damped step is used. */
    criticalBand: /* @__PURE__ */ p26.float(1e-3, { min: 0 })
  },
  children: { trail: { kind: "signal", type: "std/pointerTrail" } },
  attributes: { springMass: /* @__PURE__ */ random4() },
  requires: [pi, oscillate],
  hooks: {
    sleepWhen: ({ values, signals }) => (signals.trail?.idleFor ?? Number.POSITIVE_INFINITY) > (signals.trail?.lifetime ?? 0) + settleTime(values)
  },
  glsl: (
    /* glsl */
    `
vec4 $fn(vec4 prev, Attribs a, vec2 s, float dt) {
  float t = clamp(dt, 0.0, $p.dtMax);
  int n = int(clamp(ceil(t * $p.subRate), 1.0, float($p.subSteps)));
  float h = t / float(n);
  float mass = exp2($p.massSpread * (2.0 * $a.springMass - 1.0));
  // \u03C9 falls with the fourth root of mass: a held push moves heavy particles less.
  float w = 2.0 * $helper(pi)() * $p.frequency / sqrt(sqrt(mass));
  float r = $p.falloff * $view.z;
  int m = $s.trail.points.length();
  vec2 x = prev.xy;
  vec2 v = prev.zw;
  for (int i = 0; i < n; i++) {
    vec2 q = s + x;
    vec2 acc = vec2(0.0);
    // Each segment runs from a point back to the one recorded before it (the previous slot).
    for (int k = 0; k < m; k++) {
      vec4 p1 = $s.trail.points[k];
      vec4 p0 = $s.trail.points[(k + m - 1) % m];
      float gap = p0.w - p1.w;
      float st = (p0.z + p1.z) / 2.0;
      vec2 sg = p1.xy - p0.xy;
      float len = length(sg);
      if (gap <= 0.0 || gap > $p.maxGap || st <= 0.0 || len <= 0.0) continue;
      vec2 hd = sg / len;
      vec2 rel = q - p0.xy;
      float along = dot(rel, hd);
      float across = hd.x * rel.y - hd.y * rel.x;
      float aa = sqrt(across * across + r * r);
      float wgt = st * (r / aa) * (atan((len - along) / aa) + atan(along / aa));
      vec2 dd = q - (p0.xy + clamp(along, 0.0, len) * hd);
      vec2 away = dd / max(length(dd), 1.0);
      acc += wgt * ($p.push * away + $p.drag * hd + $p.swirl * sign(across) * vec2(-hd.y, hd.x));
    }
    vec2 eq = acc / mass / (w * w);
    vec2 ox = $helper(oscillate)(x.x, v.x, eq.x, w, $p.dampingRatio, h, $p.criticalBand);
    vec2 oy = $helper(oscillate)(x.y, v.y, eq.y, w, $p.dampingRatio, h, $p.criticalBand);
    x = vec2(ox.x, oy.x);
    v = vec2(ox.y, oy.y);
    float sp = length(v);
    if (sp > $p.maxSpeed) v *= $p.maxSpeed / sp;
  }
  return vec4(x, v);
}`
  )
});
export {
  aizawa,
  aizawaOrbit,
  backdrop,
  braid,
  curl,
  depthPoint,
  displace,
  drift,
  drops,
  flatPoint,
  flow,
  galaxy,
  glowPoint,
  grid,
  hash,
  image,
  imagePoints,
  intro,
  lemniscate,
  light,
  linear,
  lorenz,
  lorenzOrbit,
  mesh,
  meshNormals,
  meshPoints,
  noise,
  oscillate,
  path,
  pathPoints,
  pi,
  point,
  pointer,
  pointerTrail,
  polarLerp,
  ramp,
  repel,
  ripple,
  rotate,
  rotateX,
  rotateY,
  rotateZ,
  saddle,
  scale,
  scatter,
  screenField,
  scroll,
  sequence,
  shape,
  shell,
  sphere,
  spring,
  streams,
  text,
  textPoints,
  thomas,
  thomasOrbit,
  translate,
  viewport,
  vortex,
  waves
};
//# sourceMappingURL=index.js.map