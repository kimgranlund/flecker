// Init script for perf tests (NFR-001, NFR-003): times each animation-frame callback's JS
// and, where EXT_disjoint_timer_query_webgl2 is available, the GPU time of the commands it
// issues. Start with `__perf.start(canvas)`; results land in `__perf.js` and `__perf.gpu` (ms).
(() => {
  const raf = window.requestAnimationFrame.bind(window);
  const perf = {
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
      this.gl = canvas.getContext('webgl2');
      this.ext = this.gl?.getExtension('EXT_disjoint_timer_query_webgl2') ?? null;
      this.gpuTimer = this.ext !== null;
      this.on = true;
    },
    stop() {
      this.on = false;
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
  window.__perf = perf;
  window.requestAnimationFrame = (cb) =>
    raf((now) => {
      if (!perf.on) return cb(now);
      perf.poll();
      const { gl, ext } = perf;
      let q = null;
      if (gl && ext && perf.queries.length < 8) {
        q = gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      }
      const t0 = performance.now();
      try {
        cb(now);
      } finally {
        perf.js.push(performance.now() - t0);
        if (q) {
          gl.endQuery(ext.TIME_ELAPSED_EXT);
          perf.queries.push(q);
        }
      }
    });
})();
