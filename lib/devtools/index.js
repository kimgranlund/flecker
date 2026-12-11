// src/dom.ts
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === void 0 || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") {
      el.addEventListener(k.slice(2), v);
    } else if (k in el && k !== "list" && k !== "form") {
      el[k] = v;
    } else {
      el.setAttribute(k, v === true ? "" : String(v));
    }
  }
  for (const c of children)
    if (c !== null && c !== false && c !== void 0 && c !== "") el.append(c);
  return el;
}
var fmt = (n) => Number.isFinite(n) ? String(Math.round(n * 1e3) / 1e3) : String(n);

// src/glsl.ts
var norm = (path) => path.replace(/\[(\d+)\]/g, ".$1");
var concerns = (error, use) => error === use || error.startsWith(`${use}.`) || use.startsWith(`${error}.`);
function glslPanel(player) {
  const pick = h("select", { "data-action": "program", onchange: () => render() });
  let stage = "fragment";
  const stages = ["vertex", "fragment"].map(
    (s) => h(
      "button",
      {
        type: "button",
        role: "tab",
        "data-stage": s,
        onclick: () => {
          stage = s;
          render();
        }
      },
      s
    )
  );
  const code = h("pre", { class: "glsl", "data-out": "glsl" });
  const el = h(
    "div",
    { class: "panel", "data-panel": "glsl" },
    h("div", { class: "row" }, pick, ...stages),
    code
  );
  const errors = [];
  const render = () => {
    for (const b of stages) b.setAttribute("aria-selected", String(b.dataset.stage === stage));
    const info = player.debug.inspect();
    const program = info?.ir.programs.find((p) => p.id === pick.value);
    code.replaceChildren();
    if (!program) return;
    const source = stage === "vertex" ? program.vertex : program.fragment;
    const map = (stage === "vertex" ? program.vertexSourceMap : program.sourceMap) ?? [];
    const lines = source.split("\n");
    const width = String(lines.length).length;
    for (let i = 0; i < lines.length; i++) {
      const n = i + 1;
      let use;
      for (const e of map)
        if (e.start <= n && n <= e.end && (!use || e.end - e.start < use.end - use.start)) use = e;
      const failed = use && errors.find((x) => concerns(norm(x.path), norm(use.path)));
      for (const e of map)
        if (e.start === n) {
          const bad = errors.find((x) => concerns(norm(x.path), norm(e.path)));
          code.append(
            h(
              "span",
              {
                class: "use",
                "data-plugin": e.plugin,
                "data-path": e.path,
                "data-error": bad ? "" : void 0,
                title: bad?.message
              },
              `${e.plugin} \xB7 ${e.path}${bad ? ` \xB7 ${bad.message}` : ""}`
            )
          );
        }
      code.append(
        h(
          "span",
          {
            class: "line",
            "data-line": n,
            "data-plugin": use?.plugin,
            "data-path": use?.path,
            "data-error": failed ? "" : void 0
          },
          h("span", { class: "n" }, String(n).padStart(width)),
          `${lines[i]}
`
        )
      );
    }
  };
  const refresh = () => {
    const info = player.debug.inspect();
    const keep = pick.value;
    pick.replaceChildren();
    if (!info) return render();
    for (const program of info.ir.programs) {
      const users = info.ir.passes.filter((p) => p.program === program.id);
      const label = users.map((p) => `${p.id} ${p.kind}`).join(", ") || program.id;
      pick.append(h("option", { value: program.id }, label));
    }
    if (info.ir.programs.some((p) => p.id === keep)) pick.value = keep;
    else {
      const first = info.ir.programs.find((p) => p.sourceMap.length > 0) ?? info.ir.programs[0];
      if (first) pick.value = first.id;
    }
    render();
  };
  const off = player.on("error", (e) => {
    errors.push({ path: e.path, message: e.message });
    if (errors.length > 20) errors.shift();
    if (el.isConnected) render();
  });
  return { el, refresh, dispose: off };
}

// src/graph.ts
function graphPanel(player) {
  const el = h("div", { class: "panel", "data-panel": "graph" });
  const sleep = /* @__PURE__ */ new Map();
  const refresh = () => {
    sleep.clear();
    el.replaceChildren();
    const info = player.debug.inspect();
    if (!info) {
      el.append(h("p", { class: "muted" }, "Waiting for the scene to compile\u2026"));
      return;
    }
    const { ir } = info;
    const list = h("ol", { class: "passes" });
    for (const pass of ir.passes) {
      const state = pass.state ? ir.states.find((s) => s.id === pass.state) : void 0;
      const awake = state ? h("span", { class: "badge", "data-out": "awake" }) : null;
      if (state && awake) sleep.set(state.name, awake);
      const io = [
        pass.reads.length ? `reads ${pass.reads.join(", ")}` : "",
        pass.writes.length ? `writes ${pass.writes.join(", ")}` : ""
      ].filter(Boolean);
      list.append(
        h(
          "li",
          { "data-pass": pass.id, "data-kind": pass.kind },
          h(
            "div",
            { class: "row" },
            h("code", {}, pass.id),
            h("span", { class: "kind" }, pass.kind),
            awake
          ),
          pass.set && h(
            "div",
            { class: "muted" },
            `${pass.set} \xB7 ${(pass.count ?? 0).toLocaleString()} points`
          ),
          io.length > 0 && h("div", { class: "io" }, io.join(" \xB7 ")),
          pass.program && h("div", { class: "muted" }, `program ${pass.program}`)
        )
      );
    }
    el.append(h("p", { class: "muted" }, `${ir.passes.length} passes in order`), list);
    if (ir.targets.length > 0) {
      el.append(
        h("p", { class: "muted" }, "Targets"),
        h(
          "ul",
          { class: "changed" },
          ...ir.targets.map(
            (t) => h("li", { "data-target": t.id }, h("code", {}, t.id), `${t.size}\xB2 ${t.format}`)
          )
        )
      );
    }
    if (ir.states.length > 0) {
      el.append(
        h("p", { class: "muted" }, "Simulation state"),
        h(
          "ul",
          { class: "changed" },
          ...ir.states.map(
            (s) => h(
              "li",
              { "data-state": s.id },
              h("code", {}, s.id),
              `${s.set} \xB7 ${s.count.toLocaleString()} \xD7 2 vec4`
            )
          )
        )
      );
    }
    update(true);
  };
  let last = 0;
  const update = (force = false) => {
    const now = performance.now();
    if (!force && now - last < 250) return;
    last = now;
    for (const [name, badge] of sleep) {
      const on = player.awake[name] === true;
      badge.textContent = on ? "awake" : "asleep";
      badge.dataset.on = String(on);
    }
  };
  const off = player.on("frame", () => update());
  return { el, refresh, dispose: off };
}

// src/params.ts
var num = (v) => typeof v === "number" ? v : Number(v);
var scalar = (p, key) => {
  const v = p[key];
  return typeof v === "number" ? v : void 0;
};
function numberControl(p, set, step) {
  const min = scalar(p, "min");
  const max = scalar(p, "max");
  const range = min !== void 0 && max !== void 0 ? h("input", {
    type: "range",
    min,
    max,
    step: step === "any" ? (max - min) / 200 : step,
    oninput: () => set(Number(range?.value))
  }) : null;
  const field = h("input", {
    type: "number",
    step,
    min,
    max,
    onchange: () => set(Number(field.value))
  });
  const unit = p.type === "angle" ? "\xB0" : p.unit ?? "";
  return {
    el: h("span", { class: "row" }, range, field, unit && h("span", { class: "unit" }, unit)),
    show(v) {
      field.value = fmt(num(v));
      if (range) range.value = String(v);
    }
  };
}
function vecControl(set, n) {
  const fields = Array.from(
    { length: n },
    () => h("input", {
      type: "number",
      step: "any",
      onchange: () => set(fields.map((f) => Number(f.value)))
    })
  );
  return {
    el: h("span", { class: "row vec" }, ...fields),
    show(v) {
      const a = v;
      fields.forEach((f, i) => {
        f.value = fmt(a[i] ?? 0);
      });
    }
  };
}
function colorControl(set) {
  let alpha = "";
  const pick = h("input", { type: "color", oninput: () => set(pick.value + alpha) });
  const hex = h("code", {});
  return {
    el: h("span", { class: "row" }, pick, hex),
    show(v) {
      const s = String(v);
      const long = s.length === 4 || s.length === 5 ? `#${[...s.slice(1)].map((c) => c + c).join("")}` : s;
      pick.value = long.slice(0, 7);
      alpha = long.slice(7, 9);
      hex.textContent = s;
    }
  };
}
function control(info, set) {
  const p = info.param;
  switch (p.type) {
    case "float":
    case "angle":
      return numberControl(p, set, "any");
    case "int":
    case "count":
      return numberControl(p, set, 1);
    case "vec2":
    case "vec3":
    case "vec4":
      return vecControl(set, Number(p.type.slice(3)));
    case "color":
      return colorControl(set);
    case "bool": {
      const box = h("input", { type: "checkbox", onchange: () => set(box.checked) });
      return {
        el: box,
        show: (v) => {
          box.checked = v === true;
        }
      };
    }
    case "enum": {
      const sel = h(
        "select",
        { onchange: () => set(sel.value) },
        ...p.values.map((v) => h("option", { value: String(v) }, String(v)))
      );
      return {
        el: sel,
        show: (v) => {
          sel.value = String(v);
        }
      };
    }
    case "text": {
      const field = h("input", { type: "text", onchange: () => set(field.value) });
      return {
        el: field,
        show: (v) => {
          field.value = String(v);
        }
      };
    }
    default: {
      const code = h("code", {});
      const name = (v) => v?.name ?? JSON.stringify(v);
      return {
        el: code,
        show: (v) => {
          code.textContent = name(v);
        }
      };
    }
  }
}
var groupOf = (path) => path.slice(0, path.lastIndexOf("."));
function paramsPanel(player) {
  const el = h("div", { class: "panel", "data-panel": "params" });
  let unsubs = [];
  const clear = () => {
    for (const u of unsubs) u();
    unsubs = [];
  };
  const refresh = () => {
    clear();
    const info = player.debug.inspect();
    const open = new Set(
      [...el.querySelectorAll("details[open]")].map((d) => d.dataset.group)
    );
    const first = el.childElementCount === 0;
    el.replaceChildren();
    if (!info) {
      el.append(h("p", { class: "muted" }, "Waiting for the scene to compile\u2026"));
      return;
    }
    const groups = /* @__PURE__ */ new Map();
    for (const p of info.params) {
      if (p.param.hidden) continue;
      const g = groupOf(p.path);
      groups.set(g, [...groups.get(g) ?? [], p]);
    }
    for (const [group, list] of groups) {
      const details = h(
        "details",
        { "data-group": group, open: first || open.has(group) },
        h("summary", {}, group)
      );
      for (const p of list) {
        const set = (v) => player.params.set(p.path, v);
        const c = control(p, set);
        c.show(player.params.get(p.path) ?? p.value);
        unsubs.push(player.params.subscribe(p.path, (v) => c.show(v)));
        const label = p.param.label ?? p.path.slice(group.length + 1);
        details.append(
          h(
            "label",
            { class: "param", "data-path": p.path, "data-type": p.param.type, title: p.path },
            h(
              "span",
              { class: "name" },
              label,
              p.structural && h("span", { class: "badge" }, "rebuilds")
            ),
            c.el
          )
        );
      }
      el.append(details);
    }
  };
  return { el, refresh, dispose: clear };
}

// src/perf.ts
function perfPanel(player) {
  const fps = h("code", { "data-out": "fps" });
  const interval = h("code", { "data-out": "interval" });
  const tier = h("code", { "data-out": "tier" });
  const note = h("p", { class: "muted", "data-out": "gpu-note" });
  const rows = h("tbody", {});
  const total = h("code", { "data-out": "gpu-total" });
  let timing = false;
  const toggle = h("input", {
    type: "checkbox",
    "data-action": "timing",
    onchange: () => {
      timing = player.debug.timePasses(toggle.checked);
      const refused = toggle.checked && !timing;
      if (refused) toggle.checked = false;
      note.textContent = refused ? "GPU timing is not available here (needs EXT_disjoint_timer_query_webgl2)." : "";
      showTimes();
    }
  });
  const el = h(
    "div",
    { class: "panel", "data-panel": "perf" },
    h(
      "dl",
      { class: "readout" },
      h("dt", {}, "fps"),
      h("dd", {}, fps),
      h("dt", {}, "frame"),
      h("dd", {}, interval),
      h("dt", {}, "tier"),
      h("dd", {}, tier)
    ),
    h("label", { class: "row" }, toggle, "Time each pass on the GPU"),
    note,
    h(
      "table",
      { class: "times" },
      h("thead", {}, h("tr", {}, h("th", {}, "pass"), h("th", {}, "GPU ms"))),
      rows,
      h("tfoot", {}, h("tr", {}, h("th", {}, "total"), h("td", {}, total)))
    )
  );
  const cells = /* @__PURE__ */ new Map();
  const showTimes = () => {
    const times = player.debug.passTimes();
    if (times.size === 0) {
      cells.clear();
      rows.replaceChildren();
    }
    let sum = 0;
    for (const [id, ms] of times) {
      let cell = cells.get(id);
      if (!cell) {
        cell = h("td", {});
        cells.set(id, cell);
        rows.append(h("tr", { "data-pass": id }, h("td", {}, h("code", {}, id)), cell));
      }
      cell.textContent = fmt(ms);
      sum += ms;
    }
    total.textContent = times.size > 0 ? fmt(sum) : "\u2013";
  };
  let windowStart = 0;
  let frames = 0;
  let lastAt = 0;
  let intervals = 0;
  const onFrame = () => {
    const now = performance.now();
    if (lastAt > 0) intervals += now - lastAt;
    lastAt = now;
    frames++;
    if (windowStart === 0) windowStart = now;
    const span = now - windowStart;
    if (span < 500) return;
    fps.textContent = fmt(Math.round(frames * 1e4 / span) / 10);
    interval.textContent = `${fmt(intervals / Math.max(1, frames - 1))} ms`;
    tier.textContent = player.tier;
    if (timing) showTimes();
    windowStart = now;
    frames = 0;
    intervals = 0;
    lastAt = now;
  };
  const off = player.on("frame", onFrame);
  const refresh = () => {
    cells.clear();
    rows.replaceChildren();
    tier.textContent = player.tier;
    if (!fps.textContent) fps.textContent = "\u2013";
    if (!interval.textContent) interval.textContent = "\u2013";
    showTimes();
  };
  return {
    el,
    refresh,
    dispose: () => {
      off();
      if (timing) player.debug.timePasses(false);
      timing = false;
    }
  };
}

// src/presets.ts
var same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function presetsPanel(player) {
  const text = h("textarea", { rows: 8, spellcheck: false, "data-out": "preset" });
  const changed = h("ul", { class: "changed", "data-out": "changed" });
  const exportNow = () => {
    text.value = JSON.stringify(player.params.toJSON(), null, 2);
  };
  const download = () => {
    exportNow();
    const preset = player.params.toJSON();
    const name = `${(preset.scene ?? "scene").replace(/[^\w-]+/g, "-")}-preset.json`;
    const url = URL.createObjectURL(new Blob([text.value], { type: "application/json" }));
    h("a", { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
  };
  let scene;
  const authored = /* @__PURE__ */ new Map();
  const refresh = () => {
    const info = player.debug.inspect();
    changed.replaceChildren();
    if (!info) return;
    const name = player.params.toJSON().scene;
    if (name !== scene) {
      scene = name;
      authored.clear();
    }
    for (const p of info.params) {
      if (!authored.has(p.path)) authored.set(p.path, p.value);
      const base = authored.get(p.path);
      const value = player.params.get(p.path);
      if (same(value, base)) continue;
      changed.append(
        h(
          "li",
          { "data-path": p.path },
          h("code", {}, p.path),
          h(
            "button",
            {
              type: "button",
              title: `Reset to ${JSON.stringify(base)}`,
              onclick: () => {
                player.params.set(p.path, base);
                refresh();
              }
            },
            "Reset"
          )
        )
      );
    }
    if (changed.childElementCount === 0)
      changed.append(h("li", { class: "muted" }, "As the scene sets them"));
  };
  const el = h(
    "div",
    { class: "panel", "data-panel": "presets" },
    h(
      "div",
      { class: "row" },
      h("button", { type: "button", "data-action": "export", onclick: exportNow }, "Export"),
      h("button", { type: "button", "data-action": "download", onclick: download }, "Download"),
      h(
        "button",
        {
          type: "button",
          "data-action": "load",
          onclick: () => {
            player.params.load(text.value);
            refresh();
          }
        },
        "Load"
      )
    ),
    text,
    h("p", { class: "muted" }, "Changed from the scene"),
    changed
  );
  return { el, refresh, dispose: () => {
  } };
}

// src/style.ts
var STYLE = `
:host { all: initial; }
.shell {
  position: fixed; top: var(--flecker-devtools-top, 12px); right: var(--flecker-devtools-right, 12px);
  z-index: 2147483000;
  width: min(400px, calc(100vw - 24px)); max-height: calc(100vh - var(--flecker-devtools-top, 12px) - 12px);
  display: flex; flex-direction: column;
  font: 12px/1.4 system-ui, sans-serif; color: #e7e7ee;
  background: rgb(20 20 28 / 0.94); border: 1px solid #3a3a4a; border-radius: 10px;
  box-shadow: 0 8px 28px rgb(0 0 0 / 0.45); overflow: hidden;
  backdrop-filter: blur(8px);
}
header { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid #2c2c3a; }
nav { display: flex; flex-wrap: wrap; gap: 2px; flex: 1; }
button {
  font: inherit; color: inherit; background: #2a2a38; border: 1px solid #3a3a4a;
  border-radius: 6px; padding: 3px 8px; cursor: pointer;
}
button:hover { background: #34344a; }
button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, summary:focus-visible {
  outline: 2px solid #8ab4ff; outline-offset: 1px;
}
[role=tab] { background: transparent; border-color: transparent; padding: 3px 6px; }
[role=tab][aria-selected=true] { background: #34344a; border-color: #4a4a5e; }
.fold { width: 26px; padding: 3px 0; }
.fold::before { content: '\u2013'; }
[data-collapsed] .fold::before { content: '+'; }
[data-collapsed] .body, [data-collapsed] .status, [data-collapsed] nav { display: none; }
/* Collapsed, it shrinks to a small labelled button in its corner. */
.shell[data-collapsed] { width: auto; }
[data-collapsed] header { border-bottom: 0; }
.label { display: none; font-weight: 600; }
[data-collapsed] .label { display: inline; }
.body { overflow: auto; padding: 4px 10px 10px; }
details { border-bottom: 1px solid #2c2c3a; padding: 4px 0; }
summary { cursor: pointer; color: #a9a9c0; font-family: ui-monospace, monospace; font-size: 11px; padding: 2px 0; }
.param { display: grid; grid-template-columns: 38% 1fr; align-items: center; gap: 6px; padding: 2px 0; }
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badge { margin-left: 4px; font-size: 10px; color: #ffcf7a; border: 1px solid #6b5527; border-radius: 4px; padding: 0 3px; }
.row { display: flex; align-items: center; gap: 4px; min-width: 0; }
.vec input { width: 0; flex: 1; }
input, select, textarea {
  font: 11px ui-monospace, monospace; color: inherit; background: #15151e;
  border: 1px solid #3a3a4a; border-radius: 4px; padding: 2px 4px; min-width: 0;
}
input[type=range] { flex: 1; padding: 0; accent-color: #8ab4ff; }
input[type=number] { width: 64px; }
input[type=color] { width: 28px; height: 20px; padding: 0; }
input[type=checkbox] { justify-self: start; accent-color: #8ab4ff; }
textarea { width: 100%; box-sizing: border-box; margin-top: 6px; resize: vertical; }
code { font: 11px ui-monospace, monospace; color: #c9c9da; }
.unit { color: #8a8aa0; }
.muted { color: #8a8aa0; margin: 8px 0 4px; }
.readout { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; margin: 8px 0; }
.readout dd { margin: 0; }
progress { width: 100%; accent-color: #8ab4ff; }
.changed { list-style: none; padding: 0; margin: 0; }
.changed li { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 2px 0; }
.status { margin: 0; padding: 6px 10px; border-top: 1px solid #2c2c3a; color: #8a8aa0; min-height: 1.4em; }
.status[data-kind=error] { color: #ff8a8a; }
.status[data-kind=warn] { color: #ffcf7a; }
[data-panel=glsl].shell { width: min(620px, calc(100vw - 24px)); }
.passes { list-style: none; padding: 0; margin: 0; }
.passes li { padding: 5px 0; border-bottom: 1px solid #2c2c3a; }
.kind { color: #8ab4ff; font-size: 11px; }
.io { font: 11px ui-monospace, monospace; color: #c9c9da; overflow-wrap: anywhere; }
.badge[data-on=true] { color: #8fe3a8; border-color: #2f6b45; }
.badge[data-on=false] { color: #8a8aa0; border-color: #3a3a4a; }
table.times { width: 100%; border-collapse: collapse; margin-top: 6px; font-variant-numeric: tabular-nums; }
.times th, .times td { text-align: left; padding: 2px 4px; border-bottom: 1px solid #2c2c3a; font-weight: normal; }
.times td:last-child, .times th:last-child { text-align: right; }
pre.glsl { margin: 6px 0 0; font: 11px/1.45 ui-monospace, monospace; white-space: pre; overflow: auto; max-height: 60vh; background: #15151e; border: 1px solid #3a3a4a; border-radius: 4px; padding: 4px 0; }
.glsl .line { display: block; padding: 0 6px; }
.glsl .line[data-plugin] { background: rgb(138 180 255 / 0.06); box-shadow: inset 2px 0 #4a6aa8; }
.glsl .n { color: #5a5a70; margin-right: 10px; user-select: none; }
.glsl .use { display: block; padding: 2px 6px; color: #8ab4ff; background: rgb(138 180 255 / 0.12); }
.glsl [data-error].use { color: #ff8a8a; background: rgb(255 120 120 / 0.14); }
.glsl [data-error].line { box-shadow: inset 2px 0 #ff8a8a; }
`;

// src/timeline.ts
function timelinePanel(player) {
  const play = h("button", {
    type: "button",
    "data-action": "play",
    onclick: () => {
      if (player.state === "running") player.pause();
      else player.play();
      update(true);
    }
  });
  const scrub = h("input", {
    type: "range",
    min: 0,
    step: 0.01,
    "data-action": "seek",
    oninput: () => {
      player.seek(Number(scrub.value));
      update(true);
    }
  });
  const elapsed = h("code", { "data-out": "elapsed" });
  const time = h("code", { "data-out": "time" });
  const tier = h("code", { "data-out": "tier" });
  const phases = h("div", { class: "phases" });
  const bars = /* @__PURE__ */ new Map();
  const el = h(
    "div",
    { class: "panel", "data-panel": "timeline" },
    h("div", { class: "row" }, play, scrub),
    h(
      "dl",
      { class: "readout" },
      h("dt", {}, "elapsed"),
      h("dd", {}, elapsed),
      h("dt", {}, "scene time"),
      h("dd", {}, time),
      h("dt", {}, "tier"),
      h("dd", {}, tier)
    ),
    h("p", { class: "muted" }, "Phases"),
    phases
  );
  let last = 0;
  const update = (force = false) => {
    const now = performance.now();
    if (!force && now - last < 100) return;
    last = now;
    const c = player.clock;
    play.textContent = player.state === "running" ? "Pause" : "Play";
    const max = Math.max(30, Math.ceil(c.end + 5), Math.ceil(c.elapsed * 1.25));
    if (Number(scrub.max) !== max) scrub.max = String(max);
    if (el.getRootNode().activeElement !== scrub)
      scrub.value = String(c.elapsed);
    elapsed.textContent = `${fmt(c.elapsed)} s`;
    time.textContent = `${fmt(c.time)} s`;
    tier.textContent = player.tier;
    for (const [name, v] of Object.entries(c.phases)) {
      let bar = bars.get(name);
      if (!bar) {
        bar = h("progress", { max: 1 });
        bars.set(name, bar);
        phases.append(
          h(
            "label",
            { class: "param", "data-phase": name },
            h("span", { class: "name" }, name),
            bar
          )
        );
      }
      bar.value = v;
    }
  };
  const off = [player.on("frame", () => update()), player.on("scene", () => update(true))];
  const refresh = () => {
    bars.clear();
    phases.replaceChildren();
    update(true);
  };
  return {
    el,
    refresh,
    dispose: () => {
      for (const f of off) f();
    }
  };
}

// src/index.ts
var TITLES = {
  params: "Params",
  timeline: "Timeline",
  presets: "Presets",
  graph: "Graph",
  perf: "Perf",
  glsl: "GLSL"
};
function attachDevtools(player, options = {}) {
  const host = h("div", { "data-flecker-devtools": "" });
  const { top, right } = options.position ?? {};
  if (top) host.style.setProperty("--flecker-devtools-top", top);
  if (right) host.style.setProperty("--flecker-devtools-right", right);
  const root = host.attachShadow({ mode: "open" });
  const panels = {
    params: paramsPanel(player),
    timeline: timelinePanel(player),
    presets: presetsPanel(player),
    graph: graphPanel(player),
    perf: perfPanel(player),
    glsl: glslPanel(player)
  };
  const names = Object.keys(panels);
  const tabs = names.map(
    (name) => h(
      "button",
      { type: "button", role: "tab", "data-tab": name, onclick: () => show(name) },
      TITLES[name]
    )
  );
  const status = h("p", { class: "status", role: "status", "data-out": "status" });
  const body = h("div", { class: "body" });
  const fold = h("button", {
    type: "button",
    class: "fold",
    "aria-label": "Collapse",
    onclick: () => {
      const shut = shell.toggleAttribute("data-collapsed");
      fold.setAttribute("aria-label", shut ? "Expand" : "Collapse");
    }
  });
  const shell = h(
    "section",
    {
      class: "shell",
      "aria-label": "Flecker devtools",
      "data-collapsed": options.collapsed
    },
    h(
      "header",
      {},
      h("span", { class: "label" }, "Devtools"),
      h("nav", { role: "tablist" }, ...tabs),
      fold
    ),
    body,
    status
  );
  root.append(h("style", {}, STYLE), shell);
  let current = options.panel ?? "params";
  function show(name) {
    current = name;
    shell.dataset.panel = name;
    for (const t of tabs) t.setAttribute("aria-selected", String(t.dataset.tab === name));
    panels[name].refresh();
    body.replaceChildren(panels[name].el);
  }
  const off = [
    player.on("scene", () => panels[current].refresh()),
    player.on("error", (e) => {
      status.textContent = `${e.path}: ${e.message}`;
      status.dataset.kind = "error";
    }),
    player.on("warn", (w) => {
      status.textContent = `${w.path}: ${w.message}`;
      status.dataset.kind = "warn";
    })
  ];
  show(current);
  (options.parent ?? document.body).append(host);
  let attached = true;
  return {
    element: host,
    show,
    detach() {
      if (!attached) return;
      attached = false;
      for (const f of off) f();
      for (const p of Object.values(panels)) p.dispose();
      host.remove();
    }
  };
}
export {
  attachDevtools
};
//# sourceMappingURL=index.js.map