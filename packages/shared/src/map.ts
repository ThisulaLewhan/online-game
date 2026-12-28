import type { MapId, MapSize } from "./maps";
import { clamp, lerp, type Rng } from "./rng";
import { rockRoom } from "./rocks";
import type { WaveSite } from "./waves";

export type MatId = "plaster" | "concrete" | "planks" | "corrugated" | "roof" | "brick" | "metal" | "stone";

/** Oriented box. The same list drives rendering, movement collision and bullets. */
export interface Box {
  x: number; y: number; z: number;
  hx: number; hy: number; hz: number;
  yaw: number; c: number; s: number;
  mat: MatId; tint: number;
  /** drawn by the world mesh */
  vis: boolean;
  /** blocks players and bullets */
  solid: boolean;
  /** stops players but not bullets: fences and railings */
  soft?: boolean;
  /** a decal: only the local +z face is drawn */
  flat?: boolean;
  /** the closed leaf of this door; drawn by whoever knows if it is open */
  door?: number;
  /** the leaf of this door while it stands open */
  leaf?: number;
  /** light wood that a vehicle drives through; boxes with the same number go together */
  weak?: number;
}
/** A wooden door. `x y z` is the middle of its threshold, the hinge is at local -w/2, and it opens by `swing` quarter turns. */
export interface Door { x: number; y: number; z: number; yaw: number; w: number; h: number; swing: 1 | -1; tint: number; /** a gate that stays locked until somebody pays */ price?: number }
/** How far an open door has turned, in radians. */
export const DOOR_SWING = 1.5;
export const DOOR = { SHUT: 0, OPEN: 1, GONE: 2 } as const;
/** `nx nz` points from the wall to whoever climbs. `y1` is the edge they get off at. */
export interface Ladder { x: number; z: number; y0: number; y1: number; nx: number; nz: number }
/** A place to start. `team` is the side whose base it is in, -1 for the ground between. */
export interface Spawn { x: number; y: number; z: number; team: number }
/** Room for a vehicle. */
export interface Park { x: number; y: number; z: number; yaw: number }
/** An upright cylinder. With `rock`, it is only the room that rock takes up, and the rock itself has its real shape. */
export interface Cyl { x: number; z: number; r: number; y0: number; y1: number; rock?: Rock }
export interface Gable { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; mat: MatId; tint: number; wall: MatId; wallTint: number }
/** Where the walls under a pitched roof stand, from its middle: the roof reaches a little further on every side. */
export const gableWalls = (g: { w: number; d: number }) => ({ ix: g.w / 2 - 0.42, iz: g.d / 2 - 0.5 });
export type PropKind = "sandbags" | "barrel" | "hedgehog" | "truck" | "radar" | "mast" | "silo" | "hay" | "bed" | "table" | "shelf" | "lamp" | "car" | "tank" | "logs" | "sofa" | "cooling" | "dome" | "chimney" | "airliner" | "missile";
export interface Prop { kind: PropKind; x: number; y: number; z: number; yaw: number; size: number }
/** 0 conifer, 1 broadleaf, 2 palm */
export type TreeKind = 0 | 1 | 2;
export interface Tree { x: number; y: number; z: number; yaw: number; scale: number; kind: TreeKind }
export interface Rock { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; v: number }
/** `v` 0 is a round leafy bush, 1 an upright shrub, 2 a fern that spreads out low */
export interface Bush { x: number; y: number; z: number; yaw: number; scale: number; v: number }
/** One clump of grass tall enough to lie down in. */
export interface Tall { x: number; y: number; z: number; yaw: number; scale: number }
export interface Poi { name: string; x: number; z: number; r: number; /** one of the places that stand only once on a map */ big?: boolean }
export interface Spot { x: number; y: number; z: number; /** in one of the big places, where there is more and better loot */ rich?: boolean }

/** A bridge over a river, from bank to bank. */
export interface Bridge { ax: number; az: number; bx: number; bz: number; y: number; w: number }
/** Square of evenly spaced samples centred on the map: metres across, half of that, samples per side, metres between them. */
export interface Grid { span: number; half: number; n: number; cell: number }

export interface GameMap {
  id: MapId;
  size: MapSize;
  /** id and size together */
  key: string;
  grid: Grid;
  /** how much higher the hills are than on the small map */
  lift: number;
  /** nobody can walk further than this from the centre */
  radius: number;
  /** highest ground, so rays that climb past it can stop early */
  top: number;
  heights: Float32Array;
  /** 0..1 road coverage per grid vertex */
  road: Float32Array;
  /** 0..1 built-up ground per grid vertex */
  pad: Float32Array;
  forest: Float32Array;
  boxes: Box[];
  cyls: Cyl[];
  gables: Gable[];
  props: Prop[];
  trees: Tree[];
  rocks: Rock[];
  bushes: Bush[];
  tall: Tall[];
  pois: Poi[];
  /** Small nameless places between the others. */
  sites: { kind: string; x: number; z: number; r: number; yaw: number }[];
  roads: [number, number][][];
  /** footpaths, drawn thinner than roads */
  trails: [number, number][][];
  bridges: Bridge[];
  lootSpots: Spot[];
  doors: Door[];
  ladders: Ladder[];
  parks: Park[];
  /** arena maps: where players start and come back, and the spots of Hold the zone */
  spawns?: Spawn[];
  holds?: [x: number, y: number, z: number][];
  /** the map of zombie waves: what can be bought, and where the dead come in */
  waves?: WaveSite;
  height: (x: number, z: number) => number;
}

/** Samples the two triangles of a grid cell exactly as they are drawn, so feet meet the visible ground. */
export function sampleGrid({ half, cell, n }: Grid, g: Float32Array, x: number, z: number) {
  const fx = clamp((x + half) / cell, 0, n - 1.0001);
  const fz = clamp((z + half) / cell, 0, n - 1.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const u = fx - ix, v = fz - iz, i = iz * n + ix;
  const a = g[i], b = g[i + 1], c = g[i + n], d = g[i + n + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

let weakId = 0;
export class Builder {
  constructor(
    public map: GameMap, public rng: Rng,
    private ox = 0, public oy = 0, private oz = 0, private yaw = 0,
  ) {}
  /** Called for every structure placed straight from this builder. It may send one to another map, to leave it out. */
  part?: (n: number) => GameMap;
  private parts = 0;
  at(x: number, z: number, yaw = 0): Builder {
    const [wx, wz] = this.w(x, z);
    return new Builder(this.part?.(this.parts++) ?? this.map, this.rng, wx, this.oy, wz, this.yaw + yaw);
  }
  up(y: number): Builder { return new Builder(this.map, this.rng, this.ox, this.oy + y, this.oz, this.yaw); }
  w(x: number, z: number): [number, number] {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    return [this.ox + x * c + z * s, this.oz - x * s + z * c];
  }
  /** Box by centre x/z, bottom y, full sizes. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, mat: MatId, tint = 0xffffff, o: { vis?: boolean; solid?: boolean; yaw?: number; soft?: boolean; flat?: boolean } = {}) {
    const [wx, wz] = this.w(x, z);
    const yaw = this.yaw + (o.yaw ?? 0);
    this.map.boxes.push({
      x: wx, y: this.oy + y + h / 2, z: wz, hx: w / 2, hy: h / 2, hz: d / 2,
      yaw, c: Math.cos(yaw), s: Math.sin(yaw), mat, tint, vis: o.vis ?? true, solid: o.solid ?? true,
      ...(o.soft && { soft: true }), ...(o.flat && { flat: true }),
    });
  }
  cyl(x: number, y: number, z: number, r: number, h: number) {
    const [wx, wz] = this.w(x, z);
    this.map.cyls.push({ x: wx, z: wz, r, y0: this.oy + y, y1: this.oy + y + h });
  }
  prop(kind: PropKind, x: number, y: number, z: number, yaw = 0, size = 1) {
    const [wx, wz] = this.w(x, z);
    this.map.props.push({ kind, x: wx, y: this.oy + y, z: wz, yaw: this.yaw + yaw, size });
  }
  loot(x: number, y: number, z: number) {
    const [wx, wz] = this.w(x, z);
    this.map.lootSpots.push({ x: wx, y: this.oy + y, z: wz });
  }
  /** Wall along local x or z with rectangular openings: [centre, width, bottom, top]. */
  wall(axis: "x" | "z", at: number, from: number, to: number, y: number, h: number, t: number, mat: MatId, tint: number, holes: [number, number, number, number][] = []) {
    const seg = (a: number, b: number, y0: number, y1: number) => {
      if (b - a < 0.02 || y1 - y0 < 0.02) return;
      const m = (a + b) / 2, l = b - a;
      if (axis === "x") this.box(m, y + y0, at, l, y1 - y0, t, mat, tint);
      else this.box(at, y + y0, m, t, y1 - y0, l, mat, tint);
    };
    let cur = from;
    for (const [c, w, b, top] of [...holes].sort((p, q) => p[0] - q[0])) {
      seg(cur, c - w / 2, 0, h);
      seg(c - w / 2, c + w / 2, 0, b);
      seg(c - w / 2, c + w / 2, top, h);
      const door = b === 0 && w < 1.8 && top < 2.6;
      if (door && (t > 0.2 || this.coin(c, at))) this.door(axis === "x" ? c : at, y, axis === "x" ? at : c, w, top, axis === "x" ? 0 : Math.PI / 2, at > 0.8 ? 1 : -1);
      if (b > 0.3 || door) {
        // frame: visual only
        const f = 0.07, d = t + 0.08;
        const fr = (a0: number, a1: number, y0: number, y1: number) => {
          const m = (a0 + a1) / 2;
          if (axis === "x") this.box(m, y + y0, at, a1 - a0, y1 - y0, d, "planks", 0xb9b2a4, { solid: false });
          else this.box(at, y + y0, m, d, y1 - y0, a1 - a0, "planks", 0xb9b2a4, { solid: false });
        };
        // The sill lies on the wall, a finger higher, or the two would flicker through each other.
        if (!door) fr(c - w / 2 - f, c + w / 2 + f, b - f, b + 0.015);
        fr(c - w / 2 - f, c + w / 2 + f, top, top + f);
        fr(c - w / 2 - f, c - w / 2, b, top);
        fr(c + w / 2, c + w / 2 + f, b, top);
      }
      cur = c + w / 2;
    }
    seg(cur, to, 0, h);
  }
  /** Same answer every time for the same place, without using up a random number. */
  private coin(a: number, b: number) { const [x, z] = this.w(a, b), v = Math.sin(x * 12.99 + z * 78.2 + this.oy) * 43758.5; return v - Math.floor(v) < 0.45; }
  /** Everything `f` builds is one light wooden thing that a vehicle can smash. */
  weak(f: () => void) {
    const list = this.map.boxes, from = list.length, id = ++weakId;
    f();
    for (let i = from; i < list.length; i++) list[i].weak = id;
  }
  door(x: number, y: number, z: number, w: number, h: number, yaw: number, swing: 1 | -1) {
    const [wx, wz] = this.w(x, z), a = this.yaw + yaw, tint = [0x8f7355, 0x7c5f43, 0x6f7a6a, 0x8a4a3a][Math.floor(Math.abs(wx * 3.1 + wz * 1.7)) % 4];
    this.map.doors.push({ x: wx, y: this.oy + y + 0.02, z: wz, yaw: a, w: w - 0.04, h: h - 0.05, swing, tint });
    this.map.boxes.push({ x: wx, y: this.oy + y + h / 2, z: wz, hx: w / 2, hy: h / 2 - 0.02, hz: 0.045, yaw: a, c: Math.cos(a), s: Math.sin(a), mat: "planks", tint, vis: false, solid: true, door: this.map.doors.length - 1 });
  }
  /** Rungs against a wall whose outside faces local `out` (an angle: 0 is +z, a quarter turn is +x). `x z` is on that face. */
  ladder(x: number, z: number, y0: number, y1: number, out: number) {
    const a = this.yaw + out, nx = Math.sin(a), nz = Math.cos(a), [wx, wz] = this.w(x, z), b = this.at(x, z, out), o = { solid: false };
    this.map.ladders.push({ x: wx + nx * 0.1, z: wz + nz * 0.1, y0: this.oy + y0, y1: this.oy + y1, nx, nz });
    for (const s of [-0.24, 0.24]) b.box(s, y0 - 0.2, 0.1, 0.05, y1 - y0 + 0.75, 0.05, "metal", 0x4b5552, o);
    for (let y = y0 + 0.25; y < y1 + 0.3; y += 0.32) b.box(0, y, 0.1, 0.46, 0.035, 0.035, "metal", 0x5d6864, o);
  }
  park(x: number, z: number, yaw = 0, y = 0) { const [wx, wz] = this.w(x, z); this.map.parks.push({ x: wx, y: this.oy + y, z: wz, yaw: this.yaw + yaw }); }
  gable(w: number, y: number, h: number, d: number, mat: MatId, tint: number, wall: MatId, wallTint: number) {
    this.map.gables.push({ x: this.ox, y: this.oy + y, z: this.oz, w, h, d, yaw: this.yaw, mat, tint, wall, wallTint });
    // Collision is a stack of slabs narrowing toward the ridge (ridge runs along local x).
    const n = Math.max(5, Math.ceil(h / 0.25));
    for (let i = 0; i < n; i++) this.box(0, y + (h * i) / n, 0, w, h / n, d * (1 - (i + 0.5) / n), mat, tint, { vis: false });
  }
  slabStairs(x: number, z: number, dir: 1 | -1, y0: number, rise: number, width: number, mat: MatId, tint: number) {
    const n = Math.ceil(rise / 0.3), sh = rise / n;
    for (let i = 0; i < n; i++) this.box(x + dir * (i + 0.5) * 0.36, y0, z, 0.36, sh * (i + 1), width, mat, tint);
    return n * 0.36;
  }
  /** Ground height at a local position, relative to this builder. */
  ground(x: number, z: number) { const [wx, wz] = this.w(x, z); return this.map.height(wx, wz) - this.oy; }
  /** Collision without a visible box, for props that have their own model. */
  hid(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) { this.box(x, y, z, w, h, d, "planks", 0xffffff, { vis: false, yaw }); }
  tree(x: number, z: number, kind: TreeKind = 1, scale = 1) {
    const [wx, wz] = this.w(x, z), y = this.map.height(wx, wz);
    this.map.trees.push({ x: wx, y, z: wz, yaw: this.rng.range(0, 6.28), scale, kind });
    this.map.cyls.push({ x: wx, z: wz, r: 0.27 * scale, y0: y - 1, y1: y + 6 * scale });
  }
  bush(x: number, z: number, scale = 1) {
    const [wx, wz] = this.w(x, z);
    this.map.bushes.push({ x: wx, y: this.map.height(wx, wz), z: wz, yaw: this.rng.range(0, 6.28), scale, v: this.rng.int(3) });
  }
  /** A patch of tall grass. */
  tall(x: number, z: number, r: number, density = 0.8) {
    const [wx, wz] = this.w(x, z);
    for (let i = 0, n = Math.round(Math.PI * r * r * density); i < n; i++) {
      const a = this.rng.next() * Math.PI * 2, d = Math.sqrt(this.rng.next()) * r * (0.85 + 0.15 * Math.sin(a * 3 + x)), px = wx + Math.cos(a) * d, pz = wz + Math.sin(a) * d;
      this.map.tall.push({ x: px, y: this.map.height(px, pz), z: pz, yaw: this.rng.range(0, 6.28), scale: this.rng.range(0.8, 1.15) });
    }
  }
  rock(x: number, z: number, s: number, tall = 0.8) {
    const [wx, wz] = this.w(x, z), y = this.map.height(wx, wz), r = this.rng;
    const k: Rock = { x: wx, y: y - s * 0.18, z: wz, yaw: r.range(0, 6.28), sx: s * r.range(0.9, 1.2), sy: s * tall * r.range(0.85, 1.15), sz: s * r.range(0.85, 1.1), v: r.int(3) };
    this.map.rocks.push(k);
    this.map.cyls.push({ x: wx, z: wz, ...rockRoom(k), rock: k });
  }
  /** A rock resting on something: its middle is at `y`. */
  boulder(x: number, y: number, z: number, s: number, tall: number) {
    const [wx, wz] = this.w(x, z), r = this.rng, k: Rock = { x: wx, y: this.oy + y, z: wz, yaw: r.range(0, 6.28), sx: s * r.range(0.95, 1.15), sy: s * tall, sz: s * r.range(0.9, 1.1), v: r.int(3) };
    this.map.rocks.push(k);
    this.map.cyls.push({ x: wx, z: wz, ...rockRoom(k), rock: k });
  }
  /** A row of standing crop. */
  row(x0: number, z0: number, x1: number, z1: number, step: number) {
    for (let d = 0, l = Math.hypot(x1 - x0, z1 - z0); d <= l; d += step) {
      const [wx, wz] = this.w(lerp(x0, x1, d / l), lerp(z0, z1, d / l)), px = wx + this.rng.range(-0.12, 0.12), pz = wz + this.rng.range(-0.12, 0.12);
      this.map.tall.push({ x: px, y: this.map.height(px, pz), z: pz, yaw: this.rng.range(0, 6.28), scale: this.rng.range(0.95, 1.15) });
    }
  }
  /** Post and rail fence between two points, following the ground. Bullets pass, players climb over, vehicles break it. */
  fence(x0: number, z0: number, x1: number, z1: number, tint = 0xb09a7c) {
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 2.4)), yaw = Math.atan2(-(z1 - z0), x1 - x0), s = l / n;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = lerp(x0, x1, t), z = lerp(z0, z1, t);
      this.weak(() => {
        this.box(x, this.ground(x, z) - 0.3, z, 0.12, 1.45, 0.12, "planks", tint, { solid: false, yaw });
        if (i === n) return;
        const mx = lerp(x0, x1, t + 0.5 / n), mz = lerp(z0, z1, t + 0.5 / n), y = this.ground(mx, mz);
        for (const h of [0.42, 0.86]) this.box(mx, y + h, mz, s, 0.1, 0.05, "planks", tint, { solid: false, yaw });
        this.box(mx, y - 0.4, mz, s, 1.45, 0.14, "planks", tint, { vis: false, soft: true, yaw });
      });
    }
  }
  /** Waist-high wall that stops bullets. */
  lowWall(x: number, z: number, len: number, yaw = 0, mat: MatId = "brick", tint = 0xd8cdbf) {
    this.box(x, -0.4, z, len, 1.35, 0.34, mat, tint, { yaw });
    this.box(x, 0.95, z, len + 0.08, 0.08, 0.44, "concrete", 0xc9c4ba, { yaw, solid: false });
  }
}
