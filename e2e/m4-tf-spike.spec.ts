import { expect, test } from '@playwright/test';
import { open } from './helpers.js';

// Go/no-go for ADR-0024: per-particle state in transform-feedback ping-pong buffers, read by
// a point draw as a vertex attribute. Raw WebGL2, no engine code, in every browser project.
test('transform-feedback ping-pong state at 70k, read by a draw (ADR-0024 spike)', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(() => {
    const N = 70_000;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const gl = canvas.getContext('webgl2', { antialias: false }) as WebGL2RenderingContext;
    const compile = (vs: string, fs: string, feedback?: string[]) => {
      const p = gl.createProgram() as WebGLProgram;
      for (const [type, src] of [
        [gl.VERTEX_SHADER, vs],
        [gl.FRAGMENT_SHADER, fs],
      ] as const) {
        const s = gl.createShader(type) as WebGLShader;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
          throw new Error(String(gl.getShaderInfoLog(s)));
        gl.attachShader(p, s);
      }
      if (feedback) gl.transformFeedbackVaryings(p, feedback, gl.SEPARATE_ATTRIBS);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS))
        throw new Error(String(gl.getProgramInfoLog(p)));
      return p;
    };
    const FS =
      '#version 300 es\nprecision mediump float;\nout vec4 o;\nvoid main() { o = vec4(1.0); }';
    // Sim: state.x counts steps, state.y = particle index (checks per-particle addressing).
    const sim = compile(
      `#version 300 es
       in vec4 a_state;
       out vec4 vNext;
       void main() { vNext = vec4(a_state.x + 1.0, float(gl_VertexID), 0.0, 1.0); gl_Position = vec4(0.0); }`,
      FS,
      ['vNext'],
    );
    // Draw: every particle at the centre, lit only if its state has the expected step count.
    const draw = compile(
      `#version 300 es
       uniform float uSteps;
       in vec4 a_state;
       out float vOk;
       void main() {
         vOk = (a_state.x == uSteps && a_state.y == float(gl_VertexID)) ? 1.0 : 0.0;
         gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
         gl_PointSize = 4.0;
       }`,
      '#version 300 es\nprecision mediump float;\nin float vOk;\nout vec4 o;\nvoid main() { o = vec4(vOk, 0.0, 0.0, 1.0); }',
    );
    const bufs = [gl.createBuffer(), gl.createBuffer()] as WebGLBuffer[];
    for (const b of bufs) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, N * 16, gl.DYNAMIC_COPY);
    }
    const vaoFor = (prog: WebGLProgram, buf: WebGLBuffer) => {
      const vao = gl.createVertexArray() as WebGLVertexArrayObject;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const loc = gl.getAttribLocation(prog, 'a_state');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      // A buffer bound for transform feedback may not also be bound to ARRAY_BUFFER (WebGL).
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      return vao;
    };
    const simVao = bufs.map((b) => vaoFor(sim, b));
    const drawVao = bufs.map((b) => vaoFor(draw, b));
    const tf = gl.createTransformFeedback();
    const STEPS = 30;
    const t0 = performance.now();
    let read = 0;
    for (let i = 0; i < STEPS; i++) {
      const write = 1 - read;
      gl.useProgram(sim);
      gl.bindVertexArray(simVao[read] as WebGLVertexArrayObject);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, bufs[write] as WebGLBuffer);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, N);
      gl.endTransformFeedback();
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      gl.disable(gl.RASTERIZER_DISCARD);
      read = write;
    }
    // Draw reading the latest state; additive blend counts lit particles in red (8-bit: saturates, so check > 0).
    gl.viewport(0, 0, 64, 64);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(draw);
    gl.uniform1f(gl.getUniformLocation(draw, 'uSteps'), STEPS);
    gl.bindVertexArray(drawVao[read] as WebGLVertexArrayObject);
    gl.drawArrays(gl.POINTS, 0, N);
    const px = new Uint8Array(4);
    gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    // Read back the whole state to check every particle.
    const out = new Float32Array(N * 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs[read] as WebGLBuffer);
    gl.getBufferSubData(gl.ARRAY_BUFFER, 0, out);
    let bad = 0;
    for (let i = 0; i < N; i++) if (out[i * 4] !== STEPS || out[i * 4 + 1] !== i) bad++;
    return { error: gl.getError(), pixel: Array.from(px), bad, ms: performance.now() - t0 };
  });
  console.log(`spike: ${JSON.stringify(result)}`);
  expect(result.error).toBe(0);
  expect(result.bad).toBe(0);
  expect(result.pixel[0]).toBe(255);
});
