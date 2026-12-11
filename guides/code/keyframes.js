import { defineScene, screen } from '@flecker/core';
import { backdrop } from '@flecker/std';
import { mount } from '@flecker/vanilla';
import { centre, check, ready } from './check.js';

// #region timeline
const scene = defineScene({
  name: 'guide/dusk',
  clock: { loop: { duration: 8 } },
  passes: [screen(backdrop({ inner: '#3b6ea8', outer: '#0b1020' }))],
  timeline: {
    // param path: [time in seconds, value, ease?] keys
    'passes.0.layers.0.inner': [
      [0, '#3b6ea8'],
      [4, '#e07a5f', 'easeInOut'],
      [8, '#3b6ea8', 'easeInOut'],
    ],
    'passes.0.layers.0.radius': [
      [0, 0.5],
      [4, 0.9, 'easeInOut'],
      [8, 0.5, 'easeInOut'],
    ],
  },
});
// #endregion

export default async function run(stage) {
  const hero = mount(stage, scene);
  try {
    await ready(hero.player);
    const [r0, , b0] = await centre(await hero.player.poster(0));
    const [r4, , b4] = await centre(await hero.player.poster(4));
    check(b0 > r0 && r4 > b4, `the centre turns from blue (${r0}, ${b0}) to orange (${r4}, ${b4})`);
  } catch (err) {
    hero.unmount();
    throw err;
  }
  return () => hero.unmount();
}
