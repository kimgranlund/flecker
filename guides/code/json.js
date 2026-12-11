import { loadScene, registry, sceneToJSON } from '@flecker/core';
import { registerStd } from '@flecker/std/register';
import { mount } from '@flecker/vanilla';
import { check, ready } from './check.js';

export default async function run(stage) {
  // #region load
  // JSON names plugins, so register the ones it may use before loading it.
  registerStd(registry);
  const text = await (await fetch(new URL('./rings.json', import.meta.url))).text();
  const result = loadScene(text);
  if (!result.ok) {
    for (const issue of result.issues) console.warn(`${issue.path}: ${issue.message}`);
    return () => {};
  }
  const hero = mount(stage, result.scene);
  // #endregion
  check(result.ok, 'rings.json loads');
  try {
    await ready(hero.player);
    // #region save
    const saved = JSON.stringify(sceneToJSON(result.scene), null, 2);
    // #endregion
    check(loadScene(saved).ok, 'the saved scene loads again');
    check(JSON.parse(saved).name === 'guide/rings', 'the saved scene keeps its name');
  } catch (err) {
    hero.unmount();
    throw err;
  }
  return () => hero.unmount();
}
