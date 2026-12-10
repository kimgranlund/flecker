import type { Issue } from '../define/resolve.js';
import type { PassIR } from './ir.js';

/**
 * Order passes by the resources they read and write (pass-graph spec, FR-040): a pass runs
 * after every other pass that writes what it reads, and passes that write the screen keep
 * their declaration order (painter's order). Ties keep declaration order. Passes caught in a
 * cycle are reported and left out (ADR-0019); a pass reading its own output (a simulation's
 * previous state) is not a cycle.
 */
export function orderPasses(passes: readonly PassIR[], errors: Issue[]): PassIR[] {
  const n = passes.length;
  const writers = new Map<string, number[]>();
  passes.forEach((p, i) => {
    for (const w of p.writes) {
      if (w === 'screen') continue;
      const list = writers.get(w);
      if (list) list.push(i);
      else writers.set(w, [i]);
    }
  });
  const edges: number[][] = passes.map(() => []);
  const indegree = new Array<number>(n).fill(0);
  const add = (from: number, to: number) => {
    const out = edges[from] as number[];
    if (from === to || out.includes(to)) return;
    out.push(to);
    indegree[to] = (indegree[to] as number) + 1;
  };
  passes.forEach((p, i) => {
    for (const r of p.reads) for (const w of writers.get(r) ?? []) add(w, i);
  });
  let last = -1;
  passes.forEach((p, i) => {
    if (!p.writes.includes('screen')) return;
    if (last >= 0) add(last, i);
    last = i;
  });

  const done = new Array<boolean>(n).fill(false);
  const order: PassIR[] = [];
  for (;;) {
    let next = -1;
    for (let i = 0; i < n; i++) {
      if (!done[i] && indegree[i] === 0) {
        next = i;
        break;
      }
    }
    if (next < 0) break;
    done[next] = true;
    order.push(passes[next] as PassIR);
    for (const to of edges[next] as number[]) indegree[to] = (indegree[to] as number) - 1;
  }
  if (order.length < n) {
    const stuck = passes.filter((_, i) => !done[i]);
    for (const p of stuck)
      errors.push({
        path: p.id,
        message: `passes ${stuck.map((s) => s.id).join(', ')} read each other's output in a cycle`,
      });
  }
  return order;
}
