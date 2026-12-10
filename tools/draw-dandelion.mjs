// Draws the two original SVGs the Dandelion gallery scene samples (scenes/dandelion.ts):
// dandelion-lines.svg (stem, seed filaments and tufts, for std/pathPoints) and
// dandelion-shade.svg (the head in tone, for std/imagePoints). Seeded, so a re-run writes
// the same files. Usage: node tools/draw-dandelion.mjs examples/m7
import { writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'examples/m7';
let s = 7;
const rnd = () => {
  s = (s * 1664525 + 1013904223) >>> 0;
  return s / 2 ** 32;
};
const f = (n) => +n.toFixed(2);
const C = [50, 36];
const N = 54;
const lines = ['<path id="stem" d="M50 39.5C51.5 58 44.5 76 47 99"/>'];
for (let i = 0; i < N; i++) {
  const a = -Math.PI / 2 + (i / N) * Math.PI * 2 + (rnd() - 0.5) * 0.08;
  const down = Math.max(0, Math.sin(a)); // shorter towards the stem
  const L = 22 + rnd() * 3 - down * 5;
  const [x0, y0] = [C[0] + Math.cos(a) * 3.2, C[1] + Math.sin(a) * 3.2];
  const [x1, y1] = [C[0] + Math.cos(a) * L, C[1] + Math.sin(a) * L];
  let d = `M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}`;
  for (let k = 0; k < 7; k++) {
    const b = a + (k / 6 - 0.5) * 1.9;
    const l = 3.4 + rnd() * 1.2;
    d += `M${f(x1)} ${f(y1)}l${f(Math.cos(b) * l)} ${f(Math.sin(b) * l)}`;
  }
  lines.push(`<path d="${d}"/>`);
}
lines.push(`<circle cx="${C[0]}" cy="${C[1]}" r="3.2"/>`);
writeFileSync(
  `${out}/dandelion-lines.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none" stroke="#fff" stroke-width="0.4">
<title>A dandelion clock in line: stem, seed filaments and their tufts (original drawing for Flecker)</title>
${lines.join('\n')}
</svg>
`,
);
writeFileSync(
  `${out}/dandelion-shade.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<title>A dandelion clock in tone: a soft sphere of seeds, its core and stem (original drawing for Flecker)</title>
<defs><radialGradient id="head">
<stop offset="0" stop-color="#9aa" stop-opacity="0.08"/>
<stop offset="0.55" stop-color="#cdd" stop-opacity="0.18"/>
<stop offset="0.86" stop-color="#fff" stop-opacity="0.7"/>
<stop offset="1" stop-color="#fff" stop-opacity="0"/>
</radialGradient></defs>
<circle cx="50" cy="36" r="28" fill="url(#head)"/>
<circle cx="50" cy="36" r="3.6" fill="#887"/>
<path d="M50 39.5C51.5 58 44.5 76 47 99" fill="none" stroke="#786" stroke-width="0.9"/>
</svg>
`,
);
