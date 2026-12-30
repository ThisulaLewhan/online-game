import { CROUCH_HEIGHT, PLAYER_RADIUS, STEP_HEIGHT, WATER_LEVEL, recallTowers, sampleGrid, towerBoxes, type World } from "@dropzone/shared";

export interface Spot { x: number; y: number; z: number }
/** A ladder on the way: its foot, the way it faces, how high it goes, and whether somebody climbs up it or down. */
export interface Rung { x: number; z: number; nx: number; nz: number; y0: number; y1: number; up: boolean }
/** One place of a way. `rung` is there if a ladder leads to it, and `leap` if it is behind a window or a wall to climb over. */
export interface Stop extends Spot { rung?: Rung; leap?: boolean }

/** Metres between two places a bot can stand on, and the room it needs around it. */
const CELL = 0.5, WIDE = 0.36, TALL = 1.6;
/** Highest edge a bot climbs over, and how far it lets itself fall behind it without getting hurt. */
const LEAP = 1.9, FALL = 4.5;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
/** Which straight steps have to be free for a step across: the two it passes between. */
const PASS = [[0, 2], [0, 3], [1, 2], [1, 3]];
/** Ground lower than this is too deep to walk through. */
const DEEP = WATER_LEVEL - 0.6;
/** One share of the work of building, in milliseconds, and the pause after it for everything else the server does. */
const SHARE_MS = 3, PAUSE_MS = 8;
const rest = () => new Promise((r) => setTimeout(r, PAUSE_MS));

/** A search for the shortest way that can be put aside after every few places and gone on with later. */
class Finder {
  private cost: number[] = []; private from: number[] = []; private seen: number[] = []; private shut: number[] = []; private rank: number[] = [];
  private heap: number[] = []; private run = 0;
  /**
   * `left` is how far it still is from a place at least, `end` whether it is the goal, and `each` names its neighbours and what they cost.
   * It gives up after `most` places. The way then leads as near as it got.
   */
  *find(start: number, left: (i: number) => number, end: (i: number) => boolean, each: (i: number, visit: (j: number, cost: number) => void) => void, most: number): Generator<void, { way: number[]; there: boolean }> {
    const { cost, from, seen, shut, rank, heap } = this, run = ++this.run;
    const push = (i: number) => { let k = heap.push(i) - 1; while (k) { const p = (k - 1) >> 1; if (rank[heap[p]] <= rank[i]) break; heap[k] = heap[p]; k = p; } heap[k] = i; };
    const pop = () => {
      const top = heap[0], i = heap.pop()!; if (!heap.length) return top;
      let k = 0; for (;;) { let c = k * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && rank[heap[c + 1]] < rank[heap[c]]) c++; if (rank[heap[c]] >= rank[i]) break; heap[k] = heap[c]; k = c; }
      heap[k] = i; return top;
    };
    let at = start, best = start, near = left(start), there = false;
    const visit = (j: number, more: number) => {
      if (shut[j] === run) return;
      const c = cost[at] + more; if (seen[j] === run && cost[j] <= c) return;
      cost[j] = c; from[j] = at; seen[j] = run; rank[j] = c + left(j); push(j);
    };
    heap.length = 0; cost[start] = 0; rank[start] = near; from[start] = -1; seen[start] = run; push(start);
    for (let n = 0; heap.length && n < most;) {
      at = pop(); if (shut[at] === run) continue; shut[at] = run;
      if (end(at)) { best = at; there = true; break; }
      const l = left(at); if (l < near) { near = l; best = at; }
      each(at, visit);
      if (++n % 24 === 0) yield;
    }
    const way: number[] = []; for (let i = best; i >= 0; i = from[i]) way.push(i);
    return { way: way.reverse(), there };
  }
}

/**
 * Where somebody on foot can stand, on every storey, and how those places are connected. An arena is worked out completely with `build`.
 * On an island a place is only looked at when a search comes past it.
 */
export class Nav {
  readonly x: number[] = []; readonly y: number[] = []; readonly z: number[] = [];
  /** eight neighbours for each place, -1 where there is none and -2 while nobody has looked */
  private next: number[] = [];
  /** the last place found in each column, and for each place the one below or above it */
  private head = new Map<number, number>(); private more: number[] = [];
  /** a little extra for places beside a wall, so that ways keep some distance from corners */
  private tight: number[] = [];
  private half: number; private finder = new Finder();
  /** where ladders lead to from a place, once they have been looked at */
  /** Straight ahead over a sill, a fence or a low wall, down to the ground behind it: where that leads, for the places it can be done from. */
  private leaps = new Map<number, number[]>();
  private rungs: Map<number, { to: number; rung: Rung }[]> | null = null;
  /** the map with every door open, for whoever thinks about where people can go */
  readonly w: World;

  /** `drop` is how far down somebody steps off something. */
  constructor(world: World, private drop = 2.2) {
    this.half = Math.ceil(world.map.radius / CELL) + 1;
    // Doors give way to whoever walks into them. In the houses of an island their open leaves then stand in the way; the narrow rooms of an arena would seem closed with them.
    this.w = world.fork(); world.map.doors.forEach((_, i) => this.w.setDoor(i, world.map.size === "A" ? 2 : 1)); this.w.movers = recallTowers(world).flatMap(towerBoxes);
  }

  async build(stop: () => boolean) {
    for (const s of this.w.map.spawns ?? []) this.put(s.x, s.y, s.z);
    this.rig();
    let until = performance.now() + SHARE_MS;
    for (let i = 0; i < this.x.length; i++) {
      this.look(i);
      if (i % 32 === 0 && performance.now() > until) { await rest(); if (stop()) return; until = performance.now() + SHARE_MS; }
    }
  }

  /** Joins the foot of every ladder to the place at its top, if there is room to stand at both. */
  private rig() {
    const { w } = this, list = (this.rungs = new Map<number, { to: number; rung: Rung }[]>());
    const stand = (x: number, z: number, y: number) => { const g = w.groundAt(x, z, y + STEP_HEIGHT, 0.12); return g > DEEP && Math.abs(g - y) < 1.4 && w.clear(x, z, WIDE, g + STEP_HEIGHT + 0.01, g + TALL) ? g : null; };
    /** The nearest place of the net to a point at the ladder, on the side `s` of it. */
    const place = (l: Omit<Rung, "up">, s: number, y: number) => {
      let best = -1, near = 1.3; const mx = l.x + l.nx * s, mz = l.z + l.nz * s;
      for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) {
        const x = Math.round(mx / CELL + j) * CELL, z = Math.round(mz / CELL + k) * CELL, d = Math.hypot(x - mx, z - mz), out = (x - l.x) * l.nx + (z - l.z) * l.nz; if (d >= near || out * s < 0.3) continue;
        const g = stand(x, z, y); if (g !== null) { near = d; best = this.put(x, g, z); }
      }
      return best;
    };
    for (const { x, z, nx, nz, y0, y1 } of w.map.ladders) {
      const l = { x, z, nx, nz, y0, y1 }, foot = place(l, 0.6, y0), top = place(l, -1, y1); if (foot < 0 || top < 0) continue;
      for (const [a, b, up] of [[foot, top, true], [top, foot, false]] as const) { const o = list.get(a) ?? []; o.push({ to: b, rung: { ...l, up } }); list.set(a, o); }
    }
  }

  private look(i: number) {
    this.w.focus(this.x[i], this.z[i], 6);
    try { this.explore(i); } finally { this.w.wide(); }
  }
  private explore(i: number) {
    const { w, next } = this, x0 = this.x[i], y0 = this.y[i], z0 = this.z[i];
    for (let k = 0; k < 8; k++) {
      const x = x0 + DX[k] * CELL, z = z0 + DZ[k] * CELL; let to = -1;
      if (Math.hypot(x, z) < w.map.radius - 0.4) {
        // Looked at half way too: steep stairs have more than one step in this distance.
        const mid = w.groundAt((x + x0) / 2, (z + z0) / 2, y0 + STEP_HEIGHT, 0.12), y = w.groundAt(x, z, Math.max(mid, y0) + STEP_HEIGHT, 0.12), rise = y - y0;
        if (y > DEEP && rise > -this.drop && rise <= (k < 4 ? 0.7 : 0.9)) {
          to = this.find(x, z, y, 0.25);
          if (to === -1 && w.clear(x, z, WIDE, y + STEP_HEIGHT + 0.01, y + TALL)) to = this.put(x, y, z);
          // Stepping down, the head must not hit what hangs over the lower place.
          if (to >= 0 && rise < -0.3 && !w.clear(x, z, WIDE, y + STEP_HEIGHT + 0.01, y0 + TALL)) to = -1;
        }
      }
      next[i * 8 + k] = to;
    }
    for (let k = 4; k < 8; k++) if (PASS[k - 4].some((s) => next[i * 8 + s] < 0)) next[i * 8 + k] = -1;
    const over: number[] = []; for (let k = 0; k < 4; k++) if (next[i * 8 + k] < 0) { const to = this.leap(x0, y0, z0, DX[k], DZ[k]); if (to >= 0) over.push(to); } if (over.length) this.leaps.set(i, over);
    this.tight[i] ??= 0; for (let k = 0; k < 4; k++) if (next[i * 8 + k] < 0 && !this.tight[i]) this.tight[i] = 0.35;
  }

  /** The place behind what stands in the way, if a player could climb over it or through it there. The same limits hold as for people. */
  private leap(x0: number, y0: number, z0: number, dx: number, dz: number) {
    const { w } = this; let top = -Infinity, at = 0;
    for (const d of [0.45, 0.65, 0.85]) {
      const x = x0 + dx * d, z = z0 + dz * d, h = w.groundAt(x, z, y0 + LEAP, 0.1);
      if (h - y0 > STEP_HEIGHT && h > w.map.height(x, z) + 0.05 && !w.blocked(x, z, 0.3, h + 0.05, h + CROUCH_HEIGHT)) { top = h; at = d; break; }
    }
    if (!at) return -1;
    if (w.blocked(x0 + dx * at, z0 + dz * at, PLAYER_RADIUS + 0.03, top + 0.05, top + CROUCH_HEIGHT)) return -1;
    for (let d = 1; d <= 2; d += CELL) {
      const x = x0 + dx * d, z = z0 + dz * d; if (Math.hypot(x, z) > w.map.radius - 1 || w.blocked(x, z, PLAYER_RADIUS + 0.03, top + 0.05, top + CROUCH_HEIGHT)) return -1;
      const g = w.groundAt(x, z, top + 0.1, 0.12); if (g > top - 0.3) continue;
      // After a deep drop nobody stops on the spot, so there has to be more than a ledge or a stair to land on.
      if (y0 - g > 1.5 && [0.6, 1.2].some((e) => Math.abs(w.groundAt(x + dx * e, z + dz * e, top + 0.1, 0.12) - g) > 0.6)) return -1;
      if (g > DEEP && top - g < FALL && w.clear(x, z, WIDE, g + STEP_HEIGHT + 0.01, g + TALL)) return this.put(x, g, z);
    }
    return -1;
  }

  /** Somebody got stuck on the way to this place, so others rather take another one. */
  avoid(p: Spot) { for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const i = this.find(p.x + j * CELL, p.z + k * CELL, p.y, 0.8); if (i >= 0) this.tight[i] = Math.min(12, (this.tight[i] ?? 0) + 3); } }
  private column(x: number, z: number) { return (Math.round(z / CELL) + this.half) * (this.half * 2 + 1) + Math.round(x / CELL) + this.half; }
  private find(x: number, z: number, y: number, slack: number) {
    let best = -1, off = slack;
    for (let i = this.head.get(this.column(x, z)) ?? -1; i >= 0; i = this.more[i]) { const d = Math.abs(this.y[i] - y); if (d < off) { off = d; best = i; } }
    return best;
  }
  private put(x: number, y: number, z: number) {
    const old = this.find(x, z, y, 0.25); if (old >= 0) return old;
    const c = this.column(x, z), i = this.x.length;
    this.x.push(Math.round(x / CELL) * CELL); this.y.push(y); this.z.push(Math.round(z / CELL) * CELL); this.more.push(this.head.get(c) ?? -1); this.head.set(c, i);
    for (let k = 0; k < 8; k++) this.next.push(-2);
    return i;
  }
  /** Forgets everything when too much of an island has been looked at. */
  private trim() { if (this.x.length < 300000) return; this.x.length = this.y.length = this.z.length = this.next.length = this.more.length = this.tight.length = 0; this.head.clear(); this.leaps.clear(); this.rungs = null; this.finder = new Finder(); }

  /** The place nearest to a point, or -1. */
  private at(p: Spot) {
    const here = this.find(p.x, p.z, p.y, 0.7); if (here >= 0) return here;
    let best = -1, near = 1.6;
    for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) {
      const i = this.find(p.x + j * CELL, p.z + k * CELL, p.y, 1); if (i < 0) continue;
      const d = Math.hypot(this.x[i] - p.x, this.z[i] - p.z); if (d < near) { near = d; best = i; }
    }
    if (best >= 0) return best;
    // Nobody has been here yet.
    for (let r = 0; r <= 2; r++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
      const x = Math.round(p.x / CELL + j) * CELL, z = Math.round(p.z / CELL + k) * CELL, y = this.w.groundAt(x, z, p.y + STEP_HEIGHT, 0.12);
      if (y > DEEP && p.y - y < this.drop && this.w.clear(x, z, WIDE, y + STEP_HEIGHT + 0.01, y + TALL)) return this.put(x, y, z);
    }
    return -1;
  }

  *way(a: Spot, to: Spot, most = 60000): Generator<void, { way: Stop[]; there: boolean } | null> {
    this.trim(); if (!this.rungs) this.rig();
    const rungs = this.rungs!;
    const { x, y, z, next, tight } = this, start = this.at(a); if (start < 0) return null;
    // Something may stand on the very spot. Beside it is near enough.
    const by = this.at(to), b = by < 0 ? to : { x: x[by], y: y[by], z: z[by] };
    const left = (i: number) => { const dx = Math.abs(x[i] - b.x), dz = Math.abs(z[i] - b.z); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz) + Math.max(0, Math.abs(y[i] - b.y) - 0.8); };
    const r = yield* this.finder.find(start, left, (i) => Math.abs(x[i] - b.x) < 0.7 && Math.abs(z[i] - b.z) < 0.7 && Math.abs(y[i] - b.y) < 1, (i, visit) => {
      if (next[i * 8] === -2) this.look(i);
      for (let k = 0; k < 8; k++) { const j = next[i * 8 + k]; if (j >= 0) visit(j, (k < 4 ? CELL : CELL * 1.414) + tight[i]); }
      // Over something takes as long as three or four steps.
      const over = this.leaps.get(i); if (over) for (const j of over) visit(j, 3 + tight[i]);
      // Hand over hand is slower than walking, and nobody can shoot meanwhile.
      for (const r of rungs.get(i) ?? []) visit(r.to, 3 + (r.rung.y1 - r.rung.y0) * 2);
    }, most);
    return { way: r.way.map((i, k) => { const rung = k ? rungs.get(r.way[k - 1])?.find((o) => o.to === i)?.rung : undefined; return { x: x[i], y: y[i], z: z[i], ...(rung && { rung }), ...(k && !rung && this.leaps.get(r.way[k - 1])?.includes(i) && { leap: true }) }; }), there: r.there };
  }

  /** Whether somebody can walk straight from one point to the other, as far as it is known. */
  straight(a: Spot, b: Spot) {
    const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(l / 0.3); let y = a.y;
    for (let k = 1; k <= n; k++) { const i = this.find(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, y, 0.75); if (i < 0) return false; y = this.y[i]; }
    return Math.abs(y - b.y) < 0.8;
  }
}

/** Metres between two places of the wide net. */
const MESH = 4;
/** How much worse a metre in the water is than one on land. */
const SWIM_COST = 5;
export interface Leg extends Spot { wet: boolean; /** something stands close to the course of a vehicle */ tight?: boolean }
/** An island seen from far away: which open ground is connected, over bridges and, if nothing else helps, through the water. */
export class Far {
  private half: number; private side: number;
  private x: Float32Array; private y: Float32Array; private z: Float32Array; private wet: Uint8Array;
  /** a bit for each of eight neighbours that can be reached in a straight line */
  private open: Uint8Array;
  /** ground that is connected on foot has the same number */
  private part: Int32Array; private main = 0;
  /** extra cost of places where a bot got stuck */
  private blame = new Map<number, number>();
  private finder = new Finder(); private w: World;

  constructor(world: World) {
    this.w = world.fork(); world.map.doors.forEach((_, i) => this.w.setDoor(i, 1)); this.w.movers = recallTowers(world).flatMap(towerBoxes);
    this.half = Math.ceil(world.map.radius / MESH); this.side = this.half * 2 + 1; const n = this.side * this.side;
    this.x = new Float32Array(n); this.y = new Float32Array(n).fill(NaN); this.z = new Float32Array(n); this.wet = new Uint8Array(n); this.open = new Uint8Array(n); this.part = new Int32Array(n);
  }

  async build(stop: () => boolean) {
    const { w, side, half, x, y, z, wet, open, part } = this, map = w.map, n = side * side; let until = performance.now() + SHARE_MS;
    const pause = async () => { if (performance.now() < until) return false; await rest(); until = performance.now() + SHARE_MS; return stop(); };
    for (let i = 0; i < n; i++) {
      if (i % 64 === 0 && (await pause())) return;
      const cx = ((i % side) - half) * MESH, cz = (Math.floor(i / side) - half) * MESH; if (Math.hypot(cx, cz) > map.radius - 5) continue;
      const deck = map.bridges.find((b) => { const dx = b.bx - b.ax, dz = b.bz - b.az, l = Math.hypot(dx, dz), t = ((cx - b.ax) * dx + (cz - b.az) * dz) / (l * l); return t > 0 && t < 1 && Math.abs((cx - b.ax) * dz - (cz - b.az) * dx) / l < b.w / 2 + 2; });
      // A little to the side if something stands right there. On a bridge that also finds the deck between the railings.
      for (const [ox, oz] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [1.4, 1.4], [-1.4, -1.4]]) {
        const px = cx + ox, pz = cz + oz, g = w.groundAt(px, pz, deck ? deck.y + 1.5 : map.height(px, pz) + 0.6, 0.12);
        if (g <= DEEP) { if (!deck && Number.isNaN(y[i])) { x[i] = px; z[i] = pz; y[i] = WATER_LEVEL; wet[i] = 1; } if (!deck) break; continue; }
        if (!w.clear(px, pz, WIDE, g + STEP_HEIGHT + 0.01, g + TALL)) continue;
        x[i] = px; y[i] = g; z[i] = pz; wet[i] = 0; break;
      }
    }
    for (let i = 0; i < n; i++) {
      if (i % 16 === 0 && (await pause())) return;
      if (Number.isNaN(y[i])) continue;
      w.focus(x[i], z[i], 9);
      for (const k of [0, 2, 4, 5]) { const j = i + DX[k] + DZ[k] * side; if (j < n && j >= 0 && !Number.isNaN(y[j]) && this.walks(i, j)) { open[i] |= 1 << k; open[j] |= 1 << [1, 0, 3, 2, 7, 6, 5, 4][k]; } }
      w.wide();
    }
    let most = 0, id = 0;
    for (let i = 0; i < n; i++) {
      if (part[i] || wet[i] || Number.isNaN(y[i])) continue;
      const list = [i]; part[i] = ++id;
      for (let q = 0; q < list.length; q++) for (let k = 0; k < 8; k++) if (open[list[q]] & (1 << k)) { const j = list[q] + DX[k] + DZ[k] * side; if (!part[j] && !wet[j]) { part[j] = id; list.push(j); } }
      if (list.length > most) { most = list.length; this.main = id; }
      if (list.length < 12) for (const j of list) part[j] = -1;
      if (await pause()) return;
    }
  }
  private walks(i: number, j: number) {
    const { w, x, y, z, wet } = this;
    if (wet[i] && wet[j]) return true;
    // In and out of the water wherever the bank is no wall.
    if (wet[i] || wet[j]) return Math.max(y[i], y[j]) < 1.6;
    const l = Math.hypot(x[j] - x[i], z[j] - z[i]), n = Math.ceil(l / 0.5); let h = y[i];
    for (let k = 1; k <= n; k++) {
      const px = x[i] + ((x[j] - x[i]) * k) / n, pz = z[i] + ((z[j] - z[i]) * k) / n, bare = w.bare(px, pz), g = bare ? w.map.height(px, pz) : w.groundAt(px, pz, h + STEP_HEIGHT, 0.12);
      if (Math.abs(g - h) > 0.55 || g <= DEEP || (!bare && !w.clear(px, pz, WIDE, g + STEP_HEIGHT + 0.01, g + TALL))) return false;
      h = g;
    }
    return Math.abs(h - y[j]) < 0.3;
  }

  private cell(px: number, pz: number) { const ix = Math.round(px / MESH) + this.half, iz = Math.round(pz / MESH) + this.half; return ix < 0 || iz < 0 || ix >= this.side || iz >= this.side ? -1 : iz * this.side + ix; }
  /** The nearest open place that is part of something larger. In the water that can be the water itself. */
  near(p: Spot, reach = 9, swims = false) {
    let best = -1, gap = Infinity;
    for (let j = -reach; j <= reach; j++) for (let k = -reach; k <= reach; k++) {
      const i = this.cell(p.x + j * MESH, p.z + k * MESH); if (i < 0 || !(this.part[i] > 0 || (swims && this.wet[i]))) continue;
      const d = Math.hypot(this.x[i] - p.x, this.z[i] - p.z) + Math.abs(this.y[i] - p.y) * 1.5; if (d < gap) { gap = d; best = i; }
    }
    return best;
  }
  /** Dry open ground on the largest piece of land inside a circle, or as near to it as there is some. */
  spot(cx: number, cz: number, r: number): Spot | null {
    for (let n = 0; n < 60; n++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * (r + Math.max(0, n - 30) * 3), i = this.cell(cx + Math.cos(a) * d, cz + Math.sin(a) * d);
      if (i >= 0 && this.part[i] === this.main) return { x: this.x[i], y: this.y[i], z: this.z[i] };
    }
    return null;
  }
  /** whether a vehicle fits through a place: 0 not looked at yet, 1 yes, 2 no, 3 only just. Only what somebody drives past is ever looked at. */
  private broad: Uint8Array | null = null;
  private drives(i: number) {
    const b = (this.broad ??= new Uint8Array(this.x.length)); if (b[i]) return b[i] !== 2;
    const x = this.x[i], y = this.y[i], z = this.z[i], map = this.w.map, deck = y - map.height(x, z) > 0.5, r = deck ? 1.1 : 1.9; let ok = !this.wet[i] && y > WATER_LEVEL + 0.4 && this.w.clear(x, z, r, y + 0.6, y + 1.9);
    if (ok && !deck) for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) if (Math.abs(map.height(x + dx, z + dz) - y) > 1.1) ok = false;
    b[i] = !ok ? 2 : deck || this.w.clear(x, z, 3.4, y + 0.9, y + 1.9) ? 1 : 3; return ok;
  }
  /** The course for a vehicle: over ground wide enough for it, on roads where that is not much longer. */
  *road(a: Spot, b: Spot): Generator<void, Leg[] | null> {
    const { x, y, z, open, side, blame } = this, map = this.w.map, pick = (p: Spot) => {
      let best = -1, gap = Infinity;
      for (let j = -6; j <= 6; j++) for (let k = -6; k <= 6; k++) { const i = this.cell(p.x + j * MESH, p.z + k * MESH); if (i < 0 || this.part[i] !== this.main) continue; const d = Math.hypot(x[i] - p.x, z[i] - p.z) + Math.abs(y[i] - p.y) * 2; if (d < gap && this.drives(i)) { gap = d; best = i; } }
      return best;
    }, start = pick(a), goal = pick(b); if (start < 0 || goal < 0) return null;
    const r = yield* this.finder.find(start, (i) => Math.hypot(x[i] - x[goal], z[i] - z[goal]), (i) => i === goal, (i, visit) => {
      for (let k = 0; k < 8; k++) if (open[i] & (1 << k)) { const j = i + DX[k] + DZ[k] * side; if (!this.drives(j)) continue; const tight = this.broad![i] === 3 || this.broad![j] === 3;
        if (tight && !this.w.clear((x[i] + x[j]) / 2, (z[i] + z[j]) / 2, 1.7, (y[i] + y[j]) / 2 + 0.7, (y[i] + y[j]) / 2 + 1.9)) continue;
        visit(j, (k < 4 ? MESH : MESH * 1.414) * (sampleGrid(map.grid, map.road, x[j], z[j]) > 0.3 ? 1 : 1.5) * (tight ? 2.2 : 1) + (blame.get(j) ?? 0)); }
    }, 40000);
    return r.there ? r.way.map((i) => ({ x: x[i], y: y[i], z: z[i], wet: false, tight: this.broad![i] === 3 })) : null;
  }
  /** A bot could not get past here, so the next ones rather go around. */
  avoid(p: Spot) { const i = this.cell(p.x, p.z); this.blame.set(i, Math.min(60, (this.blame.get(i) ?? 0) + 12)); }

  *way(a: Spot, b: Spot, swims: boolean): Generator<void, Leg[] | null> {
    const { x, y, z, wet, open, side, blame } = this, start = this.near(a, 9, swims), goal = this.near(b); if (start < 0 || goal < 0) return null;
    const r = yield* this.finder.find(start, (i) => Math.hypot(x[i] - x[goal], z[i] - z[goal]), (i) => i === goal, (i, visit) => {
      for (let k = 0; k < 8; k++) if (open[i] & (1 << k)) { const j = i + DX[k] + DZ[k] * side; visit(j, (k < 4 ? MESH : MESH * 1.414) * 1.05 * (wet[i] || wet[j] ? SWIM_COST : 1) + (blame.get(j) ?? 0)); }
    }, Infinity);
    return r.there ? r.way.map((i) => ({ x: x[i], y: y[i], z: z[i], wet: !!wet[i] })) : null;
  }
}

/** A way that was asked for. `way` is there once `done` is set, and null when there is none. */
export interface Ticket { done: boolean; way: Stop[] | null; legs: Leg[] | null; there: boolean }

/** Whoever goes along with a person is served first. A way that nobody waits for any more is not looked for. */
export interface Asks { first?: boolean; live?: (t: Ticket) => boolean }
interface Wait { t: Ticket; run: () => Generator<void, void>; live?: Asks["live"] }

/** Both nets of one map, and everybody who waits for a way on them. */
export class Paths {
  readonly nav: Nav; readonly far: Far | null; ready = false;
  private queue: Wait[] = []; private first: Wait[] = []; private turn = 0; private now: Generator<void, void> | null = null; private live: Asks["live"];
  /** how many wait for a way */
  get waiting() { return this.queue.length + this.first.length; }
  constructor(world: World) { const arena = world.map.size === "A"; this.nav = new Nav(world, arena ? 2.2 : 4.4); this.far = arena ? null : new Far(world); }
  async build(stop: () => boolean) { await (this.far ?? this.nav).build(stop); this.ready = !stop(); }

  /** A way on foot, step by step. Over long distances it ends early. */
  walk(a: Spot, b: Spot, by: Asks = {}) {
    const t: Ticket = { done: false, way: null, legs: null, there: false }, from = { x: a.x, y: a.y, z: a.z }, nav = this.nav, most = this.far ? 3500 : 60000;
    this.add(by, { t, run: function* () { const r = yield* nav.way(from, b, most); t.way = r?.way ?? null; t.there = !!r?.there; t.done = true; } }); return t;
  }
  /** The rough course across an island. */
  travel(a: Spot, b: Spot, swims: boolean, by: Asks = {}) {
    const t: Ticket = { done: false, way: null, legs: null, there: false }, from = { x: a.x, y: a.y, z: a.z }, far = this.far!;
    this.add(by, { t, run: function* () { t.legs = yield* far.way(from, b, swims); t.there = !!t.legs; t.done = true; } }); return t;
  }
  /** The same for a vehicle. */
  drive(a: Spot, b: Spot) {
    const t: Ticket = { done: false, way: null, legs: null, there: false }, from = { x: a.x, y: a.y, z: a.z }, far = this.far!;
    this.queue.push({ t, run: function* () { t.legs = yield* far.road(from, b); t.there = !!t.legs; t.done = true; } }); return t;
  }
  private add(by: Asks, w: Wait) { w.live = by.live; (by.first ? this.first : this.queue).push(w); }
  /** Searches for at most so many milliseconds. What is not done by then goes on in the next tick. */
  work(ms: number) {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      if (!this.now) {
        // Every fifth turn belongs to the others, so that they get on as well.
        const w = (this.first.length && (this.turn % 5 || !this.queue.length) ? this.first : this.queue).shift(); if (!w) return;
        if (w.live && !w.live(w.t)) continue;
        this.turn++; this.now = w.run();
      }
      if (this.now.next().done) this.now = null;
    }
  }
}

const built = new Map<World, { paths: Paths; rooms: number }>();
/** The ways of a map, shared by every room that uses them. Whoever takes them gives them back with `drop`, and the last one frees their memory. */
export function take(world: World) {
  let e = built.get(world);
  if (!e) {
    const mine = { paths: new Paths(world), rooms: 0 }; e = mine; built.set(world, mine);
    mine.paths.build(() => built.get(world) !== mine).catch((err) => { built.delete(world); console.error("bots: no ways on this map", err); });
  }
  e.rooms++;
  return e.paths;
}
export function drop(world: World) { const e = built.get(world); if (e && --e.rooms <= 0) built.delete(world); }
