import { defineScene, draw, particles, pipe } from '@flecker/core';
import { flatPoint, scale, shape, sphere } from '@flecker/std';
import { mount } from '@flecker/vanilla';
import { check, ready } from './check.js';

const scene = defineScene({
  name: 'guide/params',
  particles: {
    main: particles({
      count: 8000,
      position: pipe(shape(sphere()), scale(0.3, { of: 'minSide' })),
    }),
  },
  passes: [draw('main', flatPoint({ color: '#9ee6cf', size: 1.5 }))],
});

export default async function run(stage) {
  const hero = mount(stage, scene);
  try {
    await ready(hero.player);
    // #region params
    const { params } = hero.player;
    params.get('passes.0.look.size'); // 1.5
    params.set('passes.0.look.size', 3);
    params.set('passes.0.look.color', '#ffd59e');
    const stop = params.subscribe('passes.0.look.size', (size) => console.log('size', size));
    // #endregion
    check(params.get('passes.0.look.size') === 3, 'set changes a value');
    stop();
    // #region preset
    const preset = params.toJSON(); // { version: 1, scene: 'guide/params', params: { … } }
    localStorage.setItem('look', JSON.stringify(preset));
    params.set('passes.0.look.size', 1);
    params.load(localStorage.getItem('look')); // size is 3 again
    // #endregion
    localStorage.removeItem('look');
    check(preset.scene === 'guide/params', 'a preset names its scene');
    check(params.get('passes.0.look.size') === 3, 'load restores a preset');
    check(params.get('passes.0.look.color') === '#ffd59e', 'load restores a colour');
  } catch (err) {
    hero.unmount();
    throw err;
  }
  return () => hero.unmount();
}
