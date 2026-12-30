import {
  BREATH_S, CROUCH_HEIGHT, DOOR_RANGE, HARM, MAX_HP, PICKUP_RANGE, PLAYER_RADIUS, PRONE_HEIGHT, STAND_HEIGHT, STEP_DT, STEP_HEIGHT, SWIM_DEPTH, SWIM_FLOAT, WATER_LEVEL,
} from "./constants";
import { DOOR, DOOR_SWING, type Box, type Cyl, type Door, type GameMap } from "./map";
import { BTN } from "./protocol";
import { clamp } from "./rng";
import { rayRock, rockPush, rockTop, type Push } from "./rocks";

export const MODE = { GROUND: 0, FREEFALL: 1, CHUTE: 2, PLANE: 3 } as const;
export const GRAVITY = 18;
const JUMP_V = 6.5;
/** Highest edge a player can climb over, from the ground and in the middle of a jump. */
const VAULT_MAX = 2.05, VAULT_AIR = 1.5, VAULT_S = 0.6;
/** Metres per second on a ladder, and how close to it a hand has to be. */
const CLIMB_V = 2.7, REACH = 0.62;
/** Distance from the rungs at which a climber is clear of the wall behind them. */
const EDGE = 0.22;
/** Pause between landing and the next jump, so holding the key does not bounce. */
const JUMP_PAUSE = 0.14;
/** Metres per second in water: steady, hurried, and up or down. */
const SWIM_V = 2.2, SWIM_FAST = 3, SINK_V = 2;
/** Highest edge above the surface a swimmer can pull up onto. */
const CLIMB_OUT = 0.9;
export const CHUTE_ALT = 48;

export interface MoveState {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  grounded: boolean;
  mode: number;
  /** 0 standing, 1 crouched, 2 prone, with everything in between while changing */
  stance: number;
  /** seconds left of climbing over something */
  vault: number;
  /** seconds until the next jump is allowed */
  cool: number;
  /** on a ladder */
  climb: boolean;
  /** knocked down: crawling is all that is left */
  down: boolean;
  /** in water too deep to stand in */
  swim: boolean;
  /** seconds of breath left */
  air: number;
  /** how worn out running has left them: 0 fresh, 1 tired */
  worn: number;
  /** downward speed at the last touchdown, consumed by the server for fall damage */
  impact: number;
}

export const newMoveState = (x: number, y: number, z: number, mode: number = MODE.GROUND): MoveState => ({
  x, y, z, vx: 0, vy: 0, vz: 0, grounded: false, mode, stance: 0, vault: 0, cool: 0, climb: false, down: false, swim: false, air: BREATH_S, worn: 0, impact: 0,
});
/** Running for this many seconds without a break tires someone out. Resting takes less than half as long, and walking helps too. */
export const RUN_S = 28;
const REST_S = 10, WALK_REST_S = 15;
/** What being tired costs: a little running speed and nothing else. Even then running is far quicker than walking. */
/** Nobody goes as fast sideways or backwards as forwards. At a slant it costs a little. */
const SIDE_PACE = 0.75, SLANT_PACE = 0.92;
export const runSpeed = (worn: number) => 6.2 * (1 - 0.1 * clamp((worn - 0.75) / 0.25, 0, 1));
/** Whether the mouth is under water. */
export const submerged = (s: { y: number; swim: boolean }) => s.swim && s.y + STAND_HEIGHT - 0.2 < WATER_LEVEL;
export const heightOf = (stance: number) => (stance <= 1 ? STAND_HEIGHT + (CROUCH_HEIGHT - STAND_HEIGHT) * stance : CROUCH_HEIGHT + (PRONE_HEIGHT - CROUCH_HEIGHT) * (stance - 1));

/** How far a lying body reaches from its middle: the head with the hands ahead of it, and the feet. */
const LIE_AHEAD = 0.84, LIE_BEHIND = 1.22;
/** The leaf of a door standing open: turned about its hinge, out of the doorway. */
function openLeaf(d: Door, i: number): Box {
  const a = d.yaw + d.swing * DOOR_SWING, c = Math.cos(a), s = Math.sin(a), hx = d.x - (d.w / 2) * Math.cos(d.yaw), hz = d.z + (d.w / 2) * Math.sin(d.yaw);
  return { x: hx + (d.w / 2) * c, y: d.y + d.h / 2, z: hz - (d.w / 2) * s, hx: d.w / 2, hy: d.h / 2, hz: 0.045, yaw: a, c, s, mat: "planks", tint: d.tint, vis: false, solid: true, leaf: i };
}
const push: Push = { d: 0, x: 0, z: 0 };

const CELL = 8;

/**
 * Collision world with a uniform grid as broad phase. The map part never changes and is shared between rooms;
 * `fork` gives a match its own doors and vehicles on top of it.
 */
export class World {
  private boxCells: Int32Array[] = [];
  private cylCells: Int32Array[] = [];
  private stampB: Int32Array;
  private stampC: Int32Array;
  private stamp = 0;
  private cover = new Map<number, [number, number, number, number][]>();
  readonly boxes: Box[];
  readonly cyls: Cyl[];
  /** boxes that are not there right now: 1 for shut leaves that stand open and broken doors, 2 for an open leaf that people can walk through but shots cannot */
  private off: Uint8Array;
  /** the box of each door while it is shut, and the first box of an open one: they follow in the order of the doors */
  private doorBox: Int32Array; private leaf0: number;
  /** doors whose open leaf would close off the way on either side: theirs can be walked through */
  private slack = new Set<number>();
  readonly doors: Uint8Array;
  /** the boxes of each light wooden thing, and which of those a vehicle has broken */
  private weakBoxes = new Map<number, number[]>();
  readonly broken = new Set<number>();
  /** Doors that somebody walked open and things that broke since the last `take`. */
  private news: { door?: number; weak?: number }[] = [];
  /** the way the player being moved wants to go */
  private wishX = 0; private wishZ = 0;
  /** vehicles, as boxes that can move */
  movers: Box[] = [];
  /** The movers that can be reached from where something is being moved right now. A large map has dozens, and looking at all of them for every question about the ground is slow. */
  private close: Box[] | null = null; private readonly few: Box[] = [];
  /** a vehicle that rays and pushes ignore, for whoever sits in it */
  skip: Box | null = null;
  /** what the last ray ended on: an index into `boxes`, or one into `movers`. -1 for neither */
  hitBox = -1; hitMover = -1; private hitCyl = -1;

  /** cells along one side of the lookup grid, and metres from its edge to the middle of the map */
  private readonly side: number; private readonly edge: number;

  constructor(readonly map: GameMap) {
    this.side = Math.max(204, Math.ceil(map.grid.span / CELL) + 4); this.edge = (CELL * this.side) / 2;
    this.boxes = map.boxes.filter((b) => b.solid); this.leaf0 = this.boxes.length;
    map.doors.forEach((d, i) => this.boxes.push(openLeaf(d, i)));
    this.cyls = map.cyls;
    this.off = new Uint8Array(this.boxes.length).fill(1, this.leaf0);
    this.doors = new Uint8Array(map.doors.length);
    this.doorBox = new Int32Array(map.doors.length).fill(-1);
    this.boxes.forEach((b, i) => { if (b.door !== undefined) this.doorBox[b.door] = i; if (b.weak) this.weakBoxes.set(b.weak, [...(this.weakBoxes.get(b.weak) ?? []), i]); });
    // Most of a large map is empty, and every empty cell shares one list.
    const none = new Int32Array(0), bc: (number[] | undefined)[] = new Array(this.side * this.side).fill(undefined), cc = [...bc];
    const put = (cells: (number[] | undefined)[], i: number, x: number, z: number, ex: number, ez: number) => {
      const x0 = this.ci(x - ex), x1 = this.ci(x + ex), z0 = this.ci(z - ez), z1 = this.ci(z + ez);
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) (cells[cz * this.side + cx] ??= []).push(i);
    };
    // Cells are padded by the player radius so a lookup of one cell is enough when moving.
    this.boxes.forEach((b, i) => {
      if (b.leaf !== undefined) { const d = map.doors[b.leaf], r = d.w * 1.5 + PLAYER_RADIUS + 0.2; put(bc, i, d.x, d.z, r, r); return; }
      const ex = Math.abs(b.c) * b.hx + Math.abs(b.s) * b.hz, ez = Math.abs(b.s) * b.hx + Math.abs(b.c) * b.hz;
      put(bc, i, b.x, b.z, ex + PLAYER_RADIUS + 0.1, ez + PLAYER_RADIUS + 0.1);
    });
    this.cyls.forEach((c, i) => put(cc, i, c.x, c.z, c.r + PLAYER_RADIUS + 0.1, c.r + PLAYER_RADIUS + 0.1));
    this.boxCells = bc.map((a) => (a ? Int32Array.from(a) : none));
    this.cylCells = cc.map((a) => (a ? Int32Array.from(a) : none));
    this.stampB = new Int32Array(this.boxes.length);
    this.stampC = new Int32Array(this.cyls.length);
    const hide = (x: number, z: number, r: number, from: number) => { const k = this.cell(x, z), l = this.cover.get(k); if (l) l.push([x, z, r, from]); else this.cover.set(k, [[x, z, r, from]]); };
    for (const b of map.bushes) hide(b.x, b.z, b.scale * 0.95, 0.7);
    for (const t of map.tall) hide(t.x, t.z, 1, 1.5);
    this.hangDoors();
  }
  /** Has every door open to the side where its leaf leaves room to walk past, so that furniture and leaf never close a room off together. */
  private hangDoors() {
    const { doors } = this.map;
    for (const k of this.doorBox) if (k >= 0) this.off[k] = 1;
    // The second round looks at every door again with all the others open as well.
    for (let round = 0; round < 2; round++) doors.forEach((d, i) => {
      // Nobody walks into a cupboard.
      if (d.w < 1.1 || this.slack.has(i)) return;
      const c = Math.cos(d.yaw), s = Math.sin(d.yaw), k = this.leaf0 + i, free = (swing: 1 | -1) => {
        this.boxes[k] = openLeaf({ ...d, swing }, i);
        for (const u of [0.1, 0, 0.2, 0.28, -0.12]) {
          let v = 0;
          while (v < d.w + 0.5) { const z = -swing * v; if (this.blocked(d.x + u * c + z * s, d.z - u * s + z * c, PLAYER_RADIUS, d.y + STEP_HEIGHT, d.y + STAND_HEIGHT - 0.1)) break; v += 0.15; }
          if (v >= d.w + 0.5) return true;
        }
        return false;
      };
      this.off[k] = 0;
      if (free(d.swing)) return;
      const other = d.swing === 1 ? -1 : 1;
      if (!round && free(other)) { d.swing = other; return; }
      this.boxes[k] = openLeaf(d, i); this.slack.add(i); this.off[k] = 1;
    });
    this.off.fill(1, this.leaf0);
    for (const k of this.doorBox) if (k >= 0) this.off[k] = 0;
  }

  /** The same map with doors and vehicles of its own. */
  fork(): World {
    const w: World = Object.create(World.prototype);
    return Object.assign(w, this, {
      stampB: new Int32Array(this.boxes.length), stampC: new Int32Array(this.cyls.length), stamp: 0, off: new Uint8Array(this.boxes.length).fill(1, this.leaf0), doors: new Uint8Array(this.map.doors.length), broken: new Set<number>(), news: [], movers: [], close: null, few: [], skip: null,
    });
  }
  setDoor(i: number, state: number) { if (this.doors[i] === state || !(i in this.doors)) return; this.doors[i] = state; this.off[this.doorBox[i]] = state === DOOR.SHUT ? 0 : 1; this.off[this.leaf0 + i] = state !== DOOR.OPEN ? 1 : this.slack.has(i) ? 2 : 0; }
  /** Whether the open leaf of a door stops anybody. */
  leafSolid(i: number) { return !this.slack.has(i); }
  /** The door the last ray ended on, shut or open, or -1. */
  hitDoor() { const b = this.hitBox >= 0 ? this.boxes[this.hitBox] : null; return b?.door ?? b?.leaf ?? -1; }
  /** Breaks a light wooden thing, or puts it back up. */
  setWeak(id: number, gone: boolean) {
    const list = this.weakBoxes.get(id);
    if (!list || this.broken.has(id) === gone) return false;
    if (gone) this.broken.add(id); else this.broken.delete(id);
    for (const i of list) this.off[i] = gone ? 1 : 0;
    return true;
  }
  /** Middle of a light wooden thing. */
  weakAt(id: number) { const l = this.weakBoxes.get(id); return l ? this.boxes[l[0]] : null; }
  /** Light wooden things around a point. */
  weakNear(x: number, z: number, r: number) {
    const out = new Set<number>(), x0 = this.ci(x - r), x1 = this.ci(x + r), z0 = this.ci(z - r), z1 = this.ci(z + r);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) for (const i of this.boxCells[cz * this.side + cx]) { const b = this.boxes[i]; if (b.weak && !this.off[i] && Math.hypot(b.x - x, b.z - z) < r) out.add(b.weak); }
    return out;
  }
  /** A vehicle runs into something: true when it gave way. */
  ram(b: Box) { if (!b.weak || !this.setWeak(b.weak, true)) return false; this.news.push({ weak: b.weak }); return true; }
  take() { if (!this.news.length) return null; const n = this.news; this.news = []; return n; }
  /** A shut door gives way to whoever walks into it. Being near one is not enough. */
  private shove(b: Box, lx: number, nx: number, nz: number) {
    if (b.door === undefined || Math.abs(lx) > b.hx || this.wishX * nx + this.wishZ * nz > -0.5 || this.map.doors[b.door].price) return false;
    this.setDoor(b.door, 1); this.news.push({ door: b.door });
    return true;
  }
  resetDoors(state: number = 0) { for (let i = 0; i < this.doors.length; i++) this.setDoor(i, state); }

  private ci(v: number) { return clamp(Math.floor((v + this.edge) / CELL), 0, this.side - 1); }
  private cell(x: number, z: number) { return this.ci(z) * this.side + this.ci(x); }

  /** Indices of the boxes that can touch a player standing here. */
  near(x: number, z: number) { return this.boxCells[this.cell(x, z)]; }

  /** The j-th obstacle of a cell: what is built there, then every vehicle. */
  private item(list: Int32Array, j: number): Box | null {
    if (j < list.length) return this.off[list[j]] ? null : this.boxes[list[j]];
    const m = (this.close ?? this.movers)[j - list.length];
    return m === this.skip ? null : m;
  }

  /** Until `wide` is called, only movers within `r` metres of here count for anything but rays. */
  focus(x: number, z: number, r: number) {
    const few = this.few; few.length = 0;
    for (const b of this.movers) { const far = b.hx + b.hz + r; if (Math.abs(b.x - x) < far && Math.abs(b.z - z) < far) few.push(b); }
    this.close = few;
  }
  wide() { this.close = null; }
  /** Whether nothing is built or grows around here, so that the ground is all there is. */
  bare(x: number, z: number) { const k = this.cell(x, z); return !this.boxCells[k].length && !this.cylCells[k].length && !(this.close ?? this.movers).length; }

  /** Highest surface at or below `maxY` under a small footprint. */
  groundAt(x: number, z: number, maxY: number, foot = 0.22) {
    let g = this.map.height(x, z);
    const k = this.cell(x, z);
    const list = this.boxCells[k];
    for (let j = 0, n = list.length + (this.close ?? this.movers).length; j < n; j++) {
      const b = this.item(list, j); if (!b || b.leaf !== undefined) continue;
      const top = b.y + b.hy;
      if (top <= g || top > maxY) continue;
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx * b.c - dz * b.s) < b.hx + foot && Math.abs(dx * b.s + dz * b.c) < b.hz + foot) g = top;
    }
    for (const i of this.cylCells[k]) {
      const c = this.cyls[i];
      if (c.y1 <= g || (c.y1 > maxY && !c.rock)) continue;
      const dx = x - c.x, dz = z - c.z, r = c.r + foot * 0.5;
      if (dx * dx + dz * dz < r * r) { const top = c.rock ? rockTop(c.rock, x, z) : c.y1; if (top > g && top <= maxY) g = top; }
    }
    return g;
  }

  /** True when a box fills any part of a standing cylinder. */
  blocked(x: number, z: number, r: number, lo: number, hi: number) {
    const list = this.boxCells[this.cell(x, z)];
    for (let j = 0, n = list.length + (this.close ?? this.movers).length; j < n; j++) {
      const b = this.item(list, j); if (!b) continue;
      if (b.y + b.hy <= lo || b.y - b.hy >= hi) continue;
      const dx = x - b.x, dz = z - b.z, ex = Math.max(0, Math.abs(dx * b.c - dz * b.s) - b.hx), ez = Math.max(0, Math.abs(dx * b.s + dz * b.c) - b.hz);
      if (ex * ex + ez * ez < r * r) return true;
    }
    return false;
  }

  /** True when nothing solid, trees and rocks included, stands in a cylinder. */
  clear(x: number, z: number, r: number, lo: number, hi: number) {
    if (this.blocked(x, z, r, lo, hi)) return false;
    for (const i of this.cylCells[this.cell(x, z)]) { const c = this.cyls[i]; if (c.y1 > lo && c.y0 < hi && Math.hypot(x - c.x, z - c.z) < r + c.r && (!c.rock || rockPush(c.rock, x, z, r, lo, hi, push))) return false; }
    return true;
  }

  /** The ladder within arm's reach, if any. */
  private ladder(s: MoveState) {
    for (const l of this.map.ladders) {
      if (Math.abs(l.x - s.x) > 1.2 || Math.abs(l.z - s.z) > 1.2 || s.y > l.y1 + 0.15 || s.y < l.y0 - 0.6) continue;
      const dx = s.x - l.x, dz = s.z - l.z, out = dx * l.nx + dz * l.nz, along = Math.abs(dx * l.nz - dz * l.nx);
      if (out > -0.35 && out < REACH + 0.1 && along < 0.45) return l;
    }
    return null;
  }

  /** The ladder whose top someone on a roof is walking off: they turn around and climb down instead of falling. */
  private brink(s: MoveState, wx: number, wz: number) {
    for (const l of this.map.ladders) {
      if (Math.abs(l.x - s.x) > 1.6 || Math.abs(l.z - s.z) > 1.6 || s.y < l.y1 - 1.3 || s.y > l.y1 + 0.3 || l.y1 - l.y0 < 2) continue;
      const dx = s.x - l.x, dz = s.z - l.z, out = dx * l.nx + dz * l.nz, along = Math.abs(dx * l.nz - dz * l.nx);
      if (out > -1.25 && out < EDGE && along < 0.6 && wx * l.nx + wz * l.nz > 0.6) return l;
    }
    return null;
  }
  /** The ladder someone is swinging a leg over to, on the inside of its top. */
  private over(s: MoveState) {
    return this.map.ladders.find((l) => {
      if (Math.abs(l.x - s.x) > 1.7 || Math.abs(l.z - s.z) > 1.7 || s.y < l.y1 - 1.4 || s.y > l.y1 + 0.4) return false;
      const dx = s.x - l.x, dz = s.z - l.z;
      return dx * l.nx + dz * l.nz < EDGE && Math.abs(dx * l.nz - dz * l.nx) < 0.7;
    }) ?? null;
  }

  /** Height of something ahead that can be climbed over or through, or null. */
  private ledge(s: MoveState, wx: number, wz: number): number | null {
    const own = s.swim ? s.y : this.groundAt(s.x, s.z, s.y + 0.1), max = s.swim ? WATER_LEVEL + CLIMB_OUT : s.y + (s.grounded ? VAULT_MAX : VAULT_AIR);
    for (const d of [0.45, 0.65, 0.85]) {
      const x = s.x + wx * d, z = s.z + wz * d, top = this.groundAt(x, z, max, 0.1);
      if (top - own <= STEP_HEIGHT || top <= this.map.height(x, z) + 0.05 || top < s.y - 0.35) continue;
      if (!this.blocked(x, z, 0.3, top + 0.05, top + CROUCH_HEIGHT)) return top;
    }
    return null;
  }

  /** How far a body lying along `yaw` tips to follow the ground, in radians. */
  tilt(p: { x: number; y: number; z: number }, yaw: number) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), m = p.y + 0.5;
    const a = this.groundAt(p.x + fx * 0.5, p.z + fz * 0.5, m, 0.05), b = this.groundAt(p.x - fx * 0.9, p.z - fz * 0.9, m, 0.05);
    return clamp(Math.atan2(clamp(a, p.y - 0.5, m) - clamp(b, p.y - 0.8, m), 1.4), -0.6, 0.6);
  }

  /** Low enough inside a bush or tall grass to be hard to see. It never makes anyone invisible: it only withholds aiming help. */
  hidden(p: { x: number; z: number }, stance: number) {
    if (stance < 0.7) return false;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
      for (const [x, z, r, from] of this.cover.get(this.cell(p.x + dx * 1.5, p.z + dz * 1.5)) ?? []) if (stance >= from && Math.hypot(x - p.x, z - p.z) < r) return true;
    return false;
  }

  /** Middles of the bushes and tall grass within `r` of a point. */
  hides(x: number, z: number, r: number) {
    const out: [number, number][] = [];
    for (let i = this.ci(x - r); i <= this.ci(x + r); i++) for (let j = this.ci(z - r); j <= this.ci(z + r); j++) for (const [a, b] of this.cover.get(j * this.side + i) ?? []) if (Math.hypot(a - x, b - z) < r) out.push([a, b]);
    return out;
  }

  /** Ray against a player standing in this world. */
  hitPlayer(p: Target, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
    return rayPlayer(p, ox, oy, oz, dx, dy, dz, p.stance > 1.5 ? this.tilt(p, p.yaw) : 0);
  }

  /** How far head and feet of a lying body are inside something, and where that pushes it. */
  private lie = { ahead: 0, behind: 0, ax: 0, az: 0, bx: 0, bz: 0 };
  /**
   * Someone lying down needs room for all of their length. The rays follow the slope of the ground, so stairs and hillsides are
   * no obstacle, and start at the middle of the body, so a thin wall never ends up between it and the legs.
   */
  private stretch(s: MoveState, yaw: number) {
    const o = this.lie, fx = -Math.sin(yaw), fz = -Math.cos(yaw), lean = Math.tan(this.tilt(s, yaw)), n = Math.hypot(1, lean), y = s.y + 0.5;
    o.ahead = o.behind = o.ax = o.az = o.bx = o.bz = 0;
    for (const way of [1, -1]) for (const side of way > 0 ? [-0.16, 0, 0.16] : [-0.16, 0.16]) {
      const long = way > 0 ? LIE_AHEAD : LIE_BEHIND, dx = fx * way, dz = fz * way, x = s.x - fz * side, z = s.z + fx * side;
      const t = this.raycast(x, y, z, dx / n, (lean * way) / n, dz / n, long * n, false) / n, over = long - t;
      if (over <= 0.002 || t <= 0) continue;
      const b = this.hitBox >= 0 ? this.boxes[this.hitBox] : null;
      if (b && b.leaf !== undefined && this.slack.has(b.leaf)) continue;
      const [nx, ny, nz] = this.normal(x + dx * t, y + lean * way * t, z + dz * t);
      if (Math.abs(ny) > 0.7) continue;
      if (b && b.door !== undefined && this.shove(b, (x + dx * t - b.x) * b.c - (z + dz * t - b.z) * b.s, nx, nz)) continue;
      // Only as far along the wall's own direction as it takes to bring the end of the body in front of it.
      const k = over * Math.abs(dx * nx + dz * nz), px = nx * k, pz = nz * k;
      // In a corner the two sides meet different walls, and it takes both to get out of it.
      if (way > 0) { const same = o.ax * nx + o.az * nz > 0.9 * Math.hypot(o.ax, o.az); if (!same) { o.ax += px; o.az += pz; } else if (over > o.ahead) { o.ax = px; o.az = pz; } o.ahead = Math.max(o.ahead, over); }
      else { const same = o.bx * nx + o.bz * nz > 0.9 * Math.hypot(o.bx, o.bz); if (!same) { o.bx += px; o.bz += pz; } else if (over > o.behind) { o.bx = px; o.bz = pz; } o.behind = Math.max(o.behind, over); }
    }
    return o;
  }
  /** Moves a lying body until head and feet are clear. The body itself is resolved afterwards, so it always wins. */
  private pushEnds(s: MoveState) {
    const { ax, az, bx, bz } = this.lie;
    for (const [px, pz] of [[ax, az], [bx, bz]]) { const d = Math.hypot(px, pz); if (d > 1e-6) this.slide(s, px / d, pz / d, Math.min(d, 0.06)); }
  }

  private pushOut(s: MoveState, h: number) {
    const R = PLAYER_RADIUS;
    let wedged = false;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false; wedged = false;
      const k = this.cell(s.x, s.z);
      const lo = s.y + STEP_HEIGHT, hi = s.y + h;
      const list = this.boxCells[k];
      for (let j = 0, n = list.length + (this.close ?? this.movers).length; j < n; j++) {
        const b = this.item(list, j); if (!b) continue;
        if (b.y + b.hy <= lo || b.y - b.hy >= hi) continue;
        const dx = s.x - b.x, dz = s.z - b.z;
        const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
        const qx = clamp(lx, -b.hx, b.hx), qz = clamp(lz, -b.hz, b.hz);
        let ex = lx - qx, ez = lz - qz;
        const d2 = ex * ex + ez * ez;
        if (d2 >= R * R) continue;
        let push: number;
        if (d2 > 1e-9) { const d = Math.sqrt(d2); push = R - d; ex /= d; ez /= d; }
        else {
          const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz);
          if (px < pz) { ex = lx < 0 ? -1 : 1; ez = 0; push = px + R; } else { ex = 0; ez = lz < 0 ? -1 : 1; push = pz + R; }
        }
        if (this.shove(b, lx, ex * b.c + ez * b.s, -ex * b.s + ez * b.c)) continue;
        this.slide(s, ex * b.c + ez * b.s, -ex * b.s + ez * b.c, push);
        moved = true;
      }
      for (const i of this.cylCells[k]) {
        const c = this.cyls[i];
        if (c.y1 <= lo || c.y0 >= hi) continue;
        const dx = s.x - c.x, dz = s.z - c.z, r = c.r + R, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (c.rock) { if (rockPush(c.rock, s.x, s.z, R, lo, hi, push)) { if (push.d > R) wedged = true; this.slide(s, push.x, push.z, push.d); moved = true; } continue; }
        const d = Math.sqrt(d2) || 1e-4;
        this.slide(s, dx / d, dz / d, r - d);
        moved = true;
      }
      if (!moved) break;
    }
    // Fallen between rocks that stand closer together than a body is wide: each pushes into the next one, so they are set on the
    // nearest free spot, which is mostly on top of one of them.
    if (wedged) this.unwedge(s, h);
  }
  private unwedge(s: MoveState, h: number) {
    for (let far = 0.3; far < 2.5; far += 0.3) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), x = s.x + dx * far, z = s.z + dz * far, y = this.groundAt(x, z, s.y + 2.5);
      if (y < s.y - 1 || !this.clear(x, z, PLAYER_RADIUS, y + STEP_HEIGHT, y + h)) continue;
      // never through a wall
      let wall = false; for (let d = 0; d < far && !wall; d += 0.1) wall = this.blocked(s.x + dx * d, s.z + dz * d, 0.06, s.y + STEP_HEIGHT, y + h);
      if (wall) continue;
      s.x = x; s.z = z; s.y = y; s.vx = s.vz = s.vy = 0; s.grounded = true; return;
    }
  }
  /** Reports every way a standing circle has to be pushed to leave what it overlaps. */
  pushCircle(x: number, z: number, r: number, lo: number, hi: number, f: (nx: number, nz: number, push: number, b?: Box) => void) {
    // Cells are only padded by a player's radius, so a wider circle looks into its neighbours too.
    const x0 = this.ci(x - r), x1 = this.ci(x + r), z0 = this.ci(z - r), z1 = this.ci(z + r), seen: Box[] = [], st = ++this.stamp;
    const box = (b: Box) => {
      if (b.y + b.hy <= lo || b.y - b.hy >= hi) return;
      const dx = x - b.x, dz = z - b.z, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      let ex = lx - clamp(lx, -b.hx, b.hx), ez = lz - clamp(lz, -b.hz, b.hz), push: number;
      const d = Math.hypot(ex, ez);
      if (d >= r) return;
      if (d > 1e-5) { push = r - d; ex /= d; ez /= d; }
      else { const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz); if (px < pz) { ex = lx < 0 ? -1 : 1; ez = 0; push = px + r; } else { ex = 0; ez = lz < 0 ? -1 : 1; push = pz + r; } }
      f(ex * b.c + ez * b.s, -ex * b.s + ez * b.c, push, b);
    };
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      const k = cz * this.side + cx;
      for (const i of this.boxCells[k]) { if (this.stampB[i] === st || this.off[i]) continue; this.stampB[i] = st; seen.push(this.boxes[i]); }
      for (const i of this.cylCells[k]) {
        if (this.stampC[i] === st) continue;
        this.stampC[i] = st;
        const c = this.cyls[i]; if (c.y1 <= lo || c.y0 >= hi) continue;
        const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz) || 1e-4;
        if (d >= c.r + r) continue;
        if (!c.rock) f(dx / d, dz / d, c.r + r - d); else if (rockPush(c.rock, x, z, r, lo, hi, push)) f(push.x, push.z, push.d);
      }
    }
    for (const b of seen) if (!b.weak || !this.broken.has(b.weak)) box(b);
    for (const b of this.close ?? this.movers) if (b !== this.skip) box(b);
  }
  private slide(s: MoveState, nx: number, nz: number, push: number) {
    s.x += nx * push; s.z += nz * push;
    const vn = s.vx * nx + s.vz * nz;
    if (vn < 0) { s.vx -= vn * nx; s.vz -= vn * nz; }
  }
  private ceiling(x: number, z: number, from: number, to: number) {
    let c = Infinity;
    const list = this.boxCells[this.cell(x, z)];
    for (let j = 0, n = list.length + (this.close ?? this.movers).length; j < n; j++) {
      const b = this.item(list, j); if (!b) continue;
      const bot = b.y - b.hy;
      if (bot < from - 0.05 || bot > to || bot >= c) continue;
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx * b.c - dz * b.s) < b.hx + 0.2 && Math.abs(dx * b.s + dz * b.c) < b.hz + 0.2) c = bot;
    }
    return c;
  }

  /** Advances one fixed step. Must stay free of any client- or server-only state. */
  step(s: MoveState, buttons: number, yaw: number) {
    this.focus(s.x, s.z, 8);
    try { this.advance(s, buttons, yaw); } finally { this.wide(); }
  }
  private advance(s: MoveState, buttons: number, yaw: number) {
    const dt = STEP_DT;
    s.impact = 0;
    // Whoever sits in the plane goes where it goes.
    if (s.mode === MODE.PLANE) return;
    if (s.down) buttons = (buttons & (BTN.FWD | BTN.BACK | BTN.LEFT | BTN.RIGHT)) | BTN.PRONE;
    // On a ladder, crouching means sliding down, not letting go.
    const slide = s.climb && !!(buttons & (BTN.CROUCH | BTN.PRONE));
    if (s.climb) buttons &= ~(BTN.CROUCH | BTN.PRONE | BTN.AIM);
    const f = (buttons & BTN.FWD ? 1 : 0) - (buttons & BTN.BACK ? 1 : 0);
    const r = (buttons & BTN.RIGHT ? 1 : 0) - (buttons & BTN.LEFT ? 1 : 0);
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    let wx = -sy * f + cy * r, wz = -cy * f - sy * r;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }
    // Crawling, climbing and swimming leave no hand for a door.
    const free = s.mode === MODE.GROUND && !s.down && !s.climb && !s.swim;
    this.wishX = free ? wx : 0; this.wishZ = free ? wz : 0;

    const runs = s.mode === MODE.GROUND && !s.swim && s.stance < 0.5 && Math.hypot(s.vx, s.vz) > 5;
    s.worn = clamp(s.worn + (runs ? dt / RUN_S : -dt / (wl > 0 ? WALK_REST_S : REST_S)), 0, 1);
    if (s.swim) { this.swim(s, buttons, wx, wz, wl > 0); return; }
    if (s.air < BREATH_S) s.air = Math.min(BREATH_S, s.air + dt * 5);

    let speed: number, accel: number;
    if (s.mode === MODE.FREEFALL) { speed = 24; accel = 14; }
    else if (s.mode === MODE.CHUTE) { speed = 11; accel = 9; }
    else {
      const aim = buttons & BTN.AIM, low = buttons & BTN.PRONE || s.stance > 1.2 ? this.stretch(s, yaw) : null;
      // With something at both ends there is no room to lie this way round: they stay crouched until there is.
      const want = buttons & BTN.PRONE ? (low && !s.down && low.ahead > 0.08 && low.behind > 0.08 && low.ax * low.bx + low.az * low.bz < 0 ? 1 : 2) : buttons & BTN.CROUCH ? 1 : 0;
      speed = 4.3;
      if (buttons & BTN.SPRINT && f > 0 && !aim && !want && s.stance < 0.5) speed = runSpeed(s.worn);
      if (f <= 0) speed *= SIDE_PACE; else if (r) speed *= SLANT_PACE;
      // Speed follows the body, not the button, so standing up does not start with a dash.
      if (want || s.stance > 0.5) speed = Math.max(want, s.stance) > 1.4 ? 1.1 : 2.3;
      if (aim) speed = Math.min(speed, 2.7);
      if (buttons & BTN.SLOW) speed = Math.min(speed, 1.9);
      if (s.down) speed = Math.min(speed, 0.85);
      if (s.y < WATER_LEVEL - 0.35) speed *= 0.55;
      accel = s.grounded ? (wl > 0 ? 38 : 46) : 11;
      if (s.vault > 0) { speed = 3.7; accel = 60; }
      const goal = s.vault > 0 ? Math.min(1, Math.max(want, 1)) : want, rate = (s.vault > 0 ? 14 : Math.max(goal, s.stance) > 1 ? 3 : 6) * dt;
      const next = goal > s.stance ? Math.min(goal, s.stance + rate) : Math.max(goal, s.stance - rate);
      // Nobody stands up into a ceiling: they stay low until there is room.
      if (next >= s.stance || !this.blocked(s.x, s.z, PLAYER_RADIUS * 0.97, s.y + heightOf(s.stance) - 0.01, s.y + heightOf(next))) s.stance = next;
    }
    const edge = s.mode !== MODE.GROUND || s.down || s.vault ? null : s.climb ? this.over(s) : s.grounded && s.stance < 0.6 && wl > 0 ? this.brink(s, wx, wz) : null;
    if (edge) {
      // Up and over the low wall, then onto the rungs. Nothing is in the way: hands and feet go over it.
      const out = (s.x - edge.x) * edge.nx + (s.z - edge.z) * edge.nz, rise = edge.y1 + 0.02 - s.y, go = s.y > edge.y1 - 0.3 || out < -0.75 ? 2.2 * dt : 0.6 * dt, k = Math.min(1, 9 * dt);
      s.climb = true; s.grounded = false; s.vx = s.vz = 0; s.vy = 0;
      s.x += (edge.x + edge.nx * out - s.x) * k + edge.nx * go; s.z += (edge.z + edge.nz * out - s.z) * k + edge.nz * go;
      s.y += clamp(rise, -3.4 * dt, 3.4 * dt);
      return;
    }
    const lad = s.mode === MODE.GROUND && !s.down && !s.vault && s.stance < 0.6 ? this.ladder(s) : null;
    if (lad) {
      const toward = -(wx * lad.nx + wz * lad.nz), up = toward > 0.3 && (s.climb || s.y < lad.y1 - 0.02), down = !up && (toward < -0.3 || slide) && !s.grounded;
      if (buttons & BTN.JUMP && s.climb) { s.climb = false; s.vx = lad.nx * 3; s.vz = lad.nz * 3; s.cool = 0.3; }
      else if (up || (down && (s.climb || s.vy < 0)) || (s.climb && !s.grounded)) {
        // Hand over hand: drawn to the middle of the rungs, and nothing else moves the player.
        const k = Math.min(1, 9 * dt), h = heightOf(s.stance), y0 = s.y;
        s.climb = true; s.grounded = false; s.vx = s.vz = 0;
        s.x += (lad.x + lad.nx * 0.36 - s.x) * k; s.z += (lad.z + lad.nz * 0.36 - s.z) * k;
        s.vy = up ? CLIMB_V : down ? (slide ? -1.7 : -1) * CLIMB_V : 0;
        this.pushOut(s, h);
        s.y = Math.min(s.y + s.vy * dt, this.ceiling(s.x, s.z, y0 + h, y0 + h + 0.1) - h);
        const g = this.groundAt(s.x, s.z, y0 + STEP_HEIGHT);
        if (s.y <= g) { s.y = g; s.vy = 0; s.climb = false; s.grounded = true; }
        // Over the edge at the top, as if climbing through a window.
        else if (up && s.y >= lad.y1 - 0.03) { s.climb = false; s.vault = VAULT_S; s.vy = 3.4; }
        return;
      }
    }
    s.climb = false;
    const dvx = wx * speed - s.vx, dvz = wz * speed - s.vz, dv = Math.hypot(dvx, dvz), mx = accel * dt;
    const k = dv > mx ? mx / dv : 1;
    if (s.mode !== MODE.GROUND || s.grounded || wl > 0) { s.vx += dvx * k; s.vz += dvz * k; }

    // steep ground refuses uphill movement
    if (s.grounded && s.mode === MODE.GROUND) {
      const e = 0.6, h = this.map.height(s.x, s.z);
      if (s.y - h < 0.08) {
        const gx = (this.map.height(s.x + e, s.z) - this.map.height(s.x - e, s.z)) / (2 * e);
        const gz = (this.map.height(s.x, s.z + e) - this.map.height(s.x, s.z - e)) / (2 * e);
        const g = Math.hypot(gx, gz);
        if (g > 1.15) { const up = (s.vx * gx + s.vz * gz) / g; if (up > 0) { s.vx -= (up * gx) / g; s.vz -= (up * gz) / g; } }
      }
    }

    s.x += s.vx * dt; s.z += s.vz * dt;
    const d = Math.hypot(s.x, s.z);
    if (d > this.map.radius) { s.x *= this.map.radius / d; s.z *= this.map.radius / d; }

    const h = heightOf(s.stance);
    if (s.stance > 1.2 && s.mode === MODE.GROUND) this.pushEnds(s);
    this.pushOut(s, h);

    if (s.mode === MODE.GROUND) {
      s.vault = Math.max(0, s.vault - dt); s.cool = Math.max(0, s.cool - dt);
      const jump = buttons & BTN.JUMP && !(buttons & (BTN.CROUCH | BTN.PRONE)) && s.stance < 0.5, over = jump && wl > 0 && !s.vault && (!s.grounded || !s.cool) ? this.ledge(s, wx, wz) : null;
      if (over !== null) { s.vault = VAULT_S; s.vy = Math.max(s.vy, Math.sqrt(2 * GRAVITY * (Math.max(0, over - s.y) + 0.07))); s.grounded = false; }
      else if (s.grounded && jump && !s.cool) { s.vy = JUMP_V; s.grounded = false; }
      else if (!s.grounded) s.vy = Math.max(s.vy - GRAVITY * dt, -40);
      else s.vy = 0;
    } else {
      // Steering spreads the body out: slower down and much further along than diving straight.
      const goal = s.mode === MODE.CHUTE ? -6.5 : wl > 0 ? -25 : -36;
      // The parachute can be opened early, by a fresh press: the one that left the plane does not count.
      if (!(buttons & BTN.JUMP)) s.cool = Math.max(0, s.cool - dt);
      else if (s.mode === MODE.FREEFALL) { if (s.cool) s.cool = Math.max(s.cool, 0.1); else s.mode = MODE.CHUTE; }
      s.vy += clamp(goal - s.vy, -22 * dt, 40 * dt);
    }

    // Whoever ends up in deep water starts to swim, however they got there. It breaks any fall.
    if (s.y < WATER_LEVEL - SWIM_DEPTH && this.map.height(s.x, s.z) < WATER_LEVEL - SWIM_DEPTH) {
      if (s.mode !== MODE.GROUND) { s.vx *= 0.3; s.vz *= 0.3; }
      s.mode = MODE.GROUND; s.swim = true; s.grounded = false; s.vault = 0; s.vy = Math.max(s.vy, -9); s.vx *= 0.6; s.vz *= 0.6;
      return;
    }

    const wasGrounded = s.grounded, y0 = s.y;
    let ny = s.y + s.vy * dt;
    if (s.vy > 0) {
      const c = this.ceiling(s.x, s.z, y0 + h, ny + h);
      if (c < Infinity) { ny = c - h - 0.001; s.vy = 0; }
    }
    const ground = this.groundAt(s.x, s.z, y0 + STEP_HEIGHT);
    if (s.mode === MODE.FREEFALL && ny - ground < CHUTE_ALT) s.mode = MODE.CHUTE;
    if (s.vy <= 0 && (ny <= ground || (wasGrounded && ny - ground < 0.42))) {
      if (!wasGrounded) { s.impact = s.mode === MODE.GROUND ? -s.vy : 0; s.cool = JUMP_PAUSE; }
      if (s.mode !== MODE.GROUND) { s.mode = MODE.GROUND; s.vx *= 0.4; s.vz *= 0.4; }
      s.y = ground; s.vy = 0; s.grounded = true;
    } else { s.y = Math.max(ny, ground); s.grounded = false; }
  }

  /** One step in deep water. Crouching dives, jumping comes up, and doing neither lets the body float back to the surface. */
  private swim(s: MoveState, buttons: number, wx: number, wz: number, moving: boolean) {
    const dt = STEP_DT, top = WATER_LEVEL - SWIM_FLOAT, up = !!(buttons & BTN.JUMP) && !s.down, dive = !up && !s.down && !!(buttons & (BTN.CROUCH | BTN.PRONE));
    s.climb = false; s.grounded = false; s.vault = 0;
    s.stance = Math.max(0, s.stance - 4 * dt); s.cool = Math.max(0, s.cool - dt);
    const speed = moving ? (s.down ? 0.7 : buttons & BTN.SPRINT && buttons & BTN.FWD ? SWIM_FAST : SWIM_V) : 0;
    const dvx = wx * speed - s.vx, dvz = wz * speed - s.vz, dv = Math.hypot(dvx, dvz), k = dv > 7 * dt ? (7 * dt) / dv : 1;
    s.vx += dvx * k; s.vz += dvz * k;
    if (up && moving && !s.cool && s.y > top - 0.25) {
      const over = this.ledge(s, wx, wz);
      if (over !== null) { s.swim = false; s.vault = VAULT_S; s.cool = 0.3; s.vy = Math.sqrt(2 * GRAVITY * (Math.max(0, over - s.y) + 0.07)); s.y += s.vy * dt; return; }
    }
    s.x += s.vx * dt; s.z += s.vz * dt;
    const d = Math.hypot(s.x, s.z);
    if (d > this.map.radius) { s.x *= this.map.radius / d; s.z *= this.map.radius / d; }
    const h = heightOf(s.stance);
    this.pushOut(s, h);

    // Near the surface the pull upward fades, so the body settles instead of bouncing.
    const goal = dive ? -SINK_V : up ? Math.min(SINK_V, (top - s.y) * 6) : clamp((top - s.y) * 3, -3, 1.1);
    s.vy += clamp(goal - s.vy, -9 * dt, 22 * dt);
    let ny = s.y + s.vy * dt;
    if (s.vy > 0) { const c = this.ceiling(s.x, s.z, s.y + h, ny + h); if (c < Infinity) { ny = Math.min(ny, c - h - 0.001); s.vy = 0; } }
    const g = this.groundAt(s.x, s.z, s.y + STEP_HEIGHT);
    if (ny <= g) { ny = g; s.vy = Math.max(0, s.vy); }
    s.y = ny;
    // Feet touch where it is shallow enough to stand.
    if (g > WATER_LEVEL - SWIM_DEPTH + 0.05 && s.y <= g + 0.02) { s.swim = false; s.grounded = true; s.vy = 0; }
    s.air = submerged(s) ? Math.max(0, s.air - dt) : Math.min(BREATH_S, s.air + dt * 5);
  }

  /** Distance to the first solid surface along a unit ray, or `max`. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, terrain = true): number {
    let best = max;
    this.hitBox = this.hitMover = this.hitCyl = -1;
    this.movers.forEach((b, i) => { if (b === this.skip) return; const h = rayBox(b, ox, oy, oz, dx, dy, dz); if (h < best) { best = h; this.hitMover = i; } });
    const near = best;
    if (terrain) best = this.rayTerrain(ox, oy, oz, dx, dy, dz, best);
    if (best < near) this.hitMover = -1;
    const st = ++this.stamp;
    // walk grid cells front to back
    let cx = this.ci(ox), cz = this.ci(oz);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const ix = Math.abs(dx) < 1e-9 ? Infinity : 1 / Math.abs(dx), iz = Math.abs(dz) < 1e-9 ? Infinity : 1 / Math.abs(dz);
    const bx = (cx + (dx > 0 ? 1 : 0)) * CELL - this.edge, bz = (cz + (dz > 0 ? 1 : 0)) * CELL - this.edge;
    let tx = ix === Infinity ? Infinity : Math.abs(bx - ox) * ix, tz = iz === Infinity ? Infinity : Math.abs(bz - oz) * iz;
    let t = 0;
    while (t <= best && cx >= 0 && cz >= 0 && cx < this.side && cz < this.side) {
      const k = cz * this.side + cx;
      for (const i of this.boxCells[k]) {
        if (this.stampB[i] === st) continue;
        this.stampB[i] = st;
        if (this.boxes[i].soft || this.off[i] === 1) continue;
        const h = rayBox(this.boxes[i], ox, oy, oz, dx, dy, dz);
        // Whoever stands in a leaf that lets people through can still shoot out of it.
        if (this.off[i] === 2 && h <= 0) continue;
        if (h < best) { best = h; this.hitBox = i; this.hitMover = -1; }
      }
      for (const i of this.cylCells[k]) {
        if (this.stampC[i] === st) continue;
        this.stampC[i] = st;
        const c = this.cyls[i], h = c.rock ? rayRock(c.rock, c.r, c.y0, c.y1, ox, oy, oz, dx, dy, dz, best) : rayCyl(c.x, c.z, c.r, c.y0, c.y1, ox, oy, oz, dx, dy, dz);
        if (h < best) { best = h; this.hitCyl = i; this.hitBox = this.hitMover = -1; }
      }
      if (tx < tz) { t = tx; tx += CELL * ix; cx += sx; } else { t = tz; tz += CELL * iz; cz += sz; }
    }
    return best;
  }

  /** Which way the surface under the last ray's end point faces. */
  normal(x: number, y: number, z: number): [number, number, number] {
    const b = this.hitBox >= 0 ? this.boxes[this.hitBox] : this.hitMover >= 0 ? this.movers[this.hitMover] : null;
    if (b) {
      const dx = x - b.x, dz = z - b.z, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c, ly = y - b.y;
      const ex = b.hx - Math.abs(lx), ey = b.hy - Math.abs(ly), ez = b.hz - Math.abs(lz);
      if (ey <= ex && ey <= ez) return [0, Math.sign(ly) || 1, 0];
      const nx = ex < ez ? Math.sign(lx) || 1 : 0, nz = ex < ez ? 0 : Math.sign(lz) || 1;
      return [nx * b.c + nz * b.s, 0, -nx * b.s + nz * b.c];
    }
    if (this.hitCyl >= 0) { const c = this.cyls[this.hitCyl];
      if (c.rock) { const k = c.rock, e = 0.12, h = (px: number, pz: number) => Math.max(rockTop(k, px, pz), k.y), gx = (h(x + e, z) - h(x - e, z)) / (2 * e), gz = (h(x, z + e) - h(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; }
      if (y > c.y1 - 0.02) return [0, 1, 0]; const l = Math.hypot(x - c.x, z - c.z) || 1; return [(x - c.x) / l, 0, (z - c.z) / l]; }
    const e = 0.5, gx = (this.map.height(x + e, z) - this.map.height(x - e, z)) / (2 * e), gz = (this.map.height(x, z + e) - this.map.height(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz);
    return [-gx / l, 1 / l, -gz / l];
  }

  private rayTerrain(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) {
    let t = 0, prev = 0;
    while (t < max) {
      const y = oy + dy * t, gap = y - this.map.height(ox + dx * t, oz + dz * t);
      if (gap < 0) {
        let lo = prev, hi = t;
        for (let i = 0; i < 10; i++) {
          const m = (lo + hi) / 2;
          if (oy + dy * m < this.map.height(ox + dx * m, oz + dz * m)) hi = m; else lo = m;
        }
        return hi;
      }
      if (dy >= 0 && y > this.map.top) return max;
      prev = t;
      t += clamp(gap * 0.6, 0.35, 6);
    }
    return max;
  }
}

export function rayBox(b: Box, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
  const rx = ox - b.x, rz = oz - b.z;
  let lo = 0, hi = Infinity;
  const slab = (o: number, d: number, h: number) => {
    if (Math.abs(d) < 1e-9) return Math.abs(o) <= h;
    let a = (-h - o) / d, c = (h - o) / d;
    if (a > c) [a, c] = [c, a];
    if (a > lo) lo = a;
    if (c < hi) hi = c;
    return lo <= hi;
  };
  if (!slab(rx * b.c - rz * b.s, dx * b.c - dz * b.s, b.hx)) return Infinity;
  if (!slab(rx * b.s + rz * b.c, dx * b.s + dz * b.c, b.hz)) return Infinity;
  if (!slab(oy - b.y, dy, b.hy)) return Infinity;
  return lo;
}

export function rayCyl(cx: number, cz: number, r: number, y0: number, y1: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
  const px = ox - cx, pz = oz - cz;
  const a = dx * dx + dz * dz, b = px * dx + pz * dz, c = px * px + pz * pz - r * r;
  let best = Infinity;
  if (a > 1e-9) {
    const q = b * b - a * c;
    if (q < 0) return Infinity;
    const t = (-b - Math.sqrt(q)) / a;
    if (t >= 0) { const y = oy + dy * t; if (y >= y0 && y <= y1) best = t; }
    else if (c <= 0 && oy >= y0 && oy <= y1) return 0;
  } else if (c > 0) return Infinity;
  if (Math.abs(dy) > 1e-9) for (const y of [y0, y1]) {
    const t = (y - oy) / dy;
    if (t < 0 || t >= best) continue;
    const x = px + dx * t, z = pz + dz * t;
    if (x * x + z * z <= r * r) best = t;
  }
  return best;
}

export interface Target { x: number; y: number; z: number; stance: number; yaw: number }

const raySphere = (hx: number, hy: number, hz: number, r: number, dx: number, dy: number, dz: number) => {
  const b = hx * dx + hy * dy + hz * dz, q = b * b - (hx * hx + hy * hy + hz * hz - r * r), t = -b - Math.sqrt(q);
  return q >= 0 && t >= 0 ? t : Infinity;
};

/** Ray against a player: head sphere and body cylinder, or a long low box for someone lying down. */
export function rayPlayer(p: Target, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tilt = 0): { t: number; head: boolean } | null {
  let body: number, head: number;
  if (p.stance > 1.5) {
    // axes of the body: along (toward the head), up, right
    const ct = Math.cos(tilt), st = Math.sin(tilt), fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    const A = [fx * ct, st, fz * ct], U = [-fx * st, ct, -fz * st], R = [-fz, 0, fx];
    const x = ox - p.x, y = oy - p.y, z = oz - p.z, on = (v: number[]) => x * v[0] + y * v[1] + z * v[2], dn = (v: number[]) => dx * v[0] + dy * v[1] + dz * v[2];
    let lo = 0, hi = Infinity;
    for (const [o, d, h] of [[on(A) + 0.33, dn(A), 0.78], [on(U) - 0.22, dn(U), 0.22], [on(R), dn(R), 0.27]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) hi = -1; continue; }
      const a = (-h - o) / d, c = (h - o) / d;
      lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    }
    body = lo <= hi ? lo : Infinity;
    const at = (i: number) => A[i] * 0.55 + U[i] * 0.34;
    head = raySphere(x - at(0), y - at(1), z - at(2), 0.18, dx, dy, dz);
  } else {
    const h = heightOf(p.stance);
    body = rayCyl(p.x, p.z, 0.33, p.y, p.y + h - 0.32, ox, oy, oz, dx, dy, dz);
    head = raySphere(ox - p.x, oy - (p.y + h - 0.16), oz - p.z, 0.19, dx, dy, dz);
  }
  if (body === Infinity && head === Infinity) return null;
  return head < body ? { t: head, head: true } : { t: body, head: false };
}

/** Bullets leave from the right shoulder; the client aims this point at whatever is under the crosshair. */
export function shotOrigin(p: { x: number; y: number; z: number; stance: number }, yaw: number): [number, number, number] {
  return [p.x + Math.cos(yaw) * 0.18, p.y + heightOf(p.stance) - 0.28, p.z - Math.sin(yaw) * 0.18];
}

export const fallDamage = (impact: number) => (impact > 13.6 ? Math.min(MAX_HP, (impact - 13.6) * 13 * HARM) : 0);

/**
 * Whether someone standing at `p` can put their hand on an item: near enough, on the same storey, and with
 * nothing solid between their eyes and it.
 */
export function canReach(w: World, p: { x: number; y: number; z: number; stance: number }, l: { x: number; y: number; z: number }, slack = 0) {
  const dy = l.y - p.y, flat = Math.hypot(l.x - p.x, l.z - p.z);
  if (dy > 1.75 || dy < -1.35 || flat > PICKUP_RANGE + slack) return false;
  return sees(w, p.x, p.y + heightOf(p.stance) - 0.2, p.z, l.x, l.y + 0.12, l.z) || sees(w, p.x, p.y + heightOf(p.stance) - 0.2, p.z, l.x, l.y + 0.45, l.z);
}
/** Clear line from one point to another, give or take a hand's width at the far end. */
export function sees(w: World, x: number, y: number, z: number, tx: number, ty: number, tz: number, slack = 0.12) {
  const dx = tx - x, dy = ty - y, dz = tz - z, l = Math.hypot(dx, dy, dz);
  return l < 0.05 || w.raycast(x, y, z, dx / l, dy / l, dz / l, l) >= l - slack;
}

/** Whether a door is at hand: near, on this storey, and not behind something else. */
export function canUseDoor(w: World, p: { x: number; y: number; z: number; stance: number }, i: number, slack = 0) {
  const d = w.map.doors[i];
  if (!d || d.price || w.doors[i] === 2 || Math.abs(d.y - p.y) > 1.3) return false;
  const dx = d.x - p.x, dz = d.z - p.z;
  if (Math.hypot(dx, dz) > DOOR_RANGE + slack) return false;
  const y = p.y + heightOf(p.stance) - 0.25, dy = d.y + 1.1 - y, l = Math.hypot(dx, dy, dz) || 1;
  return w.raycast(p.x, y, p.z, dx / l, dy / l, dz / l, l) >= l - 0.35 || w.hitDoor() === i;
}
