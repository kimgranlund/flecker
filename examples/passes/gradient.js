// Example raw passes used by the demos and browser tests. Not part of @flecker/core.
import { definePass, p } from '/packages/core/dist/index.js';

export const fxStats = { setup: 0, dispose: 0 };

const VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uTime;
uniform float uCycle;
out vec4 outColor;
void main() {
  outColor = vec4(fract(uTime / uCycle), vUv.x, vUv.y, 1.0);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

/** A full-screen gradient whose red channel cycles with scene time. Call with `{ cycle }`. */
export const gradient = definePass({
  name: 'demo/gradient',
  params: { cycle: p.float(10, { min: 0.001, unit: 's' }) },
  hooks: {
    setup({ gl }) {
      fxStats.setup++;
      const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
      const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
      const program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) ?? 'link failed');
      }
      const vao = gl.createVertexArray();
      return {
        vs,
        fs,
        program,
        vao,
        uTime: gl.getUniformLocation(program, 'uTime'),
        uCycle: gl.getUniformLocation(program, 'uCycle'),
      };
    },
    execute({ gl, frame, state, params }) {
      gl.useProgram(state.program);
      gl.uniform1f(state.uTime, frame.time);
      gl.uniform1f(state.uCycle, params.cycle);
      gl.bindVertexArray(state.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (globalThis.__probe) {
        const x = frame.bufferWidth >> 1;
        const y = frame.bufferHeight >> 1;
        const time = frame.time;
        // Read the canvas once the frame is done, after any present pass (ADR-0007).
        queueMicrotask(() => {
          const px = new Uint8Array(4);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          globalThis.__pixel = Array.from(px);
          globalThis.__pixelTime = time;
        });
      }
    },
    dispose({ gl, state }) {
      fxStats.dispose++;
      gl.deleteVertexArray(state.vao);
      gl.deleteProgram(state.program);
      gl.deleteShader(state.vs);
      gl.deleteShader(state.fs);
    },
  },
});

/** A pass that throws every frame (ADR-0018). */
export const throwing = definePass({
  name: 'test/throwing',
  hooks: {
    execute() {
      throw new Error('raw pass failed');
    },
  },
});
