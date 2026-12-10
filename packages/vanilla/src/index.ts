// @flecker/vanilla: mount a player into an element (adapters spec, FR-080, ADR-0001). It creates
// the canvas, forwards options and destroys on unmount; the player owns everything else.
import { createPlayer, type Player, type PlayerOptions, type Scene } from '@flecker/core';

/** What `mount` returns. */
export interface Mounted<M = Record<string, unknown>> {
  /** The player: params, events, `setScene`. */
  readonly player: Player<M>;
  /** The canvas `mount` created. */
  readonly canvas: HTMLCanvasElement;
  /** Destroy the player and remove the canvas. Safe to call twice. */
  unmount(): void;
}

/**
 * Mount `scene` into `element`: a canvas filling it (`position: absolute; inset: 0`), and a
 * player with `options` (`poster` is shown when WebGL2 is unavailable). A statically
 * positioned element becomes `position: relative` until unmount. Never throws.
 *
 * @example
 * ```ts
 * import { mount } from '@flecker/vanilla';
 * const hero = mount(document.querySelector('#hero')!, scene, { poster: '/hero.png' });
 * hero.player.on('ready', revealCopy);
 * hero.unmount();
 * ```
 */
export function mount<M>(
  element: HTMLElement,
  scene: Scene<M>,
  options: PlayerOptions = {},
): Mounted<M> {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  // A missing element still gets a player (on a detached canvas) rather than a throw.
  const host = element instanceof HTMLElement ? element : null;
  const positioned = host !== null && getComputedStyle(host).position === 'static';
  if (positioned && host) host.style.position = 'relative';
  host?.appendChild(canvas);
  const player = createPlayer(canvas, scene, options) as Player<M>;
  let done = false;
  return {
    player,
    canvas,
    unmount() {
      if (done) return;
      done = true;
      player.destroy();
      canvas.remove();
      if (positioned && host) host.style.position = '';
    },
  };
}
