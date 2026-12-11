// src/params/color.ts
function parseHex(hex) {
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(hex);
  if (!m) return null;
  let h = m[1];
  if (h.length <= 4) h = [...h].map((c) => c + c).join("");
  const n = (i) => Number.parseInt(h.slice(i, i + 2), 16) / 255;
  return [n(0), n(2), n(4), h.length === 8 ? n(6) : 1];
}
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

// src/params/coerce.ts
var isNum = (v) => typeof v === "number" && Number.isFinite(v);
function clamp(v, min, max) {
  if (min !== void 0 && v < min) return min;
  if (max !== void 0 && v > max) return max;
  return v;
}
function coerce(param, value) {
  switch (param.type) {
    case "float":
    case "angle":
    case "int":
    case "count": {
      if (!isNum(value))
        return { ok: false, reason: `expected a finite number, got ${describe(value)}` };
      const v = param.type === "int" || param.type === "count" ? Math.round(value) : value;
      const c = clamp(v, param.min, param.max);
      return { ok: true, value: c, clamped: c !== value };
    }
    case "bool":
      return typeof value === "boolean" ? { ok: true, value, clamped: false } : { ok: false, reason: `expected a boolean, got ${describe(value)}` };
    case "vec2":
    case "vec3":
    case "vec4": {
      const n = Number(param.type[3]);
      if (!Array.isArray(value) || value.length !== n || !value.every(isNum)) {
        return { ok: false, reason: `expected ${n} finite numbers, got ${describe(value)}` };
      }
      let clamped = false;
      const out = value.map((x, i) => {
        const min = typeof param.min === "number" ? param.min : param.min?.[i];
        const max = typeof param.max === "number" ? param.max : param.max?.[i];
        const c = clamp(x, min, max);
        if (c !== x) clamped = true;
        return c;
      });
      return { ok: true, value: out, clamped };
    }
    case "color":
      if (typeof value !== "string" || !parseHex(value)) {
        return { ok: false, reason: `expected an sRGB hex colour, got ${describe(value)}` };
      }
      if (!param.alpha && value.length !== 4 && value.length !== 7) {
        return { ok: false, reason: `expected #rgb or #rrggbb (no alpha), got ${value}` };
      }
      return { ok: true, value, clamped: false };
    case "enum":
      return param.values.includes(value) ? { ok: true, value, clamped: false } : {
        ok: false,
        reason: `expected one of ${param.values.join(", ")}, got ${describe(value)}`
      };
    case "text": {
      if (typeof value !== "string")
        return { ok: false, reason: `expected a string, got ${describe(value)}` };
      const max = param.maxLength ?? 64;
      return value.length > max ? { ok: true, value: value.slice(0, max), clamped: true } : { ok: true, value, clamped: false };
    }
    case "ref":
      return value !== null && typeof value === "object" ? { ok: true, value, clamped: false } : { ok: false, reason: `expected a plugin reference, got ${describe(value)}` };
  }
}
function describe(v) {
  if (typeof v === "string") return JSON.stringify(v);
  if (Array.isArray(v)) return `an array of ${v.length}`;
  return String(v);
}
function glslType(param) {
  switch (param.type) {
    case "float":
    case "angle":
      return "float";
    case "int":
    case "enum":
      return "int";
    case "bool":
      return "bool";
    case "vec2":
    case "vec3":
    case "vec4":
      return param.type;
    case "color":
      return param.alpha ? "vec4" : "vec3";
    default:
      return null;
  }
}
function writeUniform(param, value, out) {
  switch (param.type) {
    case "float":
    case "int":
      out[0] = value;
      return;
    case "angle":
      out[0] = value * Math.PI / 180;
      return;
    case "bool":
      out[0] = value ? 1 : 0;
      return;
    case "enum":
      out[0] = param.values.indexOf(value);
      return;
    case "vec2":
    case "vec3":
    case "vec4":
      out.set(value);
      return;
    case "color": {
      const c = parseHex(value) ?? [0, 0, 0, 1];
      out[0] = srgbToLinear(c[0]);
      out[1] = srgbToLinear(c[1]);
      out[2] = srgbToLinear(c[2]);
      if (param.alpha) out[3] = c[3];
      return;
    }
    default:
      return;
  }
}

// src/params/builders.ts
var p = {
  float: (d, o = {}) => ({ ...o, type: "float", default: d }),
  int: (d, o = {}) => ({ ...o, type: "int", default: d }),
  bool: (d, o = {}) => ({ ...o, type: "bool", default: d }),
  vec2: (d, o = {}) => ({
    ...o,
    type: "vec2",
    default: d
  }),
  vec3: (d, o = {}) => ({
    ...o,
    type: "vec3",
    default: d
  }),
  vec4: (d, o = {}) => ({
    ...o,
    type: "vec4",
    default: d
  }),
  color: (hex, o = {}) => ({
    ...o,
    type: "color",
    default: hex
  }),
  enum: (values, d, o = {}) => ({
    ...o,
    type: "enum",
    values,
    default: d
  }),
  angle: (degrees, o = {}) => ({
    ...o,
    type: "angle",
    default: degrees
  }),
  count: (d, o = {}) => ({
    ...o,
    type: "count",
    default: d,
    structural: true
  }),
  /** A string such as a word to sample; structural, so a change rebuilds (ADR-0033). */
  text: (d, o = {}) => ({
    ...o,
    type: "text",
    default: d,
    structural: true
  }),
  ref: (refKind, d, o = {}) => ({
    ...o,
    type: "ref",
    refKind,
    default: d,
    structural: true
  })
};

// src/define/types.ts
var DEF = /* @__PURE__ */ Symbol.for("pp.definition");
var STD = /* @__PURE__ */ Symbol.for("pp.std");

// src/define/define.ts
function make(def) {
  const frozen = Object.freeze({ ...def, params: Object.freeze({ ...def.params }) });
  const names = Object.keys(frozen.children ?? {});
  const factory = ((overrides = {}) => {
    const params = {};
    const children = {};
    for (const key of Object.keys(overrides)) {
      const v = overrides[key];
      if (names.includes(key)) children[key] = Array.isArray(v) ? Object.freeze([...v]) : v;
      else params[key] = v;
    }
    const ref = { kind: frozen.kind, name: frozen.name, params };
    if (Object.keys(children).length > 0) ref.children = Object.freeze(children);
    Object.defineProperty(ref, DEF, { value: frozen, enumerable: false });
    return Object.freeze(ref);
  });
  Object.defineProperty(factory, "definition", { value: frozen, enumerable: true });
  return factory;
}
var SCREEN = Object.freeze({
  kind: "pass",
  name: "std/screen",
  params: Object.freeze({})
});
var DRAW = Object.freeze({
  kind: "pass",
  name: "std/draw",
  params: Object.freeze({})
});
var DENSITY_PARAMS = {
  /** Side of the square density texture, in texels; it keeps this size on every tier. */
  size: p.int(128, { min: 8, max: 1024, structural: true }),
  /** Amount each particle adds to the density where it lands. */
  contribution: p.float(0.07, { min: 0 })
};
var DENSITY = Object.freeze({
  kind: "pass",
  name: "std/density",
  params: Object.freeze(DENSITY_PARAMS)
});
var BUILTINS = /* @__PURE__ */ new Map([
  [SCREEN.name, SCREEN],
  [DRAW.name, DRAW],
  [DENSITY.name, DENSITY]
]);
var EMIT_FROM = "core/emitFrom";

// src/define/registry.ts
var NAME = /^[a-z0-9][a-z0-9-]*\/[A-Za-z0-9][A-Za-z0-9_-]*$/;
function checkName(name, def) {
  if (typeof name !== "string" || !NAME.test(name))
    return `plugin name must be "scope/name", got ${JSON.stringify(name)}`;
  if (name.startsWith("std/") && !BUILTINS.has(name) && def?.[STD] !== true)
    return `"std/*" names are reserved for built-ins: ${name}`;
  return null;
}
var toDef = (d) => "definition" in d ? d.definition : d;
var Registry = class {
  defs = /* @__PURE__ */ new Map();
  /** Register a plugin. Registering a different definition under a taken name fails unless `override`. */
  register(plugin, options = {}) {
    const def = toDef(plugin);
    const bad = checkName(def?.name, def);
    if (bad) return { ok: false, reason: bad };
    if (BUILTINS.has(def.name)) return { ok: false, reason: `${def.name} is a built-in` };
    const existing = this.defs.get(def.name);
    if (existing && existing !== def && !options.override) {
      return { ok: false, reason: `${def.name} is already registered with a different definition` };
    }
    this.defs.set(def.name, def);
    return { ok: true };
  }
  /** Look up a definition by name (built-ins first). */
  get(name) {
    return BUILTINS.get(name) ?? this.defs.get(name);
  }
  /** Remove a plugin (tests, hot reload). */
  unregister(name) {
    this.defs.delete(name);
  }
};
var registry = new Registry();

// src/define/resolve.ts
function lookup(ref, scene, registry2) {
  const own = ref[DEF];
  if (own) return own;
  return scene.plugins.find((d) => d.name === ref.name) ?? registry2.get(ref.name);
}
function resolveValues(schema, overrides, path, errors, warnings, fatal = errors) {
  const out = {};
  for (const key of Object.keys(schema)) {
    const param = schema[key];
    if (!param) continue;
    const d = coerce(param, param.default);
    if (!d.ok) {
      fatal.push({ path: `${path}.${key}`, message: `invalid default: ${d.reason}` });
      continue;
    }
    if (d.clamped)
      warnings.push({
        path: `${path}.${key}`,
        message: `default clamped to ${JSON.stringify(d.value)}`
      });
    out[key] = d.value;
    if (!overrides || !(key in overrides)) continue;
    const r = coerce(param, overrides[key]);
    if (!r.ok) errors.push({ path: `${path}.${key}`, message: r.reason });
    else {
      out[key] = r.value;
      if (r.clamped)
        warnings.push({ path: `${path}.${key}`, message: `value clamped to ${String(r.value)}` });
    }
  }
  for (const key of Object.keys(overrides ?? {})) {
    if (!(key in schema))
      errors.push({ path: `${path}.${key}`, message: `unknown param "${key}"` });
  }
  return out;
}
function resolveRef(ref, kind, path, scene, registry2, errors) {
  if (!ref || typeof ref !== "object" || typeof ref.name !== "string") {
    errors.push({ path, message: "expected a plugin reference" });
    return null;
  }
  const r = ref;
  const def = lookup(r, scene, registry2);
  if (!def) {
    errors.push({
      path,
      message: `unknown plugin "${r.name}": register it or add it to the scene's plugins`
    });
    return null;
  }
  const bad = checkName(def.name, def);
  if (bad) {
    errors.push({ path, message: bad });
    return null;
  }
  if (def.kind !== kind) {
    errors.push({ path, message: `${def.name} is a ${def.kind}, expected a ${kind}` });
    return null;
  }
  return def;
}

// src/compile/ir.ts
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

// src/compile/encode.ts
var ENCODE_GLSL = `vec3 pp_srgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec4 pp_encode(vec4 c) {
  float a = clamp(c.a, 0.0, 1.0);
  vec3 inside = min(max(c.rgb, vec3(0.0)), vec3(a));
  vec3 light = max(c.rgb, vec3(0.0)) - inside; // exactly 0 when rgb <= alpha
  vec3 covered = a > 0.0 ? inside / a : vec3(0.0);
  return vec4(pp_srgb(covered) * a + pp_srgb(light), a);
}`;
function writeColor(linear, c) {
  return linear ? `outColor = ${c};` : `outColor = pp_encode(${c});`;
}
var PRESENT_VERTEX = `#version 300 es
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  gl_Position = vec4(c, 0.0, 1.0);
}
`;
var PRESENT_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uScene;
out vec4 outColor;
${ENCODE_GLSL}
void main() {
  outColor = pp_encode(texelFetch(uScene, ivec2(gl_FragCoord.xy), 0));
}
`;
function presentPass() {
  const program = {
    id: hash(`${PRESENT_VERTEX}\0${PRESENT_FRAGMENT}`),
    lang: "glsl300es",
    vertex: PRESENT_VERTEX,
    fragment: PRESENT_FRAGMENT,
    sourceMap: []
  };
  const pass = {
    id: "present",
    kind: "present",
    program: program.id,
    primitive: "fullscreen",
    blend: "none",
    uniforms: [],
    builtins: [],
    phases: [],
    reads: ["screen"],
    writes: []
  };
  return { pass, program };
}

// src/compile/graph.ts
function orderPasses(passes, errors) {
  const n = passes.length;
  const writers = /* @__PURE__ */ new Map();
  passes.forEach((p2, i) => {
    for (const w of p2.writes) {
      if (w === "screen") continue;
      const list = writers.get(w);
      if (list) list.push(i);
      else writers.set(w, [i]);
    }
  });
  const edges = passes.map(() => []);
  const indegree = new Array(n).fill(0);
  const add = (from, to) => {
    const out = edges[from];
    if (from === to || out.includes(to)) return;
    out.push(to);
    indegree[to] = indegree[to] + 1;
  };
  passes.forEach((p2, i) => {
    for (const r of p2.reads) for (const w of writers.get(r) ?? []) add(w, i);
  });
  let last = -1;
  passes.forEach((p2, i) => {
    if (!p2.writes.includes("screen")) return;
    if (last >= 0) add(last, i);
    last = i;
  });
  const done = new Array(n).fill(false);
  const order = [];
  for (; ; ) {
    let next2 = -1;
    for (let i = 0; i < n; i++) {
      if (!done[i] && indegree[i] === 0) {
        next2 = i;
        break;
      }
    }
    if (next2 < 0) break;
    done[next2] = true;
    order.push(passes[next2]);
    for (const to of edges[next2]) indegree[to] = indegree[to] - 1;
  }
  if (order.length < n) {
    const stuck = passes.filter((_, i) => !done[i]);
    for (const p2 of stuck)
      errors.push({
        path: p2.id,
        message: `passes ${stuck.map((s) => s.id).join(", ")} read each other's output in a cycle`
      });
  }
  return order;
}

// src/compile/tokenize.ts
var isIdStart = (c) => c >= "a" && c <= "z" || c >= "A" && c <= "Z" || c === "_";
var isId = (c) => isIdStart(c) || c >= "0" && c <= "9";
var isDigit = (c) => c >= "0" && c <= "9";
function tokenize(src) {
  const out = [];
  let i = 0;
  let line = 1;
  let lineStart = true;
  const push = (kind, value) => {
    out.push({ kind, value, line });
    for (const ch of value) if (ch === "\n") line++;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") {
      push("nl", c);
      i++;
      lineStart = true;
      continue;
    }
    if (c === " " || c === "	" || c === "\r") {
      let j = i + 1;
      while (j < src.length && (src[j] === " " || src[j] === "	" || src[j] === "\r")) j++;
      push("ws", src.slice(i, j));
      i = j;
      continue;
    }
    if (c === "#" && lineStart) {
      let j = i;
      while (j < src.length && src[j] !== "\n") j++;
      push("pp", src.slice(i, j));
      i = j;
      continue;
    }
    lineStart = false;
    if (c === "/" && src[i + 1] === "/") {
      let j = i;
      while (j < src.length && src[j] !== "\n") j++;
      push("comment", src.slice(i, j));
      i = j;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      const j = end < 0 ? src.length : end + 2;
      push("comment", src.slice(i, j));
      i = j;
      continue;
    }
    if (c === "$" && isIdStart(src[i + 1] ?? "")) {
      let j = i + 2;
      while (j < src.length && isId(src[j])) j++;
      push("ph", src.slice(i, j));
      i = j;
      continue;
    }
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < src.length && isId(src[j])) j++;
      push("ident", src.slice(i, j));
      i = j;
      continue;
    }
    if (isDigit(c) || c === "." && isDigit(src[i + 1] ?? "")) {
      let j = i + 1;
      while (j < src.length && (isId(src[j]) || src[j] === ".")) j++;
      push("num", src.slice(i, j));
      i = j;
      continue;
    }
    push("punct", c);
    i++;
  }
  return out;
}

// src/compile/link.ts
var BANNED = /* @__PURE__ */ new Set(["uniform", "in", "out", "attribute", "varying", "layout", "buffer"]);
function ident(name) {
  const short = name.slice(name.indexOf("/") + 1);
  return short.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "x";
}
var next = (t, i) => {
  let j = i;
  while (j < t.length && (t[j]?.kind === "ws" || t[j]?.kind === "nl" || t[j]?.kind === "comment"))
    j++;
  return j;
};
var prev = (t, i) => {
  let j = i;
  while (j >= 0 && (t[j]?.kind === "ws" || t[j]?.kind === "nl" || t[j]?.kind === "comment")) j--;
  return j;
};
function topLevelNames(t) {
  const names = /* @__PURE__ */ new Set();
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    const tok = t[i];
    if (tok.kind === "punct") {
      if (tok.value === "{" || tok.value === "(") depth++;
      else if (tok.value === "}" || tok.value === ")") depth--;
      continue;
    }
    if (depth !== 0 || tok.kind !== "ident") continue;
    const before = t[prev(t, i - 1)];
    const after = t[next(t, i + 1)];
    const declared = before?.kind === "ident" && before.value === "struct" || before?.kind === "ident" && after?.kind === "punct" && (after.value === "(" || after.value === "=" || after.value === ";" || after.value === "[");
    if (declared) names.add(tok.value);
  }
  return names;
}
function linkChunk(use, scope) {
  const { def, path } = use;
  const src = use.source ?? def.glsl ?? "";
  const t = tokenize(src);
  const errors = scope.errors;
  const err = (line, message) => errors.push({ path, message: `${def.name}, line ${line}: ${message}` });
  let depth = 0;
  for (const tok of t) {
    if (tok.kind === "punct") {
      if (tok.value === "{" || tok.value === "(") depth++;
      else if (tok.value === "}" || tok.value === ")") depth--;
    } else if (tok.kind === "ident" && depth === 0 && BANNED.has(tok.value)) {
      err(
        tok.line,
        `chunks can't declare "${tok.value}" at file scope; use params ($p.name) instead`
      );
    } else if (tok.kind === "pp" && /^#\s*(version|extension)\b/.test(tok.value)) {
      err(tok.line, `chunks can't contain ${tok.value.split(/\s+/)[0]}; the linker writes it`);
    }
  }
  const locals = topLevelNames(t);
  const params = def.params;
  const used = /* @__PURE__ */ new Set();
  const attribs = /* @__PURE__ */ new Set();
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const tok = t[i];
    switch (tok.kind) {
      case "comment":
        out += tok.value.replace(/[^\n]/g, "");
        continue;
      case "ident":
        out += locals.has(tok.value) ? `${use.fn}_${tok.value}` : tok.value;
        continue;
      case "ph":
        break;
      default:
        out += tok.value;
        continue;
    }
    const name = tok.value;
    const field = () => {
      const dot = t[i + 1];
      const id = t[i + 2];
      if (dot?.value !== "." || id?.kind !== "ident") return null;
      i += 2;
      return id.value;
    };
    const arg = () => {
      const open = next(t, i + 1);
      const id = next(t, open + 1);
      const close = next(t, id + 1);
      if (t[open]?.value !== "(" || t[id]?.kind !== "ident" || t[close]?.value !== ")") return null;
      i = close;
      return t[id].value;
    };
    if (name === "$fn") {
      out += use.fn;
    } else if (name === "$p") {
      const key = field();
      const param = key === null ? void 0 : params[key];
      if (key === null) err(tok.line, "$p must be followed by .name");
      else if (!param) err(tok.line, `unknown param "$p.${key}"`);
      else if (glslType(param) === null)
        err(tok.line, `$p.${key} is structural and has no GLSL value`);
      else used.add(key);
      out += key === null ? "0.0" : `${use.uniform}.${key}`;
    } else if (name === "$a") {
      const key = field();
      if (key === null) err(tok.line, "$a must be followed by .name");
      else if (!use.attribs)
        err(tok.line, `$a.${key}: attributes aren't available in ${def.kind} chunks`);
      else attribs.add(key);
      out += use.attribs && key !== null ? `a.${key}` : "0.0";
    } else if (name === "$c") {
      const key = field();
      const fn = key === null ? void 0 : use.children?.get(key);
      if (key === null) err(tok.line, "$c must be followed by a child name: $c.shapes(...)");
      else if (!fn) err(tok.line, `unknown child "$c.${key}"; declare it in children`);
      out += fn ?? "pp_missing";
    } else if (name === "$o") {
      const key = field();
      const expr = key === null ? void 0 : use.outputs?.get(key);
      if (key === null) err(tok.line, "$o must be followed by .name");
      else if (!expr) err(tok.line, `unknown output "$o.${key}"; declare it in outputs`);
      out += expr ?? "0.0";
    } else if (name === "$st") {
      const key = field();
      const expr = key === null ? void 0 : use.states?.get(key);
      if (key === null) err(tok.line, "$st must be followed by a child name: $st.scatter");
      else if (!expr) err(tok.line, `unknown state child "$st.${key}"; declare it in children`);
      else if (!use.attribs)
        err(tok.line, `$st.${key}: state isn't available in ${def.kind} chunks`);
      out += expr && use.attribs ? expr : "vec4(0.0)";
    } else if (name === "$s") {
      const key = field();
      const f = key === null ? null : field();
      const sig = key === null ? void 0 : use.signals?.get(key);
      const u = f === null ? void 0 : sig?.fields.get(f);
      if (key === null || f === null)
        err(tok.line, "$s must be followed by a child and a field: $s.trail.points");
      else if (!sig) err(tok.line, `unknown signal child "$s.${key}"; declare it in children`);
      else if (!u) err(tok.line, `signal "${sig.key}" has no field "${f}"`);
      if (u) scope.signals.set(u.uniform, u);
      out += u ? u.uniform : "0.0";
    } else if (name === "$time") {
      scope.builtins.add("uTime");
      out += "uTime";
    } else if (name === "$view") {
      scope.builtins.add("uView");
      out += "uView";
    } else if (name === "$phase") {
      const phase = arg();
      const own = phase === null ? void 0 : use.phases?.get(phase);
      if (phase === null) err(tok.line, "$phase needs a phase name: $phase(intro)");
      else if (own) {
        scope.builtins.add(own[0]);
        scope.phaseMap.set(own[0], own[1]);
      } else if (!scope.phases.has(phase))
        err(tok.line, `unknown phase "${phase}"; add it to the scene clock`);
      else {
        scope.builtins.add(`uPhase_${phase}`);
        scope.phaseMap.set(`uPhase_${phase}`, phase);
      }
      out += phase === null ? "0.0" : own?.[0] ?? `uPhase_${phase}`;
    } else if (name === "$helper") {
      const h = arg();
      const fn = h === null ? null : helperFor(def, h, path, scope);
      if (h === null) err(tok.line, "$helper needs a helper name: $helper(rotateY)");
      else if (fn === null) err(tok.line, `helper "${h}" isn't in this plugin's requires`);
      out += fn ?? "pp_missing";
    } else {
      err(tok.line, `unknown placeholder "${name}"`);
      out += name;
    }
  }
  const hooks = def.hooks;
  const cpu = !!hooks && ("frame" in hooks || "phases" in hooks || "sleepWhen" in hooks);
  for (const key of use.warnUnused === false || cpu ? [] : Object.keys(params)) {
    const param = params[key];
    if (param && !used.has(key) && glslType(param) !== null) {
      scope.warnings.push({
        path: `${path}.${key}`,
        message: `${def.name}: param "${key}" is never read in GLSL`
      });
    }
  }
  return { code: out, usedParams: [...used], usedAttribs: [...attribs] };
}
function helperFor(owner, name, path, scope) {
  for (const h of owner.requires ?? []) {
    const def = "definition" in h ? h.definition : h;
    if (def.name === name || def.name.slice(def.name.indexOf("/") + 1) === name) {
      return linkHelper(def, path, scope, /* @__PURE__ */ new Set());
    }
  }
  return null;
}
function linkHelper(def, path, scope, visiting) {
  const known = scope.helpers.get(def);
  if (known) return known;
  const fn = `h_${def.name.replace(/[^A-Za-z0-9]+/g, "_")}`;
  if (visiting.has(def)) {
    scope.errors.push({ path, message: `helper ${def.name} requires itself` });
    return fn;
  }
  visiting.add(def);
  for (const dep of def.requires ?? []) {
    linkHelper("definition" in dep ? dep.definition : dep, path, scope, visiting);
  }
  const linked = linkChunk({ def, path, fn, uniform: "pp_none" }, scope);
  scope.helpers.set(def, fn);
  scope.helperCode.push({ code: linked.code, path, plugin: def.name });
  return fn;
}
var SourceBuilder = class {
  text = "";
  line = 1;
  map = [];
  /** Append linker-written code. */
  add(code) {
    const s = code.endsWith("\n") ? code : `${code}
`;
    this.text += s;
    this.line += countLines(s);
  }
  /** Append a plugin's linked code, mapped to its scene path. */
  addMapped(code, path, plugin) {
    const start = this.line;
    this.add(code);
    this.map.push({ start, end: this.line - 1, path, plugin });
  }
  toString() {
    return this.text;
  }
};
function countLines(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
  return n;
}
function uniformStruct(id, schema, used, extra = []) {
  if (used.length === 0 && extra.length === 0) return "";
  const fields = [
    ...used.map((k) => `  ${glslType(schema[k])} ${k};`),
    ...extra.map(([type, name]) => `  ${type} ${name};`)
  ].join("\n");
  return `struct S_${id} {
${fields}
};
uniform S_${id} u_${id};
`;
}

// src/attributes/rng.ts
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function seedFor(sceneSeed, set, attribute) {
  return Number.parseInt(hash(`${sceneSeed}\0${set}\0${attribute}`), 16);
}
function halton(i, base) {
  let f = 1;
  let r = 0;
  let n = i;
  while (n > 0) {
    f /= base;
    r += f * (n % base);
    n = Math.floor(n / base);
  }
  return r;
}

// src/attributes/define.ts
function defineAttribute(def) {
  return make({ ...def, kind: "attribute", params: def.params ?? {} });
}
var TAU = Math.PI * 2;
var halton2 = defineAttribute({
  [STD]: true,
  name: "std/halton",
  size: 2,
  params: {
    /** Multipliers for the two sequence values, which lie in [0, 1). */
    scale: p.vec2([TAU, TAU])
  },
  generate(count, _rng, { scale }) {
    const out = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      out[i * 2] = halton(i + 1, 2) * scale[0];
      out[i * 2 + 1] = halton(i + 1, 3) * scale[1];
    }
    return out;
  }
});
var random = defineAttribute({
  [STD]: true,
  name: "std/random",
  size: 1,
  params: {
    /** Lowest value, inclusive. */
    min: p.float(0),
    /** Highest value, exclusive. */
    max: p.float(1)
  },
  generate(count, rng, { min, max }) {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) out[i] = min + rng() * (max - min);
    return out;
  }
});
var random2 = defineAttribute({
  [STD]: true,
  name: "std/random2",
  size: 2,
  params: {
    /** Lowest value of each component, inclusive. */
    min: p.vec2([0, 0]),
    /** Highest value of each component, exclusive. */
    max: p.vec2([1, 1])
  },
  generate(count, rng, { min, max }) {
    const out = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      out[i * 2] = min[0] + rng() * (max[0] - min[0]);
      out[i * 2 + 1] = min[1] + rng() * (max[1] - min[1]);
    }
    return out;
  }
});
var unitVector = defineAttribute({
  [STD]: true,
  name: "std/unitVector",
  size: 3,
  generate(count, rng) {
    const out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const z = rng() * 2 - 1;
      const a = rng() * TAU;
      const r = Math.sqrt(1 - z * z);
      out[i * 3] = r * Math.cos(a);
      out[i * 3 + 1] = r * Math.sin(a);
      out[i * 3 + 2] = z;
    }
    return out;
  }
});

// src/define/tier.ts
var TIER = /* @__PURE__ */ Symbol.for("pp.tier");
function byTier(v, t) {
  return v !== null && typeof v === "object" && v[TIER] === true ? v[t] : v;
}

// src/compile/particles.ts
var CALLS = {
  shape: { ret: "vec3", params: "float r, float t, vec2 uv", args: "r, t, uv" },
  morph: { ret: "vec3", params: "vec3 a, vec3 b, float k", args: "a, b, k" },
  operator: { ret: "vec3", params: "vec3 p, Attribs a, inout Extra x", args: "p, a, x" }
};
var FIELD_SIZE = { float: 1, vec2: 2, vec3: 3, vec4: 4 };
var UNIFORM_NAME = /^[A-Za-z][A-Za-z0-9]*$/;
var NAME2 = /^[A-Za-z][A-Za-z0-9]*$/;
var GLSL_TYPE = ["float", "vec2", "vec3", "vec4"];
function newScope(clockPhases, warnings) {
  return {
    phases: clockPhases,
    builtins: /* @__PURE__ */ new Set(),
    phaseMap: /* @__PURE__ */ new Map(),
    helpers: /* @__PURE__ */ new Map(),
    helperCode: [],
    signals: /* @__PURE__ */ new Map(),
    errors: [],
    warnings
  };
}
function cloneScope(s) {
  return {
    phases: s.phases,
    builtins: new Set(s.builtins),
    phaseMap: new Map(s.phaseMap),
    helpers: new Map(s.helpers),
    helperCode: [...s.helperCode],
    signals: new Map(s.signals),
    errors: [],
    warnings: s.warnings
  };
}
function valuesFor(ctx, def, ref, path, fatal) {
  const cached = ctx.valuesByPath.get(path);
  if (cached) return cached;
  const merged = {};
  const given = ref.params ?? {};
  for (const key of Object.keys(given)) merged[key] = byTier(given[key], ctx.tier);
  if (ctx.values) {
    for (const key of Object.keys(def.params)) {
      const v = ctx.values.get(`${path}.${key}`);
      if (v !== void 0) merged[key] = v;
    }
  }
  const before = fatal.length;
  const values = resolveValues(def.params, merged, path, ctx.errors, ctx.warnings, fatal);
  if (fatal.length === before) ctx.valuesByPath.set(path, values);
  return values;
}
function compileSignals(ctx) {
  const all = ctx.scene.signals ?? {};
  for (const key of Object.keys(all)) {
    const path = `signals.${key}`;
    if (!NAME2.test(key)) {
      ctx.errors.push({
        path,
        message: "signal names must be letters and digits, starting with a letter"
      });
      continue;
    }
    const ref = all[key];
    const def = resolveRef(ref, "signal", path, ctx.scene, ctx.registry, ctx.errors);
    if (!def) continue;
    const fatal = [];
    const values = valuesFor(ctx, def, ref, path, fatal);
    if (fatal.length > 0) {
      ctx.errors.push(...fatal);
      continue;
    }
    let layout;
    try {
      layout = def.uniforms?.(values) ?? {};
    } catch (err) {
      ctx.errors.push({ path, message: `${def.name}: uniforms() threw: ${String(err)}` });
      continue;
    }
    const fields = /* @__PURE__ */ new Map();
    const data = {};
    for (const [field, spec] of Object.entries(layout)) {
      const type = typeof spec === "string" ? spec : spec?.type;
      const array = typeof spec === "string" ? 0 : spec?.array;
      if (!UNIFORM_NAME.test(field) || !(type in FIELD_SIZE) || !Number.isInteger(array) || array < 0) {
        ctx.errors.push({ path, message: `${def.name}: bad uniform field "${field}"` });
        continue;
      }
      const uniform = `uSig_${key}_${field}`;
      fields.set(field, { uniform, type, array });
      data[field] = new Float32Array(FIELD_SIZE[type] * Math.max(array, 1));
    }
    for (const k of Object.keys(def.params)) {
      const param = def.params[k];
      ctx.params.set(`${path}.${k}`, {
        param,
        value: values[k],
        bindings: [],
        target: values,
        key: k,
        ...param.structural ? { structural: true } : {}
      });
    }
    const defaults = { ...def.cpu ?? {} };
    ctx.signals.set(key, {
      key,
      path,
      def,
      hooks: def.hooks ?? {},
      values,
      fields,
      data,
      cpu: { ...defaults },
      defaults
    });
  }
}
function compileStates(ctx) {
  const all = ctx.scene.state ?? {};
  for (const name of Object.keys(all)) {
    const path = `state.${name}`;
    const ref = all[name];
    if (!NAME2.test(name)) {
      ctx.errors.push({
        path,
        message: "state names must be letters and digits, starting with a letter"
      });
    } else if (ref?.kind !== "simulate") {
      ctx.errors.push({ path, message: "expected a simulation attached with simulate(set, sim)" });
    } else if (typeof ref.set !== "string" || !(ref.set in (ctx.scene.particles ?? {}))) {
      ctx.errors.push({
        path: `${path}.set`,
        message: `unknown particle set ${JSON.stringify(ref.set)}`
      });
    } else ctx.states.set(name, ref.set);
  }
}
function compileSets(ctx) {
  const sets = /* @__PURE__ */ new Map();
  const frames = [];
  const phaseSources = [];
  const phases = {};
  const outputs = /* @__PURE__ */ new Map();
  const all = ctx.scene.particles ?? {};
  for (const name of Object.keys(all)) {
    const linked = compileSet(ctx, name, all[name], phaseSources, phases);
    if (!linked) continue;
    sets.set(name, linked);
    for (const op of linked.frames) {
      frames.push(op);
      for (const o of op.outputs) outputs.set(`${op.path}#${o.name}`, { op, name: o.name });
    }
  }
  return { sets, frames, phaseSources, phases, outputs };
}
function compileSet(ctx, name, set, phaseSources, phases) {
  const base = `particles.${name}`;
  if (set?.kind === "particles") set = { ...set, count: byTier(set.count, ctx.tier) };
  if (!NAME2.test(name)) {
    ctx.errors.push({
      path: base,
      message: "set names must be letters and digits, starting with a letter"
    });
    return null;
  }
  if (set?.kind !== "particles") {
    ctx.errors.push({ path: base, message: "expected a particle set made with particles()" });
    return null;
  }
  if (!Number.isInteger(set.count) || set.count < 1) {
    ctx.errors.push({
      path: `${base}.count`,
      message: `count must be a whole number \u2265 1, got ${String(set.count)}`
    });
    return null;
  }
  const ops = Array.isArray(set.position) ? set.position : [];
  if (ops.length === 0) {
    ctx.errors.push({ path: `${base}.position`, message: "the pipe needs at least one operator" });
    return null;
  }
  const expanded = expandEmitFrom(ctx, name, set, ops);
  if (!expanded) return null;
  const scope = newScope(ctx.clockPhases, ctx.warnings);
  const structs = [];
  const blocks = [];
  const uniforms = [];
  const pending = [];
  const setFrames = [];
  const declared = /* @__PURE__ */ new Map();
  const usedAttribs = [];
  const sims = [];
  let lastUse = null;
  const link = (ref, kind, path, id) => {
    const def = resolveRef(ref, kind, path, ctx.scene, ctx.registry, scope.errors);
    if (!def) return null;
    const r = ref;
    const values = valuesFor(ctx, def, r, path, scope.errors);
    const children = /* @__PURE__ */ new Map();
    const states = /* @__PURE__ */ new Map();
    const signals = /* @__PURE__ */ new Map();
    const signalCpu = {};
    const counts = {};
    const specs = def.children ?? {};
    const given = r.children ?? {};
    for (const key of Object.keys(given)) {
      if (!(key in specs))
        scope.errors.push({ path: `${path}.${key}`, message: `${def.name} has no child "${key}"` });
    }
    for (const [cname, spec] of Object.entries(specs)) {
      const cpath = `${path}.${cname}`;
      if (spec.kind === "state" || spec.kind === "signal") {
        const cref2 = given[cname] ?? spec.default;
        if (spec.kind === "state") {
          const sname = cref2?.kind === "state" ? cref2.state : void 0;
          const owner = sname === void 0 ? void 0 : ctx.states.get(sname);
          if (sname === void 0)
            scope.errors.push({
              path: cpath,
              message: `${def.name} needs state(name) in "${cname}"`
            });
          else if (owner === void 0)
            scope.errors.push({
              path: cpath,
              message: `unknown state "${sname}"; add it to the scene's state`
            });
          else if (owner !== name)
            scope.errors.push({
              path: cpath,
              message: `state "${sname}" belongs to set "${owner}"; only programs of that set can read it`
            });
          else states.set(cname, `a.state_${sname}`);
        } else {
          const key = cref2?.kind === "signal" ? cref2.signal : void 0;
          const sig = key === void 0 ? void 0 : ctx.signals.get(key);
          if (key === void 0)
            scope.errors.push({
              path: cpath,
              message: `${def.name} needs signal(name) in "${cname}"`
            });
          else if (!sig)
            scope.errors.push({
              path: cpath,
              message: `unknown signal "${key}"; add it to the scene's signals`
            });
          else if (spec.type && sig.def.name !== spec.type)
            scope.errors.push({
              path: cpath,
              message: `signal "${key}" is ${sig.def.name}, expected ${spec.type}`
            });
          else {
            signals.set(cname, { key, fields: sig.fields });
            signalCpu[cname] = sig.cpu;
          }
        }
        continue;
      }
      const ckind = spec.kind;
      const call = CALLS[ckind];
      if (!call) {
        scope.errors.push({
          path: cpath,
          message: `children of kind ${spec.kind} can't be called from GLSL`
        });
        continue;
      }
      const cref = given[cname] ?? spec.default;
      if (spec.many) {
        const list = Array.isArray(cref) ? cref : [];
        if (list.length === 0) {
          scope.errors.push({
            path: cpath,
            message: `${def.name} needs at least one ${spec.kind} in "${cname}"`
          });
          continue;
        }
        const fns = list.map((c, j) => link(c, ckind, `${cpath}.${j}`, `${id}_${cname}_${j}`));
        if (fns.some((f) => f === null)) continue;
        const dispatcher = `${id}_${cname}`;
        const last = fns.length - 1;
        const lines = fns.map(
          (f, j) => j === last ? `  return ${f}(${call.args});` : `  if (i == ${j}) return ${f}(${call.args});`
        );
        blocks.push({
          code: `${call.ret} ${dispatcher}(int i, ${call.params}) {
${lines.join("\n")}
}`,
          path: cpath,
          plugin: def.name
        });
        children.set(cname, dispatcher);
        counts[cname] = list.length;
      } else {
        if (!cref) {
          scope.errors.push({
            path: cpath,
            message: `${def.name} needs a ${spec.kind} in "${cname}"`
          });
          continue;
        }
        const fn2 = link(cref, ckind, cpath, `${id}_${cname}`);
        if (fn2) children.set(cname, fn2);
      }
    }
    const outs = /* @__PURE__ */ new Map();
    const extra = [];
    const outList = [];
    for (const [oname, type] of Object.entries(def.outputs ?? {})) {
      const uniform = `u_${id}.o_${oname}`;
      outs.set(oname, uniform);
      extra.push([type, `o_${oname}`]);
      outList.push({ name: oname, uniform, int: type === "int" });
      uniforms.push({ name: uniform, type, path: `${path}#${oname}` });
    }
    const hooks = def.hooks;
    const own = /* @__PURE__ */ new Map();
    let hasPhases = false;
    if (kind === "operator" && typeof hooks?.phases === "function") {
      try {
        const declaredPhases = hooks.phases(values) ?? {};
        for (const [pname, opt] of Object.entries(declaredPhases)) {
          const clockName = `${name}.${pname}`;
          if (clockName in phases || ctx.clockPhases.has(clockName)) {
            scope.errors.push({ path, message: `phase "${clockName}" is declared twice` });
            continue;
          }
          phases[clockName] = { ...opt };
          own.set(pname, [`uPhase_${name}_${ident(pname)}`, clockName]);
        }
        phaseSources.push({ set: name, path, hook: hooks.phases, values });
        hasPhases = true;
      } catch (err) {
        scope.errors.push({ path, message: `${def.name}: hooks.phases threw: ${String(err)}` });
      }
    }
    const fn = `${id}_${ident(def.name)}`;
    const linked = linkChunk(
      {
        def,
        path,
        fn,
        uniform: `u_${id}`,
        attribs: kind === "operator" || kind === "simulation",
        children,
        outputs: outs,
        phases: own,
        states,
        signals
      },
      scope
    );
    lastUse = { values, signals: signalCpu };
    for (const a of linked.usedAttribs) usedAttribs.push({ name: a, path });
    for (const [aname, aref] of Object.entries(def.attributes ?? {})) {
      if (!declared.has(aname)) declared.set(aname, { ref: aref, path, by: def.name });
    }
    const struct = uniformStruct(id, def.params, linked.usedParams, extra);
    if (struct) structs.push(struct);
    blocks.push({ code: linked.code, path, plugin: def.name });
    const usedSet = new Set(linked.usedParams);
    for (const key of Object.keys(def.params)) {
      const param = def.params[key];
      const uniform = usedSet.has(key) ? `u_${id}.${key}` : null;
      if (uniform)
        uniforms.push({
          name: uniform,
          type: glslType(param),
          path: `${path}.${key}`
        });
      pending.push([
        `${path}.${key}`,
        {
          param,
          value: values[key],
          bindings: [],
          target: values,
          key,
          ...hasPhases ? { phases: true } : {}
        }
      ]);
    }
    if (kind === "operator" && typeof hooks?.frame === "function") {
      const out = {};
      for (const o of outList) out[o.name] = o.int ? 0 : -0;
      setFrames.push({
        path,
        hook: hooks.frame,
        ctx: { time: 0, elapsed: 0, view: ctx.view, values, children: counts, count: set.count },
        out,
        outputs: outList,
        passes: []
      });
    } else if (outList.length > 0) {
      ctx.warnings.push({ path, message: `${def.name} declares outputs but has no hooks.frame` });
    }
    return fn;
  };
  const world = [];
  const clip = [];
  for (const { op, path, id } of expanded.ops) {
    const fn = link(op, "operator", path, id);
    if (fn) (stageOf(ctx, op) === "clip" ? clip : world).push(fn);
  }
  for (const [sname, sref] of Object.entries(ctx.scene.state ?? {})) {
    if (ctx.states.get(sname) !== name) continue;
    const path = `state.${sname}`;
    lastUse = null;
    const fn = link(sref.sim, "simulation", path, `sim_${sname}`);
    const use = lastUse;
    const def = resolveRef(
      sref.sim,
      "simulation",
      path,
      ctx.scene,
      ctx.registry,
      []
    );
    if (fn && use && def)
      sims.push({ name: sname, fn, path, def, values: use.values, signals: use.signals });
  }
  const attrs = /* @__PURE__ */ new Map([
    ["uv", { ref: halton2(), path: `${base}.attributes.uv` }],
    ["jitter", { ref: random(), path: `${base}.attributes.jitter` }]
  ]);
  for (const [aname, aref] of Object.entries({ ...expanded.attributes, ...set.attributes }))
    attrs.set(aname, { ref: aref, path: `${base}.attributes.${aname}` });
  const attributes = [];
  const rejected = /* @__PURE__ */ new Set();
  for (const [aname, d] of declared) {
    if (set.attributes && aname in set.attributes || aname === "uv" || aname === "jitter")
      continue;
    if (!(DEF in d.ref) && Object.keys(d.ref.params ?? {}).length === 0) {
      if (attrs.has(aname)) continue;
      scope.errors.push({
        path: `${base}.attributes.${aname}`,
        message: `${d.by} reads "${aname}", a ${d.ref.name} the set must give as attributes.${aname}`
      });
      rejected.add(aname);
    } else attrs.set(aname, { ref: d.ref, path: `${base}.attributes.${aname}` });
  }
  for (const aname of [...attrs.keys()].sort()) {
    const { ref, path } = attrs.get(aname);
    if (!NAME2.test(aname) || aname === "index") {
      scope.errors.push({
        path,
        message: `attribute names must be letters and digits, and not "index"`
      });
      continue;
    }
    const def = resolveRef(ref, "attribute", path, ctx.scene, ctx.registry, scope.errors);
    if (!def) continue;
    if (!def.size || typeof def.generate !== "function") {
      scope.errors.push({ path, message: `${def.name} has no size or generate()` });
      continue;
    }
    const values = valuesFor(ctx, def, ref, path, scope.errors);
    const want = declared.get(aname)?.ref;
    const wantDef = want ? resolveRef(want, "attribute", path, ctx.scene, ctx.registry, []) : null;
    if (wantDef?.size && wantDef.size !== def.size) {
      scope.errors.push({
        path,
        message: `${declared.get(aname)?.path} reads "${aname}" with ${wantDef.size} components, the set gives ${def.size}`
      });
      rejected.add(aname);
      continue;
    }
    attributes.push({ name: aname, size: def.size, def, values });
    for (const key of Object.keys(def.params)) {
      pending.push([
        `${path}.${key}`,
        {
          param: def.params[key],
          value: values[key],
          bindings: [],
          target: values,
          key,
          structural: true
        }
      ]);
    }
  }
  const have = /* @__PURE__ */ new Set([
    "index",
    ...rejected,
    ...attributes.map((a) => a.name),
    ...sims.map((sm) => `state_${sm.name}`)
  ]);
  for (const u of usedAttribs) {
    if (!have.has(u.name))
      scope.errors.push({
        path: u.path,
        message: `reads attribute "${u.name}", which set "${name}" doesn't have`
      });
  }
  if (scope.errors.length > 0) {
    ctx.errors.push(...scope.errors);
    return null;
  }
  for (const [path, entry] of pending) if (!ctx.params.has(path)) ctx.params.set(path, entry);
  scope.builtins.add("uTime");
  const position = [
    `vec3 position_${name}(Attribs a, inout Extra x) {`,
    "  vec3 p = vec3(0.0);",
    ...world.map((fn) => `  p = ${fn}(p, a, x);`),
    "  return p;",
    "}",
    `vec3 screen_${name}(vec3 s, Attribs a, inout Extra x) {`,
    ...clip.map((fn) => `  s = ${fn}(s, a, x);`),
    "  return s;",
    "}"
  ].join("\n");
  return {
    name,
    count: set.count,
    attributes,
    scope,
    structs,
    blocks,
    position,
    sims,
    uniforms,
    bound: pending.filter(([, e]) => !e.structural).map(([p2]) => p2),
    frames: setFrames
  };
}
function expandEmitFrom(ctx, name, set, ops) {
  const base = `particles.${name}`;
  const isEmit = (op) => op?.name === EMIT_FROM;
  const own = ops.map((op, i) => ({ op, path: `${base}.position.${i}`, id: `op_${i}` }));
  const late = own.findIndex((o, i) => i > 0 && isEmit(o.op));
  if (late > 0) {
    ctx.errors.push({
      path: `${base}.position.${late}`,
      message: "emitFrom must be first in the pipe"
    });
    return null;
  }
  if (!isEmit(ops[0])) return { ops: own, attributes: {} };
  const from = ops[0].from;
  const path = `${base}.position.0`;
  const src = typeof from === "string" ? ctx.scene.particles?.[from] : void 0;
  let problem = null;
  if (from === name) problem = "a set can't emit from itself";
  else if (src?.kind !== "particles") problem = `unknown particle set "${String(from)}"`;
  else if (Array.isArray(src.position) && isEmit(src.position[0]))
    problem = `set "${from}" itself uses emitFrom; emit from the set it starts from`;
  if (problem || !src) {
    ctx.errors.push({ path, message: problem ?? "unknown particle set" });
    return null;
  }
  const copied = (Array.isArray(src.position) ? src.position : []).map((op, i) => ({ op, path: `particles.${from}.position.${i}`, id: `src_${i}` })).filter((o) => stageOf(ctx, o.op) === "world");
  return { ops: [...copied, ...own.slice(1)], attributes: src.attributes ?? {} };
}
function stageOf(ctx, op) {
  const def = resolveRef(op, "operator", "", ctx.scene, ctx.registry, []);
  return def?.stage === "clip" ? "clip" : "world";
}
function setBuffers(scene, set, out, gen) {
  const seed = scene.seed ?? 1;
  const states = set.sims.map((sm) => ({
    name: `state_${sm.name}`,
    buffer: "",
    size: 4,
    state: `state:${sm.name}`
  }));
  return [
    ...states,
    ...set.attributes.map((a) => {
      const id = `${set.name}.${a.name}`;
      const key = hash(
        `${a.def.name}\0${JSON.stringify(a.values)}\0${set.count}\0${seed}\0${id}`
      );
      if (!gen.has(id)) {
        out.push({ id, key, size: a.size, count: set.count });
        const generate = a.def.generate;
        gen.set(
          id,
          () => generate(set.count, mulberry32(seedFor(seed, set.name, a.name)), a.values)
        );
      }
      return { name: a.name, buffer: id, size: a.size };
    })
  ];
}
function header(scope) {
  const lines = ["#version 300 es", "precision highp float;", "precision highp int;"];
  for (const b of [...scope.builtins].sort())
    lines.push(`uniform ${b === "uView" ? "vec4" : "float"} ${b};`);
  for (const u of [...scope.signals.values()].sort((a, b) => a.uniform < b.uniform ? -1 : 1))
    lines.push(`uniform ${u.type} ${u.uniform}${u.array > 0 ? `[${u.array}]` : ""};`);
  return lines.join("\n");
}
function signalsOf(...scopes) {
  const all = /* @__PURE__ */ new Map();
  for (const s of scopes) for (const [k, v] of s.signals) all.set(k, v);
  return [...all.values()];
}
function stateReads(set) {
  return set.sims.map((sm) => `state:${sm.name}`);
}
function phasesOf(scope) {
  return [...scope.phaseMap].sort().map(([uniform, name]) => ({ uniform, name }));
}
function vertexBody(set, scope, src) {
  const attrs = [
    ...set.attributes.map((a) => ({ name: a.name, size: a.size })),
    ...set.sims.map((sm) => ({ name: `state_${sm.name}`, size: 4 }))
  ];
  if (attrs.length > 0)
    src.add(attrs.map((a) => `in ${GLSL_TYPE[a.size - 1]} a_${a.name};`).join("\n"));
  src.add(
    [
      "struct Attribs {",
      "  float index;",
      ...attrs.map((a) => `  ${GLSL_TYPE[a.size - 1]} ${a.name};`),
      "};",
      `Attribs readAttribs() { return Attribs(float(gl_VertexID)${attrs.map((a) => `, a_${a.name}`).join("")}); }`,
      EXTRA
    ].join("\n")
  );
  for (const s of set.structs) src.add(s);
  for (const h of scope.helperCode) src.addMapped(h.code, h.path, h.plugin);
  for (const b of set.blocks) src.addMapped(b.code, b.path, b.plugin);
  src.add(set.position);
}
var EXTRA = "struct Extra { float intro; float highlight; float density; float life; vec3 normal; };";
function compileDraw(ctx, ref, id, sets, buffers, gen) {
  const set = typeof ref.set === "string" ? sets.get(ref.set) : void 0;
  if (!set) {
    if (typeof ref.set !== "string" || !(ref.set in (ctx.scene.particles ?? {})))
      ctx.errors.push({
        path: `${id}.set`,
        message: `unknown particle set ${JSON.stringify(ref.set)}`
      });
    return null;
  }
  const lookPath = `${id}.look`;
  const errors = [];
  const def = resolveRef(ref.look, "look", lookPath, ctx.scene, ctx.registry, errors);
  if (!def) {
    ctx.errors.push(...errors);
    return null;
  }
  const values = valuesFor(ctx, def, ref.look, lookPath, errors);
  const fn = `look_${ident(def.name)}`;
  const vscope = cloneScope(set.scope);
  vscope.builtins.add("uView");
  const vlink = linkChunk(
    {
      def,
      path: lookPath,
      fn,
      uniform: "u_look",
      attribs: true,
      source: def.vertex ?? "",
      warnUnused: false
    },
    vscope
  );
  const fscope = newScope(ctx.clockPhases, ctx.warnings);
  const flink = linkChunk(
    { def, path: lookPath, fn, uniform: "u_look", source: def.fragment ?? "", warnUnused: false },
    fscope
  );
  errors.push(...vscope.errors, ...fscope.errors);
  const have = /* @__PURE__ */ new Set(["index", ...set.attributes.map((a) => a.name)]);
  for (const a of vlink.usedAttribs)
    if (!have.has(a))
      errors.push({
        path: lookPath,
        message: `reads attribute "${a}", which set "${set.name}" doesn't have`
      });
  if (errors.length > 0) {
    ctx.errors.push(...errors);
    return null;
  }
  const used = [.../* @__PURE__ */ new Set([...vlink.usedParams, ...flink.usedParams])];
  const usedSet = new Set(used);
  const struct = uniformStruct("look", def.params, used);
  const uniforms = [...set.uniforms];
  for (const key of Object.keys(def.params)) {
    const param = def.params[key];
    const path = `${lookPath}.${key}`;
    const uniform = usedSet.has(key) ? `u_look.${key}` : null;
    if (uniform) uniforms.push({ name: uniform, type: glslType(param), path });
    else if (glslType(param) !== null)
      ctx.warnings.push({ path, message: `${def.name}: param "${key}" is never read in GLSL` });
    ctx.params.set(path, {
      param,
      value: values[key],
      bindings: uniform ? [{ pass: id, uniform }] : [],
      target: values,
      key
    });
  }
  bindSet(ctx, set, id);
  const hasJitter = set.attributes.some((a) => a.name === "jitter");
  const densityPass = ctx.densities.get(set.name);
  const vs = new SourceBuilder();
  vs.add(header(vscope));
  if (densityPass) vs.add("uniform sampler2D uDensity;\nuniform float uDensityDecode;");
  vs.add("out float vDepth;\nout float vJitter;\nout vec4 vExtra;");
  vertexBody(set, vscope, vs);
  if (struct) vs.add(struct);
  vs.addMapped(vlink.code, lookPath, def.name);
  vs.add(
    [
      "void main() {",
      "  Attribs a = readAttribs();",
      "  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));",
      `  vec3 world = position_${set.name}(a, x);`,
      `  vec3 s = screen_${set.name}(world, a, x);`,
      "  vec4 clip = vec4(s.xy / (uView.xy * 0.5), 0.0, 1.0);",
      densityPass ? "  x.density = texture(uDensity, clip.xy * 0.5 + 0.5).r * uDensityDecode;" : "  x.density = 0.0;",
      "  float depth = 0.5;",
      `  gl_PointSize = max(${fn}(world, a, x, depth), 0.0) * uView.w;`,
      "  gl_Position = clip;",
      "  vDepth = depth;",
      `  vJitter = ${hasJitter ? "a.jitter" : "0.0"};`,
      "  vExtra = vec4(x.intro, x.highlight, x.density, x.life);",
      "}"
    ].join("\n")
  );
  const fs = new SourceBuilder();
  fs.add(header(fscope));
  fs.add("in float vDepth;\nin float vJitter;\nin vec4 vExtra;\nout vec4 outColor;");
  fs.add(EXTRA);
  if (struct) fs.add(struct);
  for (const h of fscope.helperCode) fs.addMapped(h.code, h.path, h.plugin);
  fs.addMapped(flink.code, lookPath, def.name);
  fs.add(ENCODE_GLSL);
  fs.add(
    [
      "void main() {",
      "  vec2 coord = gl_PointCoord * 2.0 - 1.0;",
      `  vec4 c = ${fn}(vec2(coord.x, -coord.y), vDepth, vJitter, Extra(vExtra.x, vExtra.y, vExtra.z, vExtra.w, vec3(0.0)));`,
      `  ${writeColor(ctx.linear, "c")}`,
      "}"
    ].join("\n")
  );
  const vertex = vs.toString();
  const fragment = fs.toString();
  const program = {
    id: hash(`${vertex}\0${fragment}`),
    lang: "glsl300es",
    vertex,
    fragment,
    sourceMap: fs.map,
    vertexSourceMap: vs.map
  };
  const pass = {
    id,
    kind: "draw",
    program: program.id,
    primitive: "points",
    blend: "premultiplied",
    uniforms,
    builtins: [.../* @__PURE__ */ new Set([...vscope.builtins, ...fscope.builtins])].filter((b) => !b.startsWith("uPhase_")).sort(),
    phases: [
      ...new Map([...phasesOf(vscope), ...phasesOf(fscope)].map((p2) => [p2.uniform, p2])).values()
    ],
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: densityPass ? [...stateReads(set), `density:${set.name}`] : stateReads(set),
    writes: ["screen"],
    ...densityPass ? { textures: [{ uniform: "uDensity", target: `density:${set.name}` }] } : {},
    signals: signalsOf(vscope, fscope)
  };
  return { pass, program };
}
function compileCapture(ctx, set, buffers, gen, stage = "world") {
  const id = stage === "world" ? `capture.${set.name}` : `capture.${set.name}.screen`;
  const scope = cloneScope(set.scope);
  const vs = new SourceBuilder();
  vs.add(header(scope));
  vs.add("out vec3 vCapture;");
  vertexBody(set, scope, vs);
  vs.add(
    [
      "void main() {",
      "  Attribs a = readAttribs();",
      "  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));",
      `  vCapture = position_${set.name}(a, x);`,
      stage === "screen" ? `  vCapture = screen_${set.name}(vCapture, a, x);` : "",
      "  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);",
      "}"
    ].join("\n")
  );
  const vertex = vs.toString();
  const fragment = "#version 300 es\nprecision mediump float;\nout vec4 o;\nvoid main() { o = vec4(0.0); }\n";
  bindSet(ctx, set, id);
  const program = {
    id: hash(`${vertex}\0${fragment}\0capture`),
    lang: "glsl300es",
    vertex,
    fragment,
    sourceMap: [],
    vertexSourceMap: vs.map,
    feedback: ["vCapture"]
  };
  const pass = {
    id,
    kind: "capture",
    program: program.id,
    primitive: "points",
    blend: "none",
    uniforms: set.uniforms,
    builtins: [...scope.builtins].filter((b) => !b.startsWith("uPhase_")).sort(),
    phases: phasesOf(scope),
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: stateReads(set),
    writes: [],
    signals: signalsOf(scope)
  };
  return { pass, program };
}
var FS_NONE = "#version 300 es\nprecision mediump float;\nout vec4 o;\nvoid main() { o = vec4(0.0); }\n";
function compileSimulate(ctx, set, sim, buffers, gen) {
  const id = sim.path;
  const scope = cloneScope(set.scope);
  scope.builtins.add("uDt");
  const vs = new SourceBuilder();
  vs.add(header(scope));
  vs.add("out vec4 vNext;");
  vertexBody(set, scope, vs);
  vs.add(
    [
      "void main() {",
      "  Attribs a = readAttribs();",
      "  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));",
      `  vec3 world = position_${set.name}(a, x);`,
      `  vNext = ${sim.fn}(a.state_${sim.name}, a, world.xy, uDt);`,
      "  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);",
      "}"
    ].join("\n")
  );
  const vertex = vs.toString();
  bindSet(ctx, set, id);
  const program = {
    id: hash(`${vertex}\0${FS_NONE}\0simulate`),
    lang: "glsl300es",
    vertex,
    fragment: FS_NONE,
    sourceMap: [],
    vertexSourceMap: vs.map,
    feedback: ["vNext"]
  };
  const pass = {
    id,
    kind: "simulate",
    program: program.id,
    primitive: "points",
    blend: "none",
    uniforms: set.uniforms,
    builtins: [...scope.builtins].filter((b) => !b.startsWith("uPhase_")).sort(),
    phases: phasesOf(scope),
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: stateReads(set),
    writes: [`state:${sim.name}`],
    state: `state:${sim.name}`,
    signals: signalsOf(scope)
  };
  const hooks = sim.def.hooks;
  const use = {
    name: sim.name,
    path: sim.path,
    pass: id,
    sleepWhen: typeof hooks?.sleepWhen === "function" ? hooks.sleepWhen : void 0,
    ctx: { elapsed: 0, values: sim.values, signals: sim.signals }
  };
  return { pass, program, sim: use };
}
function setStates(set) {
  return set.sims.map((sm) => ({
    id: `state:${sm.name}`,
    name: sm.name,
    set: set.name,
    count: set.count
  }));
}
function compileDensity(ctx, ref, id, sets, buffers, gen) {
  const set = typeof ref.set === "string" ? sets.get(ref.set) : void 0;
  if (!set) {
    if (typeof ref.set !== "string" || !(ref.set in (ctx.scene.particles ?? {})))
      ctx.errors.push({
        path: `${id}.set`,
        message: `unknown particle set ${JSON.stringify(ref.set)}`
      });
    return null;
  }
  if (ctx.densities.get(set.name) !== id) {
    ctx.errors.push({ path: id, message: `set "${set.name}" already has a density pass` });
    return null;
  }
  const def = resolveRef(ref, "pass", id, ctx.scene, ctx.registry, ctx.errors);
  if (!def) return null;
  const fatal = [];
  const values = valuesFor(ctx, def, ref, id, fatal);
  if (fatal.length > 0) {
    ctx.errors.push(...fatal);
    return null;
  }
  for (const key of Object.keys(def.params)) {
    ctx.params.set(`${id}.${key}`, {
      param: def.params[key],
      value: values[key],
      bindings: key === "contribution" ? [{ pass: id, uniform: "uContribution" }] : [],
      target: values,
      key
    });
  }
  const scope = cloneScope(set.scope);
  scope.builtins.add("uView");
  const vs = new SourceBuilder();
  vs.add(header(scope));
  vertexBody(set, scope, vs);
  vs.add(
    [
      "void main() {",
      "  Attribs a = readAttribs();",
      "  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));",
      `  vec3 s = screen_${set.name}(position_${set.name}(a, x), a, x);`,
      "  gl_Position = vec4(s.xy / (uView.xy * 0.5), 0.0, 1.0);",
      "  gl_PointSize = 1.0;",
      "}"
    ].join("\n")
  );
  const vertex = vs.toString();
  const fragment = "#version 300 es\nprecision highp float;\nuniform float uContribution;\nuniform float uDensityEncode;\nout vec4 o;\nvoid main() { o = vec4(uContribution * uDensityEncode, 0.0, 0.0, 0.0); }\n";
  bindSet(ctx, set, id);
  const program = {
    id: hash(`${vertex}\0${fragment}`),
    lang: "glsl300es",
    vertex,
    fragment,
    sourceMap: [],
    vertexSourceMap: vs.map
  };
  const target = {
    id: `density:${set.name}`,
    // The same size on every tier: a smaller target piles the additive splats onto fewer
    // pixels and costs more GPU time, not less (M5 profile). Scenes can use tier() for it.
    size: Math.max(8, Math.round(values.size)),
    format: "density"
  };
  const pass = {
    id,
    kind: "density",
    program: program.id,
    primitive: "points",
    blend: "none",
    uniforms: [
      ...set.uniforms,
      { name: "uContribution", type: "float", path: `${id}.contribution` }
    ],
    builtins: [...scope.builtins].filter((b) => !b.startsWith("uPhase_")).sort(),
    phases: phasesOf(scope),
    set: set.name,
    count: set.count,
    attributes: setBuffers(ctx.scene, set, buffers, gen),
    reads: stateReads(set),
    writes: [target.id],
    target: target.id,
    signals: signalsOf(scope)
  };
  return { pass, program, target };
}
function bindSet(ctx, set, pass) {
  const byPath = new Map(set.uniforms.map((u) => [u.path, u.name]));
  for (const path of set.bound) {
    const entry = ctx.params.get(path);
    const uniform = byPath.get(path);
    if (entry && uniform) entry.bindings.push({ pass, uniform });
  }
  for (const op of set.frames) op.passes.push(pass);
}

// src/compile/timeline.ts
var EASES = ["linear", "easeIn", "easeOut", "easeInOut"];
var KEYFRAMED = /* @__PURE__ */ new Set(["float", "int", "angle", "vec2", "vec3", "vec4", "color"]);
var SIZES = { vec2: 2, vec3: 3, vec4: 4, color: 4 };
function compileTimeline(timeline, params, errors) {
  const tracks = [];
  if (!timeline || typeof timeline !== "object") return tracks;
  for (const [path, keys] of Object.entries(timeline)) {
    const at = `timeline.${path}`;
    const fail = (message) => {
      errors.push({ path: at, message });
    };
    const entry = params.get(path);
    if (!entry) {
      fail(`unknown param path "${path}"`);
      continue;
    }
    const param = entry.param;
    if (entry.structural) {
      fail("a structural param rebuilds the scene and can\u2019t be keyframed");
      continue;
    }
    if (!KEYFRAMED.has(param.type)) {
      fail(`a ${param.type} param has no values between keys and can\u2019t be keyframed`);
      continue;
    }
    if (param.type === "color" && entry.target) {
      fail("a colour read by a raw pass or hook can\u2019t be keyframed (a string per frame)");
      continue;
    }
    if (!Array.isArray(keys) || keys.length === 0) {
      fail("expected an array of [time, value, ease?] keys");
      continue;
    }
    const n = keys.length;
    const times = new Float64Array(n);
    const data = new Float32Array(n * 4);
    const eases = new Uint8Array(n);
    const one = new Float32Array(4);
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      const key = keys[i];
      const where = `${at}.${i}`;
      if (!Array.isArray(key) || key.length < 2 || key.length > 3) {
        errors.push({ path: where, message: "expected [time, value, ease?]" });
        ok = false;
        break;
      }
      const [t, value, ease] = key;
      if (typeof t !== "number" || !Number.isFinite(t) || i > 0 && t <= times[i - 1]) {
        errors.push({ path: `${where}.0`, message: "key times must be finite and increasing" });
        ok = false;
        break;
      }
      const e = ease === void 0 ? 0 : EASES.indexOf(ease);
      if (e < 0) {
        errors.push({ path: `${where}.2`, message: `unknown ease ${JSON.stringify(ease)}` });
        ok = false;
        break;
      }
      const c = coerce(param, value);
      if (!c.ok) {
        errors.push({ path: `${where}.1`, message: c.reason });
        ok = false;
        break;
      }
      one.fill(0);
      if (param.type === "color" && !param.alpha) one[3] = 1;
      writeUniform(param, c.value, one);
      times[i] = t;
      data.set(one, i * 4);
      eases[i] = e;
    }
    if (!ok) continue;
    const size = SIZES[param.type] ?? 1;
    const vec = entry.target && size > 1 ? Array.from(data.subarray(0, size)) : null;
    tracks.push({ path, entry, times, data, eases, size, out: new Float32Array(4), vec });
  }
  return tracks;
}

// src/compile/compile.ts
var SCREEN_VERTEX = `#version 300 es
uniform vec4 uView;
out vec2 vPx;
void main() {
  vec2 c = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  vPx = c * 0.5 * uView.xy;
  gl_Position = vec4(c, 0.0, 1.0);
}
`;
function compile(scene, registry2, options = {}) {
  const ctx = {
    scene,
    registry: registry2,
    values: options.values,
    errors: [],
    warnings: [],
    params: /* @__PURE__ */ new Map(),
    clockPhases: new Set(Object.keys(scene.clock?.phases ?? {})),
    view: options.view ?? { width: 0, height: 0, minSide: 0, dpr: 1 },
    signals: /* @__PURE__ */ new Map(),
    states: /* @__PURE__ */ new Map(),
    densities: /* @__PURE__ */ new Map(),
    tier: options.tier ?? "high",
    valuesByPath: /* @__PURE__ */ new Map(),
    linear: options.linear === true
  };
  const programs = /* @__PURE__ */ new Map();
  const passes = [];
  const buffers = [];
  const states = [];
  const targets = [];
  const sims = [];
  const gen = /* @__PURE__ */ new Map();
  const raw = /* @__PURE__ */ new Map();
  compileSignals(ctx);
  compileStates(ctx);
  (scene.passes ?? []).forEach((ref, i) => {
    const set = ref?.set;
    if (ref?.name === "std/density" && typeof set === "string" && !ctx.densities.has(set))
      ctx.densities.set(set, `passes.${i}`);
  });
  const sets = compileSets(ctx);
  for (const set of sets.sets.values()) {
    states.push(...setStates(set));
    for (const sim of set.sims) {
      const built = compileSimulate(ctx, set, sim, buffers, gen);
      programs.set(built.program.id, built.program);
      passes.push(built.pass);
      sims.push(built.sim);
    }
  }
  (scene.passes ?? []).forEach((ref, i) => {
    const id = `passes.${i}`;
    const def = resolveRef(ref, "pass", id, scene, registry2, ctx.errors);
    if (!def) return;
    if (def.name === "std/density") {
      const built = compileDensity(ctx, ref, id, sets.sets, buffers, gen);
      if (!built) return;
      programs.set(built.program.id, built.program);
      passes.push(built.pass);
      targets.push(built.target);
      return;
    }
    if (def.name === "std/screen" || def.name === "std/draw") {
      const built = def.name === "std/screen" ? compileScreen(ctx, ref, id) : compileDraw(ctx, ref, id, sets.sets, buffers, gen);
      if (!built) return;
      programs.set(built.program.id, built.program);
      passes.push(built.pass);
      return;
    }
    const hooks = def.hooks;
    if (typeof hooks?.execute !== "function") {
      ctx.errors.push({ path: id, message: `${def.name} has no hooks.execute` });
      return;
    }
    const fatal = [];
    const v = valuesFor(ctx, def, ref, id, fatal);
    if (fatal.length > 0) {
      ctx.errors.push(...fatal);
      return;
    }
    for (const key of Object.keys(v)) {
      ctx.params.set(`${id}.${key}`, {
        param: def.params[key],
        value: v[key],
        bindings: [],
        target: v,
        key
      });
    }
    raw.set(id, { path: id, hooks, params: v });
    passes.push({
      id,
      kind: "raw",
      blend: "none",
      uniforms: [],
      builtins: [],
      phases: [],
      reads: [],
      writes: ["screen"]
    });
  });
  if (options.capture) {
    for (const set of sets.sets.values()) {
      for (const stage of ["world", "screen"]) {
        const built = compileCapture(ctx, set, buffers, gen, stage);
        programs.set(built.program.id, built.program);
        passes.push(built.pass);
      }
    }
  }
  const ordered = orderPasses(passes, ctx.errors);
  if (ctx.linear && ordered.some((p2) => p2.writes.includes("screen"))) {
    const present = presentPass();
    programs.set(present.program.id, present.program);
    ordered.push(present.pass);
  }
  const used = new Set(ordered.map((p2) => p2.program));
  const progs = [...programs.values()].filter((p2) => used.has(p2.id));
  const irHash = hash(
    ordered.map((p2) => `${p2.id}:${p2.kind}:${p2.program ?? ""}`).join("|") + buffers.map((b) => b.key).join("|") + states.map((st) => `${st.id}:${st.count}`).join("|") + targets.map((t) => `${t.id}:${t.size}`).join("|")
  );
  const signalData = /* @__PURE__ */ new Map();
  for (const sig of ctx.signals.values())
    for (const [field, u] of sig.fields) signalData.set(u.uniform, sig.data[field]);
  return {
    ir: { hash: irHash, programs: progs, buffers, states, targets, passes: ordered },
    signals: [...ctx.signals.values()],
    signalData,
    sims,
    raw,
    params: ctx.params,
    tracks: compileTimeline(scene.timeline, ctx.params, ctx.errors),
    buffers: gen,
    frames: sets.frames,
    phases: sets.phases,
    phaseSources: sets.phaseSources,
    outputs: sets.outputs,
    errors: ctx.errors,
    warnings: ctx.warnings
  };
}
function compileScreen(ctx, ref, id) {
  const layers = Array.isArray(ref.layers) ? ref.layers : [];
  if (layers.length === 0) {
    ctx.warnings.push({ path: id, message: "screen pass has no layers" });
    return null;
  }
  const scope = newScope(ctx.clockPhases, ctx.warnings);
  scope.builtins.add("uView");
  const chunks = [];
  const uniforms = [];
  const pending = [];
  layers.forEach((layer, j) => {
    const path = `${id}.layers.${j}`;
    const def = resolveRef(layer, "layer", path, ctx.scene, ctx.registry, scope.errors);
    if (!def) return;
    const instance = `layer_${j}`;
    const fn = `${instance}_${ident(def.name)}`;
    const v = valuesFor(ctx, def, layer, path, scope.errors);
    const linked = linkChunk({ def, path, fn, uniform: `u_${instance}` }, scope);
    const usedSet = new Set(linked.usedParams);
    for (const key of Object.keys(def.params)) {
      const param = def.params[key];
      const uniform = usedSet.has(key) ? `u_${instance}.${key}` : null;
      if (uniform)
        uniforms.push({
          name: uniform,
          type: glslType(param),
          path: `${path}.${key}`
        });
      pending.push([
        `${path}.${key}`,
        {
          param,
          value: v[key],
          bindings: uniform ? [{ pass: id, uniform }] : [],
          target: null,
          key
        }
      ]);
    }
    chunks.push({
      code: linked.code,
      path,
      plugin: def.name,
      fn,
      struct: uniformStruct(instance, def.params, linked.usedParams)
    });
  });
  if (scope.errors.length > 0) {
    ctx.errors.push(...scope.errors);
    return null;
  }
  for (const [path, entry] of pending) ctx.params.set(path, entry);
  const src = new SourceBuilder();
  src.add("#version 300 es\nprecision highp float;\nprecision highp int;");
  for (const b of [...scope.builtins].sort())
    src.add(`uniform ${b === "uView" ? "vec4" : "float"} ${b};`);
  src.add("in vec2 vPx;\nout vec4 outColor;");
  for (const c of chunks) if (c.struct) src.add(c.struct);
  for (const h of scope.helperCode) src.addMapped(h.code, h.path, h.plugin);
  for (const c of chunks) src.addMapped(c.code, c.path, c.plugin);
  src.add(ENCODE_GLSL);
  const body = chunks.map((c) => `  c = ${c.fn}(vPx);
  acc = c + acc * (1.0 - c.a);`).join("\n");
  src.add(
    `void main() {
  vec4 acc = vec4(0.0);
  vec4 c;
${body}
  ${writeColor(ctx.linear, "acc")}
}`
  );
  const fragment = src.toString();
  const program = {
    id: hash(`${SCREEN_VERTEX}\0${fragment}`),
    lang: "glsl300es",
    vertex: SCREEN_VERTEX,
    fragment,
    sourceMap: src.map
  };
  const pass = {
    id,
    kind: "screen",
    program: program.id,
    primitive: "fullscreen",
    blend: "premultiplied",
    uniforms,
    builtins: [...scope.builtins].filter((b) => !b.startsWith("uPhase_")).sort(),
    phases: [...scope.phaseMap].sort().map(([uniform, name]) => ({ uniform, name })),
    reads: [],
    writes: ["screen"]
  };
  return { pass, program };
}
export {
  compile
};
