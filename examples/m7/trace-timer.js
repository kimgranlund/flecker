// Frame timer for trace.html (a classic script, so it wraps requestAnimationFrame before the
// player starts). Times each animation-frame callback's JS and, where
// EXT_disjoint_timer_query_webgl2 exists, the GPU time of the commands it issues.
// `__trace.start(canvas)` and `__trace.stop()`; results in `__trace.js` and `__trace.gpu` (ms).
(() => {
  const raf = window.requestAnimationFrame.bind(window);
  const MAX_QUERIES = 8;
  const t = {
    on: false,
    js: [],
    gpu: [],
    gpuTimer: false,
    gl: null,
    ext: null,
    queries: [],
    start(canvas) {
      this.js = [];
      this.gpu = [];
      this.queries = [];
      this.gl = canvas.getContext('webgl2');
      this.ext = this.gl?.getExtension('EXT_disjoint_timer_query_webgl2') ?? null;
      this.gpuTimer = this.ext !== null;
      this.on = true;
    },
    stop() {
      this.on = false;
      const { gl } = this;
      for (const q of this.queries) gl?.deleteQuery(q);
      this.queries = [];
    },
    poll() {
      const { gl, ext } = this;
      if (!gl || !ext) return;
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      while (this.queries.length > 0) {
        const q = this.queries[0];
        if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
        this.queries.shift();
        if (!disjoint) this.gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(q);
      }
    },
  };
  window.__trace = t;
  window.requestAnimationFrame = (cb) =>
    raf((now) => {
      if (!t.on) return cb(now);
      t.poll();
      const { gl, ext } = t;
      let q = null;
      if (gl && ext && t.queries.length < MAX_QUERIES) {
        q = gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      }
      const t0 = performance.now();
      try {
        cb(now);
      } finally {
        t.js.push(performance.now() - t0);
        if (q) {
          gl.endQuery(ext.TIME_ELAPSED_EXT);
          t.queries.push(q);
        }
      }
    });
})();
