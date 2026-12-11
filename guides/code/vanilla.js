// #region imports
import { defineScene, draw, particles, pipe } from '@flecker/core';
import { depthPoint, rotate, scale, shape, sphere } from '@flecker/std';
import { mount } from '@flecker/vanilla';
// #endregion
import { ready } from './check.js';

// #region scene
const scene = defineScene({
  name: 'guide/sphere',
  particles: {
    main: particles({
      count: 20_000,
      position: pipe(
        shape(sphere()),
        rotate({ x: 0.3, spin: 0.2 }),
        scale(0.35, { of: 'minSide' }),
      ),
    }),
  },
  passes: [draw('main', depthPoint({ color: '#cfe8ff', size: 1.5 }))],
});
// #endregion

export default async function run(stage) {
  // #region mount
  const hero = mount(stage, scene);
  hero.player.on('error', (err) => console.warn(`${err.path}: ${err.message}`));
  hero.player.on('ready', () => stage.classList.add('is-ready'));
  // #endregion
  try {
    await ready(hero.player);
  } catch (err) {
    hero.unmount();
    throw err;
  }
  // #region unmount
  return () => hero.unmount();
  // #endregion
}
