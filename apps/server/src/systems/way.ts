import { STEP_HEIGHT, WATER_LEVEL, type World } from "@dropzone/shared";

export interface Step { x: number; y: number; z: number }

/** Metres between two places looked at, and how many places one search may look at. */
const CELL = 0.55, MOST = 1100;
/** Half the width of the walker, and its height. */
const R = 0.3, TALL = 1.55;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => ({ x, z, l: Math.hypot(x, z) * CELL }));

interface Node extends Step { g: number; f: number; h: number; from: Node | null; ix: number; iz: number; done: boolean }

/**
 * A way on foot between two places, around everything that is solid, up and down stairs, through open doors, but not through windows.
 * Without one, `there` is false and the way leads as close to the goal as it gets.
 */
export function findWay(w: World, a: Step, b: Step, near: number, level: boolean): { way: Step[]; there: boolean } {
  const heap: Node[] = [], seen = new Map<number, Node | null>();
  const push = (n: Node) => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].f <= n.f) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
  const pop = () => {
    const top = heap[0], n = heap.pop()!; if (!heap.length) return top;
    let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[c].f >= n.f) break; heap[i] = heap[c]; i = c; }
    heap[i] = n; return top;
  };
  const left = (x: number, y: number, z: number) => Math.hypot(x - b.x, z - b.z) + (level ? Math.max(0, Math.abs(y - b.y) - 0.6) * 1.5 : 0);
  const key = (ix: number, iz: number, y: number) => ((ix + 512) * 1024 + iz + 512) * 64 + Math.max(0, Math.min(63, Math.round((y - a.y) / 1.2) + 32));
  const h0 = left(a.x, a.y, a.z), start: Node = { x: a.x, y: a.y, z: a.z, g: 0, h: h0, f: h0, from: null, ix: 0, iz: 0, done: false };
  let best = start, there = false;
  seen.set(key(0, 0, a.y), start); push(start);
  for (let looked = 0; heap.length && looked < MOST; looked++) {
    const n = pop(); if (n.done) { looked--; continue; } n.done = true;
    if (n.h < best.h) best = n;
    if (Math.hypot(n.x - b.x, n.z - b.z) <= near && (!level || Math.abs(n.y - b.y) < 1.2)) { best = n; there = true; break; }
    for (const d of DIRS) {
      const ix = n.ix + d.x, iz = n.iz + d.z, x = a.x + ix * CELL, z = a.z + iz * CELL, y = w.groundAt(x, z, n.y + STEP_HEIGHT, 0.12), g = n.g + d.l;
      if (y < WATER_LEVEL - 0.6 || n.y - y > 2.2 || (y - n.y > STEP_HEIGHT && y - n.y > d.l * 1.4)) continue;
      const k = key(ix, iz, y), old = seen.get(k);
      if (old === null || (old && (old.done || old.g <= g))) continue;
      if (old === undefined && !w.clear(x, z, R, y + STEP_HEIGHT, y + TALL)) { seen.set(k, null); continue; }
      const h = left(x, y, z), m: Node = { x, y, z, g, h, f: g + h * 1.25, from: n, ix, iz, done: false };
      if (old) old.done = true;
      seen.set(k, m); push(m);
    }
  }
  const way: Step[] = []; for (let n: Node | null = best; n && n !== start; n = n.from) way.push({ x: n.x, y: n.y, z: n.z });
  return { way: way.reverse(), there: there && way.length > 0 };
}
