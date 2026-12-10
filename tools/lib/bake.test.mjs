import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { diffPreset, readPreset, report, same } from './bake.mjs';

const tiers = (high, medium = high, low = medium) => ({
  high: new Map(Object.entries(high)),
  medium: new Map(Object.entries(medium)),
  low: new Map(Object.entries(low)),
});

test('same: numbers within rounding, hex colours in any case, arrays by element', () => {
  assert.ok(same(0.1 + 0.2, 0.3));
  assert.ok(!same(0.3, 0.31));
  assert.ok(same('#FFF6DC', '#fff6dc'));
  assert.ok(!same('Drift', 'drift'));
  assert.ok(same([1, '#AA0000'], [1, '#aa0000']));
  assert.ok(!same([1, 2], [1, 2, 3]));
  assert.ok(same(true, true) && !same(true, false));
});

test('readPreset takes params.toJSON() and refuses anything else', () => {
  assert.deepEqual(readPreset('{"version":1,"params":{"a":1}}').preset.params, { a: 1 });
  assert.match(readPreset('{').error, /not JSON/);
  assert.match(readPreset('{"version":2,"params":{}}').error, /expected a preset/);
  assert.match(readPreset('{"version":1,"params":[]}').error, /expected a preset/);
});

test('diffPreset lists changed and unknown paths and counts the rest', () => {
  const scene = tiers({ 'passes.0.look.alpha': 0.4, 'passes.0.look.from': '#FFF6DC', 'x.hold': 3 });
  const d = diffPreset(scene, {
    version: 1,
    params: { 'passes.0.look.alpha': 0.32, 'passes.0.look.from': '#fff6dc', 'x.hold': 3, 'y.z': 1 },
  });
  assert.deepEqual(d.changed, [{ path: 'passes.0.look.alpha', old: 0.4, new: 0.32 }]);
  assert.deepEqual(d.unknown, ['y.z']);
  assert.equal(d.same, 2);
  assert.deepEqual(report(d), [
    '  passes.0.look.alpha: 0.4 → 0.32',
    '  y.z: not in this scene',
    '1 changed, 1 not in the scene, 2 as the scene sets them',
  ]);
});

test('a param set with tier() matches any tier and reports every tier when changed', () => {
  const scene = tiers({ size: 2 }, { size: 1.5 }, { size: 1 });
  assert.equal(diffPreset(scene, { version: 1, params: { size: 1.5 } }).changed.length, 0);
  const d = diffPreset(scene, { version: 1, params: { size: 3 } });
  assert.deepEqual(d.changed, [
    { path: 'size', old: { tier: { high: 2, medium: 1.5, low: 1 } }, new: 3 },
  ]);
  assert.equal(report(d)[0], '  size: tier(high 2, medium 1.5, low 1) → 3');
});

test('bake-preset compiles a real scene: a match passes --check, a change fails it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pp-bake-'));
  const run = (params, ...flags) => {
    const file = join(dir, 'preset.json');
    writeFileSync(file, JSON.stringify({ version: 1, scene: 'showcase/galaxy', params }));
    try {
      return {
        code: 0,
        out: execFileSync('node', ['tools/bake-preset.mjs', 'scenes/galaxy.ts', file, ...flags], {
          encoding: 'utf8',
          stdio: 'pipe',
        }),
      };
    } catch (err) {
      return { code: err.status, out: `${err.stdout}${err.stderr}` };
    }
  };
  try {
    const out = join(dir, 'galaxy.json');
    const ok = run({ 'passes.1.look.alpha': 0.03 }, '--check', '--out', out);
    assert.equal(ok.code, 0, ok.out);
    assert.match(ok.out, /0 changed, 0 not in the scene, 1 as the scene sets them/);
    assert.match(ok.out, new RegExp(`wrote ${out}`));
    const changed = run({ 'passes.1.look.alpha': 0.25 }, '--check', '--out', out);
    assert.equal(changed.code, 1);
    assert.match(changed.out, /passes\.1\.look\.alpha: 0\.03 → 0\.25/);
    assert.equal(run({ 'passes.1.look.alpha': 0.25 }).code, 0, 'without --check it only lists');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
