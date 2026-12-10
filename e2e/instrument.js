// Init script for browser tests: counts live GL objects, draw calls, event listeners
// and active observers so tests can check FR-051 and NFR-041.
(() => {
  const stats = { live: 0, draws: 0, listeners: 0, observers: 0, compiles: 0 };
  window.__stats = stats;

  const P = WebGL2RenderingContext.prototype;
  const pairs = [
    ['createBuffer', 'deleteBuffer'],
    ['createTexture', 'deleteTexture'],
    ['createFramebuffer', 'deleteFramebuffer'],
    ['createRenderbuffer', 'deleteRenderbuffer'],
    ['createProgram', 'deleteProgram'],
    ['createShader', 'deleteShader'],
    ['createVertexArray', 'deleteVertexArray'],
    ['createQuery', 'deleteQuery'],
    ['createSampler', 'deleteSampler'],
    ['createTransformFeedback', 'deleteTransformFeedback'],
  ];
  for (const [c, d] of pairs) {
    const create = P[c];
    const del = P[d];
    P[c] = function (...args) {
      const o = create.apply(this, args);
      if (o) stats.live++;
      return o;
    };
    P[d] = function (o) {
      if (o) stats.live--;
      return del.call(this, o);
    };
  }
  const fenceSync = P.fenceSync;
  const deleteSync = P.deleteSync;
  P.fenceSync = function (...args) {
    const o = fenceSync.apply(this, args);
    if (o) stats.live++;
    return o;
  };
  P.deleteSync = function (o) {
    if (o) stats.live--;
    return deleteSync.call(this, o);
  };
  const compileShader = P.compileShader;
  P.compileShader = function (...args) {
    stats.compiles++;
    return compileShader.apply(this, args);
  };
  for (const name of [
    'drawArrays',
    'drawElements',
    'drawArraysInstanced',
    'drawElementsInstanced',
  ]) {
    const draw = P[name];
    P[name] = function (...args) {
      stats.draws++;
      return draw.apply(this, args);
    };
  }

  const registry = new WeakMap();
  const key = (type, opts) => `${type}|${typeof opts === 'boolean' ? opts : !!opts?.capture}`;
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (fn) {
      let byFn = registry.get(this);
      if (!byFn) {
        byFn = new Map();
        registry.set(this, byFn);
      }
      let keys = byFn.get(fn);
      if (!keys) {
        keys = new Set();
        byFn.set(fn, keys);
      }
      const k = key(type, opts);
      if (!keys.has(k)) {
        keys.add(k);
        stats.listeners++;
      }
    }
    return add.call(this, type, fn, opts);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, opts) {
    const keys = fn && registry.get(this)?.get(fn);
    if (keys?.delete(key(type, opts))) stats.listeners--;
    return remove.call(this, type, fn, opts);
  };

  for (const name of ['ResizeObserver', 'IntersectionObserver']) {
    const Base = window[name];
    if (!Base) continue;
    window[name] = class extends Base {
      #active = false;
      observe(...args) {
        if (!this.#active) {
          this.#active = true;
          stats.observers++;
        }
        return super.observe(...args);
      }
      disconnect() {
        if (this.#active) {
          this.#active = false;
          stats.observers--;
        }
        return super.disconnect();
      }
    };
  }
})();
