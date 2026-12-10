/** Attributes and listeners for `h`: `on*` keys become listeners, the rest attributes or props. */
type Props = Record<string, unknown>;

/**
 * Make an element: `h('button', { class: 'tab', onclick: fn }, 'Params')`. Strings become
 * text nodes; `null`, `false`, `undefined` and empty-string children are skipped.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: (Node | string | null | false | undefined)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2), v as EventListener);
    } else if (k in el && k !== 'list' && k !== 'form') {
      (el as unknown as Record<string, unknown>)[k] = v;
    } else {
      el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const c of children)
    if (c !== null && c !== false && c !== undefined && c !== '') el.append(c);
  return el;
}

/** Format a number for a readout: up to 3 decimals, no trailing zeros. */
export const fmt = (n: number): string =>
  Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : String(n);
