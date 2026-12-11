// src/index.ts
import {
  createPlayer,
  loadScene
} from "@flecker/core";
var PARAM = "param-";
function value(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
var FleckerPlayerElement = class extends HTMLElement {
  static observedAttributes = ["src", "preset"];
  /** The player, once a scene has been mounted. */
  player = null;
  canvas = null;
  watcher = null;
  sceneValue = null;
  loads = 0;
  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = "<style>:host{display:block;position:relative}canvas{position:absolute;inset:0;width:100%;height:100%;display:block}</style>";
  }
  /** The scene shown. Setting it replaces `src`'s scene. */
  get scene() {
    return this.sceneValue;
  }
  set scene(scene) {
    this.loads++;
    this.show(scene);
  }
  connectedCallback() {
    this.watcher = new MutationObserver((records) => {
      for (const r of records) {
        const name = r.attributeName ?? "";
        if (name.startsWith(PARAM)) this.applyParam(name);
      }
    });
    this.watcher.observe(this, { attributes: true });
    if (this.sceneValue) this.show(this.sceneValue);
    else void this.loadSrc();
  }
  disconnectedCallback() {
    this.watcher?.disconnect();
    this.watcher = null;
    this.player?.destroy();
    this.player = null;
    this.canvas?.remove();
    this.canvas = null;
  }
  attributeChangedCallback(name, old, next) {
    if (old === next || !this.isConnected) return;
    if (name === "src") void this.loadSrc();
    else if (name === "preset") void this.loadPreset();
  }
  async loadSrc() {
    const src = this.getAttribute("src");
    if (!src) return;
    const id = ++this.loads;
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const r = loadScene(await res.text());
      if (id !== this.loads) return;
      if (!r.ok) {
        for (const i of r.issues) this.emit("flecker-error", { path: i.path, message: i.message });
        return;
      }
      this.show(r.scene);
    } catch (err) {
      if (id === this.loads) this.emit("flecker-error", { path: "src", message: String(err) });
    }
  }
  async loadPreset() {
    const url = this.getAttribute("preset");
    const player = this.player;
    if (!url || !player) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const text = await res.text();
      if (this.player === player) player.params.load(text);
    } catch (err) {
      this.emit("flecker-error", { path: "preset", message: String(err) });
    }
  }
  show(scene) {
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
    const canvas = document.createElement("canvas");
    this.shadowRoot?.appendChild(canvas);
    this.canvas = canvas;
    const options = {};
    const poster = this.getAttribute("poster");
    if (poster) options.poster = poster;
    const tier = this.getAttribute("tier");
    if (tier === "low" || tier === "medium" || tier === "high") options.tier = tier;
    const player = createPlayer(canvas, scene, options);
    this.player = player;
    player.on("ready", (t) => this.emit("flecker-ready", t));
    player.on("error", (e) => this.emit("flecker-error", e));
    player.on("tier", (t) => this.emit("flecker-tier", t));
    this.applyParams();
    void this.loadPreset();
  }
  applyParams() {
    this.player?.params.batch(() => {
      for (const a of Array.from(this.attributes))
        if (a.name.startsWith(PARAM)) this.applyParam(a.name);
    });
  }
  applyParam(attr) {
    const text = this.getAttribute(attr);
    if (text !== null) this.player?.params.set(attr.slice(PARAM.length), value(text));
  }
  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
};
function defineFleckerPlayer(name = "flecker-player") {
  if (!customElements.get(name)) customElements.define(name, FleckerPlayerElement);
}

export {
  FleckerPlayerElement,
  defineFleckerPlayer
};
//# sourceMappingURL=chunk-77H42VNW.js.map