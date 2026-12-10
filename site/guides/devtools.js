import { defineScene, draw, particles, pipe } from '@flecker/core';
import { attachDevtools } from '@flecker/devtools';
import { depthPoint, rotate, scale, sequence, shell, sphere } from '@flecker/std';
import { mount } from '@flecker/vanilla';
import { check, ready } from './check.js';

const scene = defineScene({
  name: 'guide/devtools',
  particles: {
    main: particles({
      count: 16_000,
      position: pipe(
        sequence([sphere(), shell({ coils: 2 })], { hold: 2, blend: 1 }),
        rotate({ x: 0.4, spin: 0.2 }),
        scale(0.3, { of: 'minSide' }),
      ),
    }),
  },
  passes: [draw('main', depthPoint({ color: '#ffd59e' }))],
});

export default async function run(stage) {
  const hero = mount(stage, scene);
  let tools = null;
  try {
    await ready(hero.player);
    // #region attach
    tools = attachDevtools(hero.player, { parent: stage, collapsed: true, panel: 'params' });
    // #endregion
    const tabs = tools.element.shadowRoot.querySelectorAll('nav[role="tablist"] > [role="tab"]');
    check(tabs.length === 6, `six panels (${tabs.length})`);
  } catch (err) {
    tools?.detach();
    hero.unmount();
    throw err;
  }
  // #region detach
  return () => {
    tools.detach();
    hero.unmount();
  };
  // #endregion
}
