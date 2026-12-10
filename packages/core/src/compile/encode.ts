import type { PassIR, ProgramIR } from './ir.js';
import { hash } from './ir.js';

/**
 * sRGB encoding (color-and-blending spec). `pp_encode` takes premultiplied linear colour and
 * returns premultiplied sRGB. Light beyond the alpha-covered part (additive looks return
 * alpha 0) is encoded on its own: exact for either part alone, approximate where they mix.
 */
export const ENCODE_GLSL = `vec3 pp_srgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec4 pp_encode(vec4 c) {
  float a = clamp(c.a, 0.0, 1.0);
  vec3 inside = min(max(c.rgb, vec3(0.0)), vec3(a));
  vec3 light = max(c.rgb, vec3(0.0)) - inside; // exactly 0 when rgb <= alpha
  vec3 covered = a > 0.0 ? inside / a : vec3(0.0);
  return vec4(pp_srgb(covered) * a + pp_srgb(light), a);
}`;

/**
 * How a screen or draw program writes `c`: linear as is when a present pass encodes at the
 * end (ADR-0007), else encoded per draw.
 */
export function writeColor(linear: boolean, c: string): string {
  return linear ? `outColor = ${c};` : `outColor = pp_encode(${c});`;
}

const PRESENT_VERTEX = `#version 300 es
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  gl_Position = vec4(c, 0.0, 1.0);
}
`;

const PRESENT_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uScene;
out vec4 outColor;
${ENCODE_GLSL}
void main() {
  outColor = pp_encode(texelFetch(uScene, ivec2(gl_FragCoord.xy), 0));
}
`;

/** The present pass (ADR-0007): the linear scene target, encoded to sRGB onto the canvas. */
export function presentPass(): { pass: PassIR; program: ProgramIR } {
  const program: ProgramIR = {
    id: hash(`${PRESENT_VERTEX}\u0000${PRESENT_FRAGMENT}`),
    lang: 'glsl300es',
    vertex: PRESENT_VERTEX,
    fragment: PRESENT_FRAGMENT,
    sourceMap: [],
  };
  const pass: PassIR = {
    id: 'present',
    kind: 'present',
    program: program.id,
    primitive: 'fullscreen',
    blend: 'none',
    uniforms: [],
    builtins: [],
    phases: [],
    reads: ['screen'],
    writes: [],
  };
  return { pass, program };
}
