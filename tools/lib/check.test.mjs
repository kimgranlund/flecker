import assert from 'node:assert/strict';
import { test } from 'node:test';
import { additiveWarning, frameStats, MIN_LIT, passes } from './check.mjs';

// Passes as sceneToJSON writes them.
const draw = (look) => ({
  kind: 'pass',
  name: 'std/draw',
  set: 'a',
  look: { kind: 'look', name: look },
});
const screen = {
  kind: 'pass',
  name: 'std/screen',
  layers: [{ kind: 'layer', name: 'std/backdrop' }],
};

test('additiveWarning: a draw with no screen pass before it warns, naming its looks', () => {
  assert.match(
    additiveWarning({ passes: [draw('std/ramp'), draw('std/glowPoint')] }),
    /std\/ramp, std\/glowPoint/,
  );
  assert.equal(additiveWarning({ passes: [screen, draw('std/ramp')] }), null);
  assert.match(additiveWarning({ passes: [draw('std/ramp'), screen] }), /no screen pass/);
  assert.equal(additiveWarning({ passes: [screen] }), null);
  assert.equal(additiveWarning({}), null);
});

test('additiveWarning reads the gallery scenes as they are', async () => {
  const { readFileSync } = await import('node:fs');
  for (const id of ['galaxy', 'dandelion', 'portrait', 'wordmark']) {
    const json = JSON.parse(
      readFileSync(new URL(`../../examples/m7/${id}.json`, import.meta.url), 'utf8'),
    );
    assert.equal(additiveWarning(json), null, id);
  }
  // The same scene without its backdrop warns.
  const json = JSON.parse(
    readFileSync(new URL('../../examples/m7/dandelion.json', import.meta.url), 'utf8'),
  );
  assert.match(additiveWarning({ ...json, passes: json.passes.slice(1) }), /std\/ramp/);
});

test('frameStats: median and longest gap', () => {
  assert.deepEqual(frameStats([0, 16, 33, 50, 100]), { frames: 5, medianMs: 17, maxMs: 50 });
  assert.deepEqual(frameStats([5]), { frames: 1, medianMs: null, maxMs: null });
});

test('passes needs no errors and more than the minimum lit', () => {
  assert.ok(passes({ errors: [], lit: MIN_LIT + 0.01 }));
  assert.ok(!passes({ errors: [], lit: MIN_LIT }));
  assert.ok(!passes({ errors: ['x'], lit: 0.5 }));
});
