import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  defineHelper,
  defineLayer,
  definePass,
  defineShape,
  screen,
} from '../src/define/define.js';
import { Registry } from '../src/define/registry.js';
import { type Issue, resolveRef, resolveValues } from '../src/define/resolve.js';
import { defineScene } from '../src/define/scene.js';
import { DEF, STD } from '../src/define/types.js';
import { p } from '../src/params/builders.js';
import { createPlayer } from '../src/runtime/player.js';

const disc = defineLayer({
  name: 'test/disc',
  params: {
    radius: p.float(80, { min: 0 }),
    color: p.color('#5E8484'),
    mode: p.enum(['fill', 'ring'], 'fill'),
  },
  glsl: 'vec4 $fn(vec2 p) { return vec4(0.0); }',
});
const clear = definePass({
  name: 'test/clear',
  params: { level: p.float(0.5, { min: 0, max: 1 }) },
  hooks: { execute: () => {} },
});

describe('define*', () => {
  it('factories return plain refs with the definition hidden', () => {
    const ref = disc({ radius: 20 });
    expect(ref).toEqual({ kind: 'layer', name: 'test/disc', params: { radius: 20 } });
    expect(JSON.parse(JSON.stringify(ref))).toEqual({
      kind: 'layer',
      name: 'test/disc',
      params: { radius: 20 },
    });
    expect(ref[DEF]).toBe(disc.definition);
    expect(Object.isFrozen(disc.definition)).toBe(true);
  });

  it('screen() holds layers in order', () => {
    const s = screen(disc(), disc({ radius: 1 }));
    expect(s.name).toBe('std/screen');
    expect(s.layers.map((l) => l.params)).toEqual([{}, { radius: 1 }]);
  });

  it('defineScene keeps passes and plugins', () => {
    const scene = defineScene({ passes: [clear()], plugins: [disc] });
    expect(scene.passes).toHaveLength(1);
    expect(scene.plugins[0]).toBe(disc.definition);
  });
});

describe('registry', () => {
  it('validates names and refuses conflicting re-registration', () => {
    const r = new Registry();
    expect(r.register(disc)).toEqual({ ok: true });
    expect(r.register(disc)).toEqual({ ok: true });
    const other = defineLayer({ name: 'test/disc', glsl: '' });
    expect(r.register(other).ok).toBe(false);
    expect(r.register(other, { override: true }).ok).toBe(true);
    expect(r.register(defineShape({ name: 'std/mine', glsl: '' })).ok).toBe(false);
    // Standard plugins (@flecker/std) mark themselves and may use std/* (ADR-0022).
    expect(r.register(defineShape({ [STD]: true, name: 'std/mine', glsl: '' })).ok).toBe(true);
    expect(
      r.register(definePass({ [STD]: true, name: 'std/screen', hooks: { execute() {} } } as never))
        .ok,
    ).toBe(false);
    expect(r.register(defineHelper({ name: 'no-scope', glsl: '' })).ok).toBe(false);
    expect(r.get('std/screen')?.name).toBe('std/screen');
  });

  it('resolves JSON refs by name, with paths on failure', () => {
    const r = new Registry();
    r.register(disc);
    const scene = defineScene();
    const errors: Issue[] = [];
    const json = JSON.parse(JSON.stringify(disc()));
    expect(resolveRef(json, 'layer', 'passes.0.layers.0', scene, r, errors)).toBe(disc.definition);
    expect(
      resolveRef(
        { name: 'test/missing', params: {} },
        'layer',
        'passes.0.layers.1',
        scene,
        r,
        errors,
      ),
    ).toBeNull();
    expect(resolveRef(json, 'pass', 'passes.1', scene, r, errors)).toBeNull();
    expect(errors.map((e) => e.path)).toEqual(['passes.0.layers.1', 'passes.1']);
  });

  it('merges overrides over defaults, reporting bad and clamped values', () => {
    const errors: Issue[] = [];
    const warnings: Issue[] = [];
    const v = resolveValues(
      disc.definition.params,
      { radius: -5, color: 7, nope: 1 },
      'passes.0.layers.0',
      errors,
      warnings,
    );
    expect(v).toEqual({ radius: 0, color: '#5E8484', mode: 'fill' });
    expect(errors.map((e) => e.path)).toEqual([
      'passes.0.layers.0.color',
      'passes.0.layers.0.nope',
    ]);
    expect(warnings.map((e) => e.path)).toEqual(['passes.0.layers.0.radius']);
  });
});

describe('typed params (NFR-050)', () => {
  it('derives param paths and value types from the scene', () => {
    const scene = defineScene({ passes: [screen(disc(), disc()), clear()] });
    type M = NonNullable<(typeof scene)['__params']>;
    expectTypeOf<M['passes.0.layers.1.radius']>().toEqualTypeOf<number>();
    expectTypeOf<M['passes.0.layers.0.mode']>().toEqualTypeOf<'fill' | 'ring'>();
    expectTypeOf<M['passes.1.level']>().toEqualTypeOf<number>();
    expectTypeOf<keyof M>().toEqualTypeOf<
      | 'passes.0.layers.0.radius'
      | 'passes.0.layers.0.color'
      | 'passes.0.layers.0.mode'
      | 'passes.0.layers.1.radius'
      | 'passes.0.layers.1.color'
      | 'passes.0.layers.1.mode'
      | 'passes.1.level'
    >();
    // @ts-expect-error wrong override type
    disc({ radius: 'big' });
    // @ts-expect-error unknown enum value
    disc({ mode: 'dots' });
  });
});

describe('typed player params (NFR-050)', () => {
  it('player.params.set checks paths and value types', () => {
    const scene = defineScene({ passes: [screen(disc()), clear()] });
    // Type-level only: never called.
    const check = (canvas: HTMLCanvasElement) => {
      const player = createPlayer(canvas, scene);
      player.params.set('passes.0.layers.0.radius', 3);
      player.params.set('passes.0.layers.0.mode', 'ring');
      player.params.set('passes.1.level', 0.2);
      expectTypeOf(player.params.get('passes.0.layers.0.color')).toEqualTypeOf<
        string | undefined
      >();
      // @ts-expect-error unknown path
      player.params.set('passes.0.layers.2.radius', 3);
      // @ts-expect-error wrong value type
      player.params.set('passes.0.layers.0.radius', '3');
      // @ts-expect-error not an enum value
      player.params.set('passes.0.layers.0.mode', 'dots');
      player.params.subscribe('passes.1.level', (v) => expectTypeOf(v).toEqualTypeOf<number>());
    };
    expect(typeof check).toBe('function');
  });
});
