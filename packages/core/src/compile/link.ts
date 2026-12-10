import type { Definition } from '../define/types.js';
import { glslType } from '../params/coerce.js';
import type { ParamSchema } from '../params/types.js';
import type { SignalUniformIR } from './ir.js';
import { type Token, tokenize } from './tokenize.js';

/** A linker problem, with the scene path of the plugin use it came from (NFR-053). */
export interface LinkIssue {
  readonly path: string;
  readonly message: string;
}

/** One block of program lines and where it came from (glsl-linker spec, step 8). */
export interface SourceMapEntry {
  /** First and last program line of the block, 1-based and inclusive. */
  readonly start: number;
  readonly end: number;
  /** Scene path of the plugin use, e.g. `passes.0.layers.1`. */
  readonly path: string;
  /** Plugin name, e.g. `acme/disc`. */
  readonly plugin: string;
}

/** Per-program state shared by every chunk linked into it. */
export interface ProgramScope {
  /** Phase names the clock defines. */
  readonly phases: ReadonlySet<string>;
  /** Built-in uniforms used so far: `uTime`, `uView`, `uPhase_<name>`. */
  readonly builtins: Set<string>;
  /** Phase uniforms used so far → clock phase names (`uPhase_main_intro` → `main.intro`). */
  readonly phaseMap: Map<string, string>;
  /** Helper function names by definition, in dependency order. */
  readonly helpers: Map<Definition, string>;
  /** Linked helper sources, in dependency order. */
  readonly helperCode: { code: string; path: string; plugin: string }[];
  /** Signal uniforms read so far, by uniform name (ADR-0024). */
  readonly signals: Map<string, SignalUniformIR>;
  readonly errors: LinkIssue[];
  readonly warnings: LinkIssue[];
}

/** What a chunk needs to be linked. */
export interface ChunkUse {
  readonly def: Definition;
  /** Scene path of this use. */
  readonly path: string;
  /** Function name `$fn` becomes. */
  readonly fn: string;
  /** Uniform struct instance `$p.x` reads from, e.g. `u_layer_0`. */
  readonly uniform: string;
  /** Whether `$a.name` (the `Attribs a` argument) is in scope: operators and look vertex chunks. */
  readonly attribs?: boolean;
  /** GLSL to link instead of `def.glsl` (a look's vertex or fragment chunk). */
  readonly source?: string;
  /** Child name → function `$c.<name>` calls (ADR-0021). */
  readonly children?: ReadonlyMap<string, string>;
  /** Output name → uniform expression `$o.<name>` reads. */
  readonly outputs?: ReadonlyMap<string, string>;
  /** `state` child name → expression `$st.<child>` becomes (`a.state_<name>`). */
  readonly states?: ReadonlyMap<string, string>;
  /** `signal` child name → the scene signal's key and uniform fields, for `$s.<child>.<field>`. */
  readonly signals?: ReadonlyMap<
    string,
    { readonly key: string; readonly fields: ReadonlyMap<string, SignalUniformIR> }
  >;
  /** Phases the operator declares: local name → `[uniform, clock name]`. */
  readonly phases?: ReadonlyMap<string, readonly [string, string]>;
  /** Warn about params this chunk doesn't read (default true; looks check both stages together). */
  readonly warnUnused?: boolean;
}

/** A linked chunk: code plus the params its GLSL reads. */
export interface LinkedChunk {
  readonly code: string;
  readonly usedParams: readonly string[];
  /** Attributes the chunk reads through `$a.<name>`. */
  readonly usedAttribs: readonly string[];
}

// Top-level declarations a chunk may not make (FR-072): the linker owns the interface.
const BANNED = new Set(['uniform', 'in', 'out', 'attribute', 'varying', 'layout', 'buffer']);

/** A GLSL-safe identifier fragment from a plugin name (`acme/my-disc` → `my_disc`). */
export function ident(name: string): string {
  const short = name.slice(name.indexOf('/') + 1);
  return short.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'x';
}

const next = (t: readonly Token[], i: number): number => {
  let j = i;
  while (j < t.length && (t[j]?.kind === 'ws' || t[j]?.kind === 'nl' || t[j]?.kind === 'comment'))
    j++;
  return j;
};
const prev = (t: readonly Token[], i: number): number => {
  let j = i;
  while (j >= 0 && (t[j]?.kind === 'ws' || t[j]?.kind === 'nl' || t[j]?.kind === 'comment')) j--;
  return j;
};

/** Names a chunk declares at file scope (functions, consts, structs), other than `$fn`. */
function topLevelNames(t: readonly Token[]): Set<string> {
  const names = new Set<string>();
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    const tok = t[i] as Token;
    if (tok.kind === 'punct') {
      if (tok.value === '{' || tok.value === '(') depth++;
      else if (tok.value === '}' || tok.value === ')') depth--;
      continue;
    }
    if (depth !== 0 || tok.kind !== 'ident') continue;
    const before = t[prev(t, i - 1)];
    const after = t[next(t, i + 1)];
    const declared =
      (before?.kind === 'ident' && before.value === 'struct') ||
      (before?.kind === 'ident' &&
        after?.kind === 'punct' &&
        (after.value === '(' || after.value === '=' || after.value === ';' || after.value === '['));
    if (declared) names.add(tok.value);
  }
  return names;
}

/**
 * Link one chunk: check its file-scope declarations, then rewrite placeholders. Comments are
 * dropped but their line breaks kept, so chunk line numbers survive for the source map.
 */
export function linkChunk(use: ChunkUse, scope: ProgramScope): LinkedChunk {
  const { def, path } = use;
  const src = use.source ?? def.glsl ?? '';
  const t = tokenize(src);
  const errors = scope.errors;
  const err = (line: number, message: string) =>
    errors.push({ path, message: `${def.name}, line ${line}: ${message}` });

  // File-scope checks (FR-072).
  let depth = 0;
  for (const tok of t) {
    if (tok.kind === 'punct') {
      if (tok.value === '{' || tok.value === '(') depth++;
      else if (tok.value === '}' || tok.value === ')') depth--;
    } else if (tok.kind === 'ident' && depth === 0 && BANNED.has(tok.value)) {
      err(
        tok.line,
        `chunks can't declare "${tok.value}" at file scope; use params ($p.name) instead`,
      );
    } else if (tok.kind === 'pp' && /^#\s*(version|extension)\b/.test(tok.value)) {
      err(tok.line, `chunks can't contain ${tok.value.split(/\s+/)[0]}; the linker writes it`);
    }
  }

  const locals = topLevelNames(t);
  const params: ParamSchema = def.params;
  const used = new Set<string>();
  const attribs = new Set<string>();
  let out = '';
  for (let i = 0; i < t.length; i++) {
    const tok = t[i] as Token;
    switch (tok.kind) {
      case 'comment':
        out += tok.value.replace(/[^\n]/g, '');
        continue;
      case 'ident':
        out += locals.has(tok.value) ? `${use.fn}_${tok.value}` : tok.value;
        continue;
      case 'ph':
        break;
      default:
        out += tok.value;
        continue;
    }
    // Placeholders.
    const name = tok.value;
    const field = (): string | null => {
      const dot = t[i + 1];
      const id = t[i + 2];
      if (dot?.value !== '.' || id?.kind !== 'ident') return null;
      i += 2;
      return id.value;
    };
    const arg = (): string | null => {
      const open = next(t, i + 1);
      const id = next(t, open + 1);
      const close = next(t, id + 1);
      if (t[open]?.value !== '(' || t[id]?.kind !== 'ident' || t[close]?.value !== ')') return null;
      i = close;
      return (t[id] as Token).value;
    };
    if (name === '$fn') {
      out += use.fn;
    } else if (name === '$p') {
      const key = field();
      const param = key === null ? undefined : params[key];
      if (key === null) err(tok.line, '$p must be followed by .name');
      else if (!param) err(tok.line, `unknown param "$p.${key}"`);
      else if (glslType(param) === null)
        err(tok.line, `$p.${key} is structural and has no GLSL value`);
      else used.add(key);
      out += key === null ? '0.0' : `${use.uniform}.${key}`;
    } else if (name === '$a') {
      const key = field();
      if (key === null) err(tok.line, '$a must be followed by .name');
      else if (!use.attribs)
        err(tok.line, `$a.${key}: attributes aren't available in ${def.kind} chunks`);
      else attribs.add(key);
      out += use.attribs && key !== null ? `a.${key}` : '0.0';
    } else if (name === '$c') {
      const key = field();
      const fn = key === null ? undefined : use.children?.get(key);
      if (key === null) err(tok.line, '$c must be followed by a child name: $c.shapes(...)');
      else if (!fn) err(tok.line, `unknown child "$c.${key}"; declare it in children`);
      out += fn ?? 'pp_missing';
    } else if (name === '$o') {
      const key = field();
      const expr = key === null ? undefined : use.outputs?.get(key);
      if (key === null) err(tok.line, '$o must be followed by .name');
      else if (!expr) err(tok.line, `unknown output "$o.${key}"; declare it in outputs`);
      out += expr ?? '0.0';
    } else if (name === '$st') {
      const key = field();
      const expr = key === null ? undefined : use.states?.get(key);
      if (key === null) err(tok.line, '$st must be followed by a child name: $st.scatter');
      else if (!expr) err(tok.line, `unknown state child "$st.${key}"; declare it in children`);
      else if (!use.attribs)
        err(tok.line, `$st.${key}: state isn't available in ${def.kind} chunks`);
      out += expr && use.attribs ? expr : 'vec4(0.0)';
    } else if (name === '$s') {
      const key = field();
      const f = key === null ? null : field();
      const sig = key === null ? undefined : use.signals?.get(key);
      const u = f === null ? undefined : sig?.fields.get(f);
      if (key === null || f === null)
        err(tok.line, '$s must be followed by a child and a field: $s.trail.points');
      else if (!sig) err(tok.line, `unknown signal child "$s.${key}"; declare it in children`);
      else if (!u) err(tok.line, `signal "${sig.key}" has no field "${f}"`);
      if (u) scope.signals.set(u.uniform, u);
      out += u ? u.uniform : '0.0';
    } else if (name === '$time') {
      scope.builtins.add('uTime');
      out += 'uTime';
    } else if (name === '$view') {
      scope.builtins.add('uView');
      out += 'uView';
    } else if (name === '$phase') {
      const phase = arg();
      const own = phase === null ? undefined : use.phases?.get(phase);
      if (phase === null) err(tok.line, '$phase needs a phase name: $phase(intro)');
      else if (own) {
        scope.builtins.add(own[0]);
        scope.phaseMap.set(own[0], own[1]);
      } else if (!scope.phases.has(phase))
        err(tok.line, `unknown phase "${phase}"; add it to the scene clock`);
      else {
        scope.builtins.add(`uPhase_${phase}`);
        scope.phaseMap.set(`uPhase_${phase}`, phase);
      }
      out += phase === null ? '0.0' : (own?.[0] ?? `uPhase_${phase}`);
    } else if (name === '$helper') {
      const h = arg();
      const fn = h === null ? null : helperFor(def, h, path, scope);
      if (h === null) err(tok.line, '$helper needs a helper name: $helper(rotateY)');
      else if (fn === null) err(tok.line, `helper "${h}" isn't in this plugin's requires`);
      out += fn ?? 'pp_missing';
    } else {
      err(tok.line, `unknown placeholder "${name}"`);
      out += name;
    }
  }

  // Params of plugins with CPU hooks may be read by the hooks instead of GLSL.
  const hooks = def.hooks as Record<string, unknown> | undefined;
  const cpu = !!hooks && ('frame' in hooks || 'phases' in hooks || 'sleepWhen' in hooks);
  for (const key of use.warnUnused === false || cpu ? [] : Object.keys(params)) {
    const param = params[key];
    if (param && !used.has(key) && glslType(param) !== null) {
      scope.warnings.push({
        path: `${path}.${key}`,
        message: `${def.name}: param "${key}" is never read in GLSL`,
      });
    }
  }
  return { code: out, usedParams: [...used], usedAttribs: [...attribs] };
}

/** Resolve `$helper(name)` against a definition's `requires`, linking the helper once. */
function helperFor(
  owner: Definition,
  name: string,
  path: string,
  scope: ProgramScope,
): string | null {
  for (const h of owner.requires ?? []) {
    const def = ('definition' in h ? h.definition : h) as Definition;
    if (def.name === name || def.name.slice(def.name.indexOf('/') + 1) === name) {
      return linkHelper(def, path, scope, new Set());
    }
  }
  return null;
}

function linkHelper(
  def: Definition,
  path: string,
  scope: ProgramScope,
  visiting: Set<Definition>,
): string {
  const known = scope.helpers.get(def);
  if (known) return known;
  const fn = `h_${def.name.replace(/[^A-Za-z0-9]+/g, '_')}`;
  if (visiting.has(def)) {
    scope.errors.push({ path, message: `helper ${def.name} requires itself` });
    return fn;
  }
  visiting.add(def);
  // Dependencies first, so they are declared before use.
  for (const dep of def.requires ?? []) {
    linkHelper(('definition' in dep ? dep.definition : dep) as Definition, path, scope, visiting);
  }
  const linked = linkChunk({ def, path, fn, uniform: 'pp_none' }, scope);
  scope.helpers.set(def, fn);
  scope.helperCode.push({ code: linked.code, path, plugin: def.name });
  return fn;
}

/** Assembles program text block by block, recording a source map. */
export class SourceBuilder {
  private text = '';
  private line = 1;
  readonly map: SourceMapEntry[] = [];

  /** Append linker-written code. */
  add(code: string): void {
    const s = code.endsWith('\n') ? code : `${code}\n`;
    this.text += s;
    this.line += countLines(s);
  }

  /** Append a plugin's linked code, mapped to its scene path. */
  addMapped(code: string, path: string, plugin: string): void {
    const start = this.line;
    this.add(code);
    this.map.push({ start, end: this.line - 1, path, plugin });
  }

  toString(): string {
    return this.text;
  }
}

function countLines(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
  return n;
}

/**
 * Declaration of the uniform struct for plugin use `id` (`S_<id>`, `u_<id>`), or `''` when it
 * reads nothing. `extra` adds fields that aren't params (operator outputs: `[type, name]`).
 */
export function uniformStruct(
  id: string,
  schema: ParamSchema,
  used: readonly string[],
  extra: readonly (readonly [string, string])[] = [],
): string {
  if (used.length === 0 && extra.length === 0) return '';
  const fields = [
    ...used.map((k) => `  ${glslType(schema[k] as never)} ${k};`),
    ...extra.map(([type, name]) => `  ${type} ${name};`),
  ].join('\n');
  return `struct S_${id} {\n${fields}\n};\nuniform S_${id} u_${id};\n`;
}
