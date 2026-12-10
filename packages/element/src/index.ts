// @flecker/element: <flecker-player> (adapters spec, FR-081, ADR-0001). Attributes become a
// scene, a preset and params; player events become DOM events. No lifecycle logic here.
import {
  createPlayer,
  loadScene,
  type Player,
  type PlayerError,
  type PlayerOptions,
  type Scene,
} from '@flecker/core';

const PARAM = 'param-';

/** Parse an attribute value: JSON when it parses (numbers, booleans, arrays), else the string. */
function value(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * `<flecker-player>`: a player in a custom element (FR-081).
 *
 * - `src`: URL of a JSON scene (`loadScene`); plugins it names must be registered first
 *   (`registerStd(registry)` for `std/*`). Or set the `scene` property to a scene object.
 * - `preset`: URL of a params preset, loaded once the scene is ready.
 * - `param-<path>`: one param each, such as `param-passes.2.look.color="#ffffff"`.
 * - `poster`, `tier`: forwarded to `createPlayer`.
 * - Events: `flecker-ready` (`detail`: timeline time), `flecker-error` (`detail`: the error),
 *   `flecker-tier` (`detail`: the tier).
 *
 * @example
 * ```html
 * <script type="module">
 *   import { registry } from '@flecker/core';
 *   import { registerStd } from '@flecker/std/register';
 *   import '@flecker/element/define';
 *   registerStd(registry);
 * </script>
 * <flecker-player src="/scenes/hero.json" param-passes.2.look.alpha="0.4"></flecker-player>
 * ```
 */
export class FleckerPlayerElement extends HTMLElement {
  static readonly observedAttributes = ['src', 'preset'];
  /** The player, once a scene has been mounted. */
  player: Player | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private watcher: MutationObserver | null = null;
  private sceneValue: Scene | null = null;
  private loads = 0;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML =
      '<style>:host{display:block;position:relative}canvas{position:absolute;inset:0;width:100%;height:100%;display:block}</style>';
  }

  /** The scene shown. Setting it replaces `src`'s scene. */
  get scene(): Scene | null {
    return this.sceneValue;
  }
  set scene(scene: Scene | null) {
    this.loads++; // a pending `src` load must not overwrite this
    this.show(scene);
  }

  connectedCallback(): void {
    this.watcher = new MutationObserver((records) => {
      for (const r of records) {
        const name = r.attributeName ?? '';
        if (name.startsWith(PARAM)) this.applyParam(name);
      }
    });
    this.watcher.observe(this, { attributes: true });
    if (this.sceneValue) this.show(this.sceneValue);
    else void this.loadSrc();
  }

  disconnectedCallback(): void {
    this.watcher?.disconnect();
    this.watcher = null;
    this.player?.destroy();
    this.player = null;
    this.canvas?.remove();
    this.canvas = null;
  }

  attributeChangedCallback(name: string, old: string | null, next: string | null): void {
    if (old === next || !this.isConnected) return;
    if (name === 'src') void this.loadSrc();
    else if (name === 'preset') void this.loadPreset();
  }

  private async loadSrc(): Promise<void> {
    const src = this.getAttribute('src');
    if (!src) return;
    const id = ++this.loads;
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const r = loadScene(await res.text());
      if (id !== this.loads) return;
      if (!r.ok) {
        for (const i of r.issues) this.emit('flecker-error', { path: i.path, message: i.message });
        return;
      }
      this.show(r.scene);
    } catch (err) {
      if (id === this.loads) this.emit('flecker-error', { path: 'src', message: String(err) });
    }
  }

  private async loadPreset(): Promise<void> {
    const url = this.getAttribute('preset');
    const player = this.player;
    if (!url || !player) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const text = await res.text();
      if (this.player === player) player.params.load(text);
    } catch (err) {
      this.emit('flecker-error', { path: 'preset', message: String(err) });
    }
  }

  private show(scene: Scene | null): void {
    this.sceneValue = scene;
    if (!this.isConnected) return;
    if (!scene) {
      this.disconnectedCallback();
      return;
    }
    if (this.player) {
      void this.player.setScene(scene).then(() => this.applyParams());
      return;
    }
    const canvas = document.createElement('canvas');
    this.shadowRoot?.appendChild(canvas);
    this.canvas = canvas;
    const options: PlayerOptions = {};
    const poster = this.getAttribute('poster');
    if (poster) options.poster = poster;
    const tier = this.getAttribute('tier');
    if (tier === 'low' || tier === 'medium' || tier === 'high') options.tier = tier;
    const player = createPlayer(canvas, scene, options);
    this.player = player;
    player.on('ready', (t) => this.emit('flecker-ready', t));
    player.on('error', (e: PlayerError) => this.emit('flecker-error', e));
    player.on('tier', (t) => this.emit('flecker-tier', t));
    this.applyParams();
    void this.loadPreset();
  }

  private applyParams(): void {
    this.player?.params.batch(() => {
      for (const a of Array.from(this.attributes))
        if (a.name.startsWith(PARAM)) this.applyParam(a.name);
    });
  }

  private applyParam(attr: string): void {
    const text = this.getAttribute(attr);
    if (text !== null) this.player?.params.set(attr.slice(PARAM.length), value(text));
  }

  private emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

/**
 * Register the element as `name` (default `flecker-player`). Safe to call twice.
 *
 * @example
 * ```ts
 * import { defineFleckerPlayer } from '@flecker/element';
 * defineFleckerPlayer();
 * ```
 */
export function defineFleckerPlayer(name = 'flecker-player'): void {
  if (!customElements.get(name)) customElements.define(name, FleckerPlayerElement);
}

declare global {
  interface HTMLElementTagNameMap {
    'flecker-player': FleckerPlayerElement;
  }
}
