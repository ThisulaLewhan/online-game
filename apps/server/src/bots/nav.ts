import { STEP_HEIGHT, WATER_LEVEL, type World } from "@dropzone/shared";

export interface Spot { x: number; y: number; z: number }

/** Metres between two places a bot can stand on, and the room it needs around it. */
const CELL = 0.5, WIDE = 0.36, TALL = 1.6;
/** How far down a bot steps off something. It hurts nobody. */
const DROP = 2.2;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
/** Which straight steps have to be free for a step across: the two it passes between. */
const PASS = [[0, 2], [0, 3], [1, 2], [1, 3]];
/** One share of the work of building, in milliseconds, and the pause after it for everything else the server does. */
const SHARE_MS = 3, PAUSE_MS = 8;

/**
 * Everywhere somebody on foot can get to in an arena, on every storey, and how the places are connected. It is built in small shares
 * between the ticks of the server, and the same one serves every room on that map.
 */
export class Nav {
  readonly x: number[] = []; readonly y: number[] = []; readonly z: number[] = [];
  /** eight neighbours for each place, -1 where there is none */
  private next: number[] = [];
  /** the last place found in each column, and for each place the one below or above it */
  private head: Int32Array; private more: number[] = [];
  /** a little extra for places beside a wall, so that ways keep some distance from corners */
  private tight!: Uint8Array;
  private side: number; private half: number;
  private cost!: Float32Array; private from!: Int32Array; private seen!: Int32Array; private shut!: Int32Array; private run = 0;
  private heap: number[] = []; private rank!: Float32Array;
  ready = false;

  constructor(private world: World) {
    this.half = Math.ceil(world.map.radius / CELL) + 1; this.side = this.half * 2 + 1;
    this.head = new Int32Array(this.side * this.side).fill(-1);
  }

  async build(stop: () => boolean) {
    // Doors give way to whoever walks into them, so for a bot they are not in the way.
    const w = this.world.fork(), map = w.map;
    map.doors.forEach((_, i) => w.setDoor(i, 2));
    for (const s of map.spawns ?? []) this.put(s.x, s.y, s.z);
    let until = performance.now() + SHARE_MS;
    for (let i = 0; i < this.x.length; i++) {
      const x0 = this.x[i], y0 = this.y[i], z0 = this.z[i];
      for (let k = 0; k < 8; k++) {
        const x = x0 + DX[k] * CELL, z = z0 + DZ[k] * CELL; let to = -1;
        if (Math.hypot(x, z) < map.radius - 0.4) {
          // Looked at half way too: steep stairs have more than one step in this distance.
          const mid = w.groundAt((x + x0) / 2, (z + z0) / 2, y0 + STEP_HEIGHT, 0.12), y = w.groundAt(x, z, Math.max(mid, y0) + STEP_HEIGHT, 0.12), rise = y - y0;
          if (y > WATER_LEVEL - 0.6 && rise > -DROP && rise <= (k < 4 ? 0.7 : 0.9)) {
            to = this.find(x, z, y, 0.25);
            if (to === -1 && w.clear(x, z, WIDE, y + STEP_HEIGHT + 0.01, y + TALL)) to = this.put(x, y, z);
          }
        }
        this.next[i * 8 + k] = to;
      }
      if (i % 32 === 0 && performance.now() > until) { await new Promise((r) => setTimeout(r, PAUSE_MS)); if (stop()) return; until = performance.now() + SHARE_MS; }
    }
    const n = this.x.length; this.tight = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      for (let k = 4; k < 8; k++) if (PASS[k - 4].some((s) => this.next[i * 8 + s] < 0)) this.next[i * 8 + k] = -1;
      for (let k = 0; k < 4; k++) if (this.next[i * 8 + k] < 0) this.tight[i] = 1;
    }
    this.cost = new Float32Array(n); this.rank = new Float32Array(n); this.from = new Int32Array(n); this.seen = new Int32Array(n); this.shut = new Int32Array(n);
    this.ready = true;
  }

  private column(x: number, z: number) {
    const ix = Math.round(x / CELL) + this.half, iz = Math.round(z / CELL) + this.half;
    return ix < 0 || iz < 0 || ix >= this.side || iz >= this.side ? -1 : iz * this.side + ix;
  }
  private find(x: number, z: number, y: number, slack: number) {
    const c = this.column(x, z); if (c < 0) return -1;
    let best = -1, off = slack;
    for (let i = this.head[c]; i >= 0; i = this.more[i]) { const d = Math.abs(this.y[i] - y); if (d < off) { off = d; best = i; } }
    return best;
  }
  private put(x: number, y: number, z: number) {
    const c = this.column(x, z); if (c < 0) return -1;
    const old = this.find(x, z, y, 0.25); if (old >= 0) return old;
    const i = this.x.length;
    this.x.push(Math.round(x / CELL) * CELL); this.y.push(y); this.z.push(Math.round(z / CELL) * CELL); this.more.push(this.head[c]); this.head[c] = i;
    for (let k = 0; k < 8; k++) this.next.push(-1);
    return i;
  }

  /** The place nearest to a point, up to `reach` metres away, or -1. */
  at(p: Spot, reach = 1.6) {
    const here = this.find(p.x, p.z, p.y, 0.7); if (here >= 0) return here;
    let best = -1, near = reach; const n = Math.ceil(reach / CELL);
    for (let j = -n; j <= n; j++) for (let k = -n; k <= n; k++) {
      const i = this.find(p.x + j * CELL, p.z + k * CELL, p.y, 1); if (i < 0) continue;
      const d = Math.hypot(this.x[i] - p.x, this.z[i] - p.z); if (d < near) { near = d; best = i; }
    }
    return best;
  }

  /** The way from one point to another, or null. Where it only turns, places in between are left out. */
  way(a: Spot, b: Spot): Spot[] | null {
    const { x, z, next, cost, rank, from, seen, shut, heap, tight } = this, start = this.at(a), goal = this.at(b, 3);
    if (start < 0 || goal < 0) return null;
    const run = ++this.run, left = (i: number) => { const dx = Math.abs(x[i] - x[goal]), dz = Math.abs(z[i] - z[goal]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const push = (i: number) => { let k = heap.push(i) - 1; while (k) { const p = (k - 1) >> 1; if (rank[heap[p]] <= rank[i]) break; heap[k] = heap[p]; k = p; } heap[k] = i; };
    const pop = () => {
      const top = heap[0], i = heap.pop()!; if (!heap.length) return top;
      let k = 0; for (;;) { let c = k * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && rank[heap[c + 1]] < rank[heap[c]]) c++; if (rank[heap[c]] >= rank[i]) break; heap[k] = heap[c]; k = c; }
      heap[k] = i; return top;
    };
    heap.length = 0; cost[start] = 0; rank[start] = left(start); from[start] = -1; seen[start] = run; push(start);
    while (heap.length) {
      const i = pop(); if (i === goal) break;
      if (shut[i] === run) continue; shut[i] = run;
      for (let k = 0; k < 8; k++) {
        const j = next[i * 8 + k]; if (j < 0 || shut[j] === run) continue;
        const c = cost[i] + (k < 4 ? CELL : CELL * 1.414) + tight[j] * 0.35;
        if (seen[j] === run && cost[j] <= c) continue;
        cost[j] = c; from[j] = i; seen[j] = run; rank[j] = c + left(j); push(j);
      }
    }
    if (seen[goal] !== run) return null;
    const out: Spot[] = [];
    for (let i = goal; i >= 0; i = from[i]) out.push({ x: x[i], y: this.y[i], z: z[i] });
    return out.reverse();
  }

  /** Whether somebody can walk straight from one point to the other. */
  straight(a: Spot, b: Spot) {
    const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(l / 0.3); let y = a.y;
    for (let k = 1; k <= n; k++) { const i = this.find(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, y, 0.75); if (i < 0) return false; y = this.y[i]; }
    return Math.abs(y - b.y) < 0.8;
  }
}

const built = new Map<World, { nav: Nav; rooms: number }>();
/** The places of a map, shared by every room that uses them. Whoever takes it gives it back with `drop`, and the last one frees its memory. */
export function take(world: World) {
  let e = built.get(world);
  if (!e) {
    const nav = new Nav(world), mine = { nav, rooms: 0 }; e = mine; built.set(world, mine);
    nav.build(() => built.get(world) !== mine).catch((err) => { built.delete(world); console.error("bots: no ways on this map", err); });
  }
  e.rooms++;
  return e.nav;
}
export function drop(world: World) { const e = built.get(world); if (e && --e.rooms <= 0) built.delete(world); }
