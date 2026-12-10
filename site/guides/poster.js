import { defineScene, draw, particles, pipe } from '@flecker/core';
import { braid, depthPoint, rotate, scale, shape } from '@flecker/std';
import { mount } from '@flecker/vanilla';
import { check, ready } from './check.js';

const scene = defineScene({
  name: 'guide/poster',
  particles: {
    main: particles({
      count: 20_000,
      position: pipe(shape(braid()), rotate({ spin: 0.3 }), scale(0.3, { of: 'minSide' })),
    }),
  },
  passes: [draw('main', depthPoint({ color: '#cfe8ff' }))],
});

export default async function run(stage) {
  const hero = mount(stage, scene);
  let url = '';
  try {
    await ready(hero.player);
    // #region poster
    // The frame at 2 s, 640 × 360 CSS px at DPR 2, rendered off screen as a PNG.
    const blob = await hero.player.poster(2, { width: 640, height: 360, dpr: 2 });
    if (blob) {
      const img = document.createElement('img');
      img.src = url = URL.createObjectURL(blob);
      img.alt = 'The scene at 2 seconds';
      // #endregion
      img.className = 'absolute bottom-3 end-3 w-1/3 rounded-sm border border-neutral-6';
      stage.append(img);
    }
    check(blob?.type === 'image/png', 'poster is a PNG');
    const bmp = await createImageBitmap(blob);
    check(
      bmp.width === 1280 && bmp.height === 720,
      `poster is 1280 × 720 (${bmp.width} × ${bmp.height})`,
    );
  } catch (err) {
    hero.unmount();
    throw err;
  }
  return () => {
    hero.unmount();
    stage.querySelector('img')?.remove();
    URL.revokeObjectURL(url);
  };
}
