import { CELL, GRID_N, MAP_HALF, MAP_SEED, MAP_SIZE } from "./constants";
import { clamp, fbm, lerp, makeRng, noise2, smoothstep, type Rng } from "./rng";

export type MatId = "plaster" | "concrete" | "planks" | "corrugated" | "roof" | "brick" | "metal";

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
}
export interface Cyl { x: number; z: number; r: number; y0: number; y1: number }
export interface Gable { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number; mat: MatId; tint: number; wall: MatId; wallTint: number }
export type PropKind = "sandbags" | "barrel" | "hedgehog" | "truck" | "radar" | "mast" | "silo" | "hay" | "bed" | "table" | "shelf" | "lamp" | "tent";
export interface Prop { kind: PropKind; x: number; y: number; z: number; yaw: number; size: number }
export interface Tree { x: number; y: number; z: number; yaw: number; scale: number; kind: 0 | 1 }
export interface Rock { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; v: number }
export interface Bush { x: number; y: number; z: number; yaw: number; scale: number }
export interface Poi { name: string; x: number; z: number; r: number }
export interface Spot { x: number; y: number; z: number }

export interface GameMap {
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
  pois: Poi[];
  roads: [number, number][][];
  lootSpots: Spot[];
  height: (x: number, z: number) => number;
}

const POIS: (Poi & { blend: number; build: (b: Builder, r: Rng) => void })[] = [
  { name: "Fort Kestrel", x: 5, z: -15, r: 58, blend: 34, build: fort },
  { name: "Marrow", x: -130, z: 68, r: 42, blend: 26, build: village },
  { name: "Saltby", x: 98, z: 122, r: 38, blend: 26, build: hamlet },
  { name: "Dunmoor Farm", x: 142, z: -62, r: 34, blend: 24, build: farm },
  { name: "Old Garrison", x: -128, z: -88, r: 32, blend: 24, build: garrison },
  { name: "Radar Hill", x: 28, z: -165, r: 20, blend: 22, build: radar },
  { name: "South Landing", x: -28, z: 172, r: 27, blend: 20, build: landing },
];
/** Names a host can pick an arena from, in the order of `pois`. */
export const AREAS = POIS.map((p) => p.name);
const ROADS: [number, number][] = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 6], [2, 6], [2, 3], [1, 4]];

const gi = (ix: number, iz: number) => iz * GRID_N + ix;

/** Samples the two triangles of a grid cell exactly as they are drawn, so feet meet the visible ground. */
function sampleGrid(g: Float32Array, x: number, z: number) {
  const fx = clamp((x + MAP_HALF) / CELL, 0, GRID_N - 1.0001);
  const fz = clamp((z + MAP_HALF) / CELL, 0, GRID_N - 1.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const u = fx - ix, v = fz - iz;
  const a = g[gi(ix, iz)], b = g[gi(ix + 1, iz)], c = g[gi(ix, iz + 1)], d = g[gi(ix + 1, iz + 1)];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

function rawHeight(x: number, z: number, seed: number) {
  const d = Math.hypot(x, z);
  const coast = 238 + noise2(x * 0.011, z * 0.011, seed + 5) * 26 + noise2(x * 0.035, z * 0.035, seed + 6) * 8;
  const land = smoothstep(coast + 16, coast - 34, d);
  const bump = (bx: number, bz: number, amp: number, s: number) => {
    const q = ((x - bx) * (x - bx) + (z - bz) * (z - bz)) / (s * s);
    return amp * Math.exp(-q);
  };
  let h = 5.5 + fbm(x * 0.0085, z * 0.0085, seed, 5) * 15;
  h += bump(28, -165, 26, 52) + bump(202, 25, 24, 48) + bump(-205, -8, 26, 50) + bump(-58, 128, 15, 34) + bump(70, 40, 9, 34) + bump(-60, -150, 16, 40);
  h = Math.max(h, 2.2 + noise2(x * 0.03, z * 0.03, seed + 9) * 0.6);
  return lerp(-9, h, land);
}

class Builder {
  constructor(
    public map: GameMap, public rng: Rng,
    private ox = 0, private oy = 0, private oz = 0, private yaw = 0,
  ) {}
  at(x: number, z: number, yaw = 0): Builder {
    const [wx, wz] = this.w(x, z);
    return new Builder(this.map, this.rng, wx, this.oy, wz, this.yaw + yaw);
  }
  w(x: number, z: number): [number, number] {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    return [this.ox + x * c + z * s, this.oz - x * s + z * c];
  }
  /** Box by centre x/z, bottom y, full sizes. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, mat: MatId, tint = 0xffffff, o: { vis?: boolean; solid?: boolean; yaw?: number } = {}) {
    const [wx, wz] = this.w(x, z);
    const yaw = this.yaw + (o.yaw ?? 0);
    this.map.boxes.push({
      x: wx, y: this.oy + y + h / 2, z: wz, hx: w / 2, hy: h / 2, hz: d / 2,
      yaw, c: Math.cos(yaw), s: Math.sin(yaw), mat, tint, vis: o.vis ?? true, solid: o.solid ?? true,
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
      if (b > 0.3) {
        // window frame: visual only
        const f = 0.07, d = t + 0.08;
        const fr = (a0: number, a1: number, y0: number, y1: number) => {
          const m = (a0 + a1) / 2;
          if (axis === "x") this.box(m, y + y0, at, a1 - a0, y1 - y0, d, "planks", 0xb9b2a4, { solid: false });
          else this.box(at, y + y0, m, d, y1 - y0, a1 - a0, "planks", 0xb9b2a4, { solid: false });
        };
        fr(c - w / 2 - f, c + w / 2 + f, b - f, b);
        fr(c - w / 2 - f, c + w / 2 + f, top, top + f);
        fr(c - w / 2 - f, c - w / 2, b, top);
        fr(c + w / 2, c + w / 2 + f, b, top);
      }
      cur = c + w / 2;
    }
    seg(cur, to, 0, h);
  }
  gable(w: number, y: number, h: number, d: number, mat: MatId, tint: number, wall: MatId, wallTint: number) {
    this.map.gables.push({ x: this.ox, y: this.oy + y, z: this.oz, w, h, d, yaw: this.yaw, mat, tint, wall, wallTint });
    // Collision is a stack of slabs narrowing toward the ridge (ridge runs along local x).
    const n = 5;
    for (let i = 0; i < n; i++) this.box(0, y + (h * i) / n, 0, w, h / n, d * (1 - (i + 0.5) / n), mat, tint, { vis: false });
  }
  slabStairs(x: number, z: number, dir: 1 | -1, y0: number, rise: number, width: number, mat: MatId, tint: number) {
    const n = Math.ceil(rise / 0.3), sh = rise / n;
    for (let i = 0; i < n; i++) this.box(x + dir * (i + 0.5) * 0.36, y0, z, 0.36, sh * (i + 1), width, mat, tint);
    return n * 0.36;
  }
}

const PLASTERS = [0xffffff, 0xf0e2c8, 0xd9e0dc, 0xe6d2bd];

function house(b: Builder, w: number, d: number) {
  const r = b.rng;
  const brick = r.chance(0.35);
  const mat: MatId = brick ? "brick" : "plaster";
  const tint = brick ? 0xffffff : r.pick(PLASTERS);
  const y = 0.3, h = 2.9, t = 0.24;
  b.box(0, -1.5, 0, w + 0.3, 1.5 + y, d + 0.3, "concrete", 0xc9c4ba);
  const win: [number, number, number] = [1.3, 1.0, 2.15];
  const dx = r.range(-w / 2 + 1.6, w / 2 - 1.6);
  b.wall("x", -d / 2, -w / 2, w / 2, y, h, t, mat, tint, [[dx, 1.3, 0, 2.25], [dx > 0 ? -w / 4 : w / 4, ...win]]);
  b.wall("x", d / 2, -w / 2, w / 2, y, h, t, mat, tint, [[-w / 4, ...win], [w / 4, 1.3, 0, 2.25]]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, mat, tint, [[0, ...win]]);
  b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, mat, tint, [[0, ...win]]);
  const px = r.range(-0.6, 0.6);
  b.wall("z", px, -d / 2 + t / 2, d / 2 - t / 2, y, h, 0.16, "plaster", 0xe8e2d6, [[r.range(-0.8, 0.8), 1.25, 0, 2.2]]);
  b.box(0, y + h, 0, w + 0.24, 0.14, d + 0.24, "planks", 0xcfc4b4);
  b.gable(w + 0.9, y + h + 0.14, 2.1, d + 1.1, "roof", r.pick([0xffffff, 0xc9b6a8, 0xa89a94]), mat, tint);
  b.box(w / 4, y + h + 0.9, -d / 5, 0.6, 2.1, 0.6, "brick");
  // furniture doubles as indoor cover
  b.prop("bed", -w / 2 + 1.25, y, d / 2 - 0.85, 0); b.box(-w / 2 + 1.25, y, d / 2 - 0.85, 2.0, 0.55, 1.05, "planks", 0xffffff, { vis: false });
  b.prop("table", w / 2 - 1.2, y, -d / 2 + 1.3, 0); b.box(w / 2 - 1.2, y, -d / 2 + 1.3, 1.4, 0.78, 0.8, "planks", 0xffffff, { vis: false });
  b.loot(-w / 4 - 0.3, y, -0.4); b.loot(w / 4 + 0.3, y, 0.6); b.loot(w / 2 - 1.1, y, d / 2 - 1.1);
  if (r.chance(0.6)) b.loot(-w / 2 + 1, y, -d / 2 + 1.2);
}

/** Two storeys, inner stairs, flat roof with parapet. */
function block(b: Builder, mat: MatId, tint: number) {
  const w = 11, d = 8.4, y = 0.3, h = 3, t = 0.26;
  b.box(0, -1.5, 0, w + 0.4, 1.5 + y, d + 0.4, "concrete", 0xc2beb5);
  const win = (at: number): [number, number, number, number] => [at, 1.4, 1.0, 2.2];
  b.wall("x", -d / 2, -w / 2, w / 2, y, h, t, mat, tint, [win(-3.4), [0, 1.5, 0, 2.3], win(3.4)]);
  b.wall("x", d / 2, -w / 2, w / 2, y, h, t, mat, tint, [win(-3.4), win(0)]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, mat, tint, [win(0)]);
  b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, mat, tint, [[-1.8, 1.4, 0, 2.3]]);
  // stairs hug the back wall, climbing toward +x
  const sz = d / 2 - t / 2 - 0.75, sx = -0.9;
  const f2 = y + h + 0.2;
  b.slabStairs(sx, sz, 1, y, h + 0.2, 1.4, "concrete", 0xb8b4ab);
  const hole0 = sx - 0.5, hole1 = sx + 4.0;
  const zEdge = sz - 0.85;
  b.box(0, y + h, (-d / 2 + zEdge) / 2, w, 0.2, zEdge + d / 2, "concrete", 0xb0aca4);
  b.box((-w / 2 + hole0) / 2, y + h, (zEdge + d / 2) / 2, hole0 + w / 2, 0.2, d / 2 - zEdge, "concrete", 0xb0aca4);
  b.box((hole1 + w / 2) / 2, y + h, (zEdge + d / 2) / 2, w / 2 - hole1, 0.2, d / 2 - zEdge, "concrete", 0xb0aca4);
  b.box((hole0 + hole1) / 2 - 0.3, f2, zEdge - 0.06, hole1 - hole0 - 0.6, 0.95, 0.1, "metal", 0x8a8f88);
  b.wall("x", -d / 2, -w / 2, w / 2, f2, h, t, mat, tint, [win(-3.4), win(0), win(3.4)]);
  b.wall("x", d / 2, -w / 2, w / 2, f2, h, t, mat, tint, [win(-3.4), win(3.4)]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, f2, h, t, mat, tint, [win(-1.5), win(1.8)]);
  b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, f2, h, t, mat, tint, [win(0)]);
  b.wall("z", -1.6, -d / 2 + t / 2, zEdge - 0.2, f2, h, 0.16, "plaster", 0xdcd8cc, [[0, 1.3, 0, 2.2]]);
  const top = f2 + h;
  b.box(0, top, 0, w + 0.5, 0.25, d + 0.5, "concrete", 0xa9a59c);
  for (const s of [-1, 1]) {
    b.box(0, top + 0.25, s * (d / 2 + 0.12), w + 0.5, 0.55, 0.26, mat, tint);
    b.box(s * (w / 2 + 0.12), top + 0.25, 0, 0.26, 0.55, d, mat, tint);
  }
  b.prop("table", -3.6, y, 1.2); b.box(-3.6, y, 1.2, 1.4, 0.78, 0.8, "planks", 0xffffff, { vis: false });
  b.prop("shelf", 4.7, y, 1.4, Math.PI / 2); b.box(4.7, y, 1.4, 0.5, 1.9, 1.6, "planks", 0xffffff, { vis: false });
  b.loot(-3.4, y, -1.8); b.loot(2.4, y, -1.2); b.loot(4.2, y, 3);
  b.loot(-3.6, f2, 0); b.loot(2.6, f2, -1.6); b.loot(4.4, f2, 2.8); b.loot(0, top + 0.25, 0);
}

function barracks(b: Builder) {
  const w = 17, d = 7, y = 0.3, h = 3, t = 0.26, tint = 0xd3d0c4;
  b.box(0, -1.5, 0, w + 0.4, 1.5 + y, d + 0.4, "concrete", 0xb6b2a8);
  const win = (at: number): [number, number, number, number] => [at, 1.5, 1.15, 2.1];
  b.wall("x", -d / 2, -w / 2, w / 2, y, h, t, "concrete", tint, [win(-6), win(-3), [0, 1.6, 0, 2.3], win(3), win(6)]);
  b.wall("x", d / 2, -w / 2, w / 2, y, h, t, "concrete", tint, [win(-6), win(-3), win(0), win(3), win(6)]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, "concrete", tint, [[0, 1.5, 0, 2.3]]);
  b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, "concrete", tint, [[0, 1.5, 0, 2.3]]);
  b.wall("z", 2.2, -d / 2 + t / 2, d / 2 - t / 2, y, h, 0.16, "plaster", 0xdcd8cc, [[-1, 1.4, 0, 2.2]]);
  b.box(0, y + h, 0, w + 0.2, 0.14, d + 0.2, "concrete", 0xa8a49a);
  b.gable(w + 0.8, y + h + 0.14, 1.3, d + 1, "corrugated", 0xaeb5a6, "concrete", tint);
  for (const x of [-7, -4.4, -1.4]) {
    b.prop("bed", x, y, 2.6); b.box(x, y, 2.6, 2.0, 0.55, 1.05, "planks", 0xffffff, { vis: false });
  }
  b.prop("shelf", 7.6, y, 2.9); b.box(7.6, y, 2.9, 1.6, 1.9, 0.5, "planks", 0xffffff, { vis: false });
  b.loot(-6, y, -1.6); b.loot(-2.6, y, 0.4); b.loot(4.4, y, 1.6); b.loot(6.6, y, -1.8);
}

function hangar(b: Builder, tint: number) {
  const w = 24, d = 15, h = 6.2, y = 0.12, t = 0.2;
  b.box(0, -1.5, 0, w, 1.5 + y, d, "concrete", 0xaaa69c);
  b.wall("x", -d / 2, -w / 2, w / 2, y, h, t, "corrugated", tint, [[7, 1.5, 0, 2.4]]);
  b.wall("x", d / 2, -w / 2, w / 2, y, h, t, "corrugated", tint, [[-7, 1.5, 0, 2.4], [2, 3, 3.6, 4.8]]);
  b.wall("z", -w / 2, -d / 2, d / 2, y, h, t, "corrugated", tint, [[0, 7, 0, 4.6]]);
  b.wall("z", w / 2, -d / 2, d / 2, y, h, t, "corrugated", tint, [[0, 7, 0, 4.6]]);
  for (let x = -w / 2 + 0.3; x <= w / 2; x += (w - 0.6) / 4)
    for (const s of [-1, 1]) b.box(x, y, s * (d / 2 - 0.25), 0.28, h, 0.28, "metal", 0x9aa09a);
  b.gable(w + 0.8, y + h, 2.4, d + 0.8, "corrugated", 0x9aa39a, "corrugated", tint);
  container(b.at(-5.5, 4.4), 0x6f8f9c); container(b.at(5.5, -4.6), 0xb0683f);
  crates(b.at(1, 5.2)); crates(b.at(-8, -4.6, 0.4));
  b.loot(-9.6, y, 4.8); b.loot(-1.2, y, 5); b.loot(0, y, -1); b.loot(9.6, y, -5); b.loot(9, y, 5); b.loot(-4, y, -5.4);
}

function container(b: Builder, tint: number) {
  b.box(0, 0.05, 0, 6.06, 2.55, 2.44, "corrugated", tint);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * 2.96, 0, sz * 1.16, 0.18, 2.66, 0.18, "metal", tint, { solid: false });
  for (const sz of [-1, 1]) for (const y of [0, 2.5]) b.box(0, y, sz * 1.18, 6.1, 0.16, 0.14, "metal", tint, { solid: false });
}

function crates(b: Builder) {
  const c = (x: number, y: number, z: number, s: number, yaw: number) => {
    b.box(x, y, z, s, s, s, "planks", 0xd8b98a, { yaw });
    for (const e of [-1, 1]) {
      b.box(x, y + (e > 0 ? s - 0.1 : 0), z, s + 0.05, 0.1, s + 0.05, "planks", 0xa98b62, { yaw, solid: false });
    }
  };
  c(0, 0, 0, 1.15, 0.1); c(1.3, 0, 0.15, 1.05, -0.2); c(0.55, 1.1, 0.05, 0.95, 0.35);
}

function tower(b: Builder) {
  const p = 5.1, s = 3.4, tint = 0xb7ad9a;
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * (s / 2 - 0.15), -1, z * (s / 2 - 0.15), 0.26, p + 1 + 2.3, 0.26, "planks", tint);
  b.box(0, p - 0.18, 0, s + 0.2, 0.18, s + 0.2, "planks", tint);
  b.box(0, p, s / 2, s, 1.05, 0.12, "planks", tint); b.box(0, p, -s / 2, s, 1.05, 0.12, "planks", tint);
  b.box(s / 2, p, 0, 0.12, 1.05, s, "planks", tint);
  b.box(-s / 2, p, 1.15, 0.12, 1.05, 1.1, "planks", tint); b.box(-s / 2, p, -1.15, 0.12, 1.05, 1.1, "planks", tint);
  b.at(0, 0).gable(s + 1, p + 2.3, 0.8, s + 1, "corrugated", 0x8f988c, "planks", tint);
  const n = 17, run = 0.36;
  for (let i = 0; i < n; i++) {
    const top = (p * (i + 1)) / n;
    b.box(-s / 2 - 0.1 - (n - i - 0.5) * run, Math.max(0, top - 0.4), 0, run + 0.02, Math.min(top, 0.4), 1.1, "planks", tint);
  }
  b.loot(0.4, p, 0.3);
}

function bunker(b: Builder) {
  const w = 9, d = 6.5, h = 2.5, t = 0.6, y = 0.15, tint = 0xbab5a6;
  b.box(0, -1.5, 0, w, 1.5 + y, d, "concrete", tint);
  const slit = (at: number): [number, number, number, number] => [at, 1.7, 1.25, 1.75];
  b.wall("x", -d / 2, -w / 2, w / 2, y, h, t, "concrete", tint, [slit(-2.4), slit(2.4)]);
  b.wall("x", d / 2, -w / 2, w / 2, y, h, t, "concrete", tint, [[2.4, 1.5, 0, 2.1]]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, "concrete", tint, [slit(0)]);
  b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, "concrete", tint, [slit(0)]);
  b.box(0, y + h, 0, w + 1, 0.55, d + 1, "concrete", tint);
  b.loot(-2.6, y, 0.6); b.loot(0.4, y, -1.4); b.loot(-3, y, -1.6);
}

function ruin(b: Builder, w: number, d: number) {
  const r = b.rng;
  b.box(0, -1.5, 0, w + 0.3, 1.7, d + 0.3, "concrete", 0x9c988e);
  const side = (axis: "x" | "z", at: number, from: number, to: number) => {
    let c = from;
    while (c < to - 0.3) {
      const l = Math.min(r.range(0.9, 1.7), to - c);
      const h = r.chance(0.18) ? 0 : r.range(0.7, 3.1);
      if (h > 0) {
        if (axis === "x") b.box(c + l / 2, 0.2, at, l, h, 0.34, "brick", 0xd6cabc);
        else b.box(at, 0.2, c + l / 2, 0.34, h, l, "brick", 0xd6cabc);
      }
      c += l;
    }
  };
  side("x", -d / 2, -w / 2, w / 2); side("x", d / 2, -w / 2, w / 2);
  side("z", -w / 2, -d / 2, d / 2); side("z", w / 2, -d / 2, d / 2);
  for (let i = 0; i < 4; i++) b.box(r.range(-w / 3, w / 3), 0.2, r.range(-d / 3, d / 3), r.range(0.5, 1.4), r.range(0.2, 0.6), r.range(0.4, 1), "brick", 0xb8aca0, { yaw: r.range(0, 3) });
  b.loot(-w / 4, 0.2, 0); b.loot(w / 4, 0.2, d / 6);
}

function sandbags(b: Builder, x: number, z: number, yaw: number, len = 4) {
  b.prop("sandbags", x, 0, z, yaw, len);
  b.box(x, -0.2, z, len, 1.25, 0.7, "concrete", 0xffffff, { vis: false, yaw });
}
function barrier(b: Builder, x: number, z: number, yaw: number) {
  b.box(x, -0.2, z, 2.6, 0.55, 0.62, "concrete", 0xd8d5cc, { yaw });
  b.box(x, 0.35, z, 2.6, 0.6, 0.3, "concrete", 0xd8d5cc, { yaw });
}
function barrel(b: Builder, x: number, z: number) {
  b.prop("barrel", x, 0, z, b.rng.range(0, 6)); b.cyl(x, 0, z, 0.32, 0.95);
}
function truck(b: Builder, x: number, z: number, yaw: number) {
  b.prop("truck", x, 0, z, yaw);
  const t = b.at(x, z, yaw);
  t.box(0.9, 0.5, 0, 4.4, 1.9, 2.2, "metal", 0xffffff, { vis: false });
  t.box(-2.3, 0.4, 0, 1.9, 1.7, 2.1, "metal", 0xffffff, { vis: false });
}
function perimeter(b: Builder, hx: number, hz: number, gates: Record<"n" | "s" | "e" | "w", number | null>) {
  const h = 2.3, t = 0.28, tint = 0xbfbbb0;
  const run = (axis: "x" | "z", at: number, half: number, gate: number | null) => {
    b.wall(axis, at, -half, half, -1, h + 1, t, "concrete", tint, gate === null ? [] : [[gate, 9, 0, h + 1]]);
    for (let p = -half; p <= half + 0.01; p += (half * 2) / Math.round((half * 2) / 6)) {
      if (gate !== null && Math.abs(p - gate) < 4.5) continue;
      if (axis === "x") b.box(p, -1, at, 0.5, h + 1.25, 0.5, "concrete", 0xa5a196); else b.box(at, -1, p, 0.5, h + 1.25, 0.5, "concrete", 0xa5a196);
    }
  };
  run("x", -hz, hx, gates.n); run("x", hz, hx, gates.s); run("z", -hx, hz, gates.w); run("z", hx, hz, gates.e);
}

function fort(b: Builder) {
  perimeter(b, 47, 38, { n: 8, s: 6, e: 0, w: 4 });
  hangar(b.at(-24, -20), 0xa8b3a4);
  hangar(b.at(26, 20), 0xb4b7ad);
  barracks(b.at(-30, 11)); barracks(b.at(-30, 25));
  block(b.at(27, -20, Math.PI), "concrete", 0xd8d6cb);
  tower(b.at(-41, -32, Math.PI)); tower(b.at(41, 33));
  bunker(b.at(-4, 27, Math.PI));
  truck(b, 2, -9, 0.3); truck(b, 10, 8, 1.8);
  container(b.at(4, -28), 0x59724f); container(b.at(4, -25.2), 0x8b4d3b); container(b.at(-8, 6, Math.PI / 2), 0x59724f);
  sandbags(b, 0, -36, 0); sandbags(b, 15, -36, 0); sandbags(b, 42, -8, Math.PI / 2); sandbags(b, 42, 8, Math.PI / 2);
  sandbags(b, -6, 14, 0.4); sandbags(b, 14, -3, 1.2); sandbags(b, -42, -5, Math.PI / 2);
  barrier(b, 6, 33, 0.1); barrier(b, -14, -3, 0.9); barrier(b, 17, 32, -0.2);
  crates(b.at(-12, -6)); crates(b.at(14, -28)); crates(b.at(20, 4, 1));
  for (const [x, z] of [[-13, 12], [-12.2, 12.6], [19, -8], [19.8, -8.4], [36, -4], [-39, 18]]) barrel(b, x, z);
  for (const [x, z] of [[12, -44], [2, -44], [52, 6], [52, -6]]) { b.prop("hedgehog", x, 0, z, x); b.cyl(x, 0, z, 0.6, 1); }
  for (const [x, z] of [[-13, -8], [16, 12], [-16, 33]]) { b.prop("lamp", x, 0, z); b.cyl(x, 0, z, 0.12, 6); }
  b.loot(5, 0, -14); b.loot(-12, 0, 0); b.loot(12, 0, 29);
}
function village(b: Builder) {
  const spots: [number, number, number, number, number][] = [
    [-22, -20, 0, 9.5, 7], [2, -26, 0.15, 8.5, 6.6], [25, -17, -0.4, 9, 7], [-28, 6, 1.5, 9.5, 7],
    [27, 10, 1.75, 8.5, 6.6], [-14, 27, 3.1, 9, 7], [14, 28, 3.3, 9.5, 7.2],
  ];
  for (const [x, z, yaw, w, d] of spots) house(b.at(x, z, yaw), w, d);
  block(b.at(-3, 2, 0.2), "plaster", 0xe9ddc6);
  truck(b, 12, -8, 2.4); crates(b.at(14, 7, 0.6)); barrier(b, 6, 14, 0.5); barrier(b, -14, -8, -0.4);
  for (const [x, z] of [[-13, 15], [18, -4], [-20, -8]]) barrel(b, x, z);
  for (const [x, z] of [[9, -13], [-13, 9]]) { b.prop("lamp", x, 0, z); b.cyl(x, 0, z, 0.12, 6); }
}
function hamlet(b: Builder) {
  house(b.at(-20, -16, 0.5), 9, 7); house(b.at(8, -23, -0.1), 9.5, 7); house(b.at(23, 2, 1.4), 9, 6.8);
  house(b.at(-23, 10, 1.7), 8.6, 6.8); house(b.at(5, 22, 3), 9.5, 7);
  container(b.at(-3, -4, 0.7), 0x3f6478); sandbags(b, 8, 6, 0.6); sandbags(b, -8, 14, -0.5); crates(b.at(12, -8));
  barrel(b, -9, -12); barrel(b, 14, 13);
}
function farm(b: Builder) {
  house(b.at(-17, -13, 0.3), 10, 7.4);
  hangar(b.at(9, 9, 0.25), 0x9c5a45);
  for (const [x, z, y] of [[-14, 9, 0], [-12.2, 9.6, 0], [-17, 15, 0], [-6, -6, 0], [12, -14, 0], [14, -14.4, 0]]) {
    b.prop("hay", x, y, z, b.rng.range(0, 3)); b.cyl(x, 0, z, 0.85, 1.35);
  }
  b.prop("silo", 22, 0, -9); b.cyl(22, 0, -9, 2.4, 9.5);
  truck(b, -4, -18, 1); barrel(b, -20, -4);
  b.loot(-13, 0, 11); b.loot(11, 0, -12);
}
function garrison(b: Builder) {
  ruin(b.at(-15, -11, 0.2), 11, 8); ruin(b.at(9, -15, -0.3), 9, 9); ruin(b.at(15, 8, 1.2), 12, 7);
  bunker(b.at(-12, 13, 2.8)); block(b.at(0, 0, 0.8), "brick", 0xd9d0c4);
  sandbags(b, 0, 12, 0); sandbags(b, -20, 2, 1.5); barrier(b, 8, 19, 0.8);
  for (const [x, z] of [[4, -8], [-4, 20]]) { b.prop("hedgehog", x, 0, z, x); b.cyl(x, 0, z, 0.6, 1); }
}
function radar(b: Builder) {
  bunker(b.at(-7, 6, 0));
  b.prop("radar", 6, 0, -5); b.cyl(6, 0, -5, 2.1, 5);
  b.prop("mast", -9, 0, -8); b.box(-9, 0, -8, 1.2, 18, 1.2, "metal", 0xffffff, { vis: false });
  container(b.at(6, 9, 0.5), 0x6d7a68); sandbags(b, -1, -14, 0); sandbags(b, 14, 2, 1.4); crates(b.at(-14, 0));
  b.loot(6, 0, 5.8); b.loot(-6, 0, -8);
}
function landing(b: Builder) {
  hangar(b.at(-6, -8, 0), 0x8fa0a6);
  const cols = [0x3f6478, 0x8b4d3b, 0x6d7a68, 0xb08a3f, 0x3f6478];
  for (let i = 0; i < 5; i++) container(b.at(-16 + i * 8, 7 + (i % 2) * 3, (i % 3) * 0.12), cols[i]);
  b.at(-16, 7).box(0.3, 2.62, 0, 6.06, 2.55, 2.44, "corrugated", 0x8b4d3b);
  crates(b.at(12, -4)); barrel(b, 14, 1); barrel(b, 14.8, 1.6); truck(b, 17, -13, 0.8);
  b.loot(-12, 0, 13); b.loot(4, 0, 13); b.loot(13, 0, 4);
}

export function buildMap(seed = MAP_SEED): GameMap {
  const N = GRID_N;
  const heights = new Float32Array(N * N), road = new Float32Array(N * N), pad = new Float32Array(N * N), forest = new Float32Array(N * N);
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) heights[gi(ix, iz)] = rawHeight(ix * CELL - MAP_HALF, iz * CELL - MAP_HALF, seed);

  const map: GameMap = {
    heights, road, pad, forest, boxes: [], cyls: [], gables: [], props: [], trees: [], rocks: [], bushes: [],
    pois: POIS.map(({ name, x, z, r }) => ({ name, x, z, r })), roads: [], lootSpots: [],
    height: (x, z) => sampleGrid(heights, x, z),
  };

  // 1. level the ground under each location
  const padY = POIS.map((p) => Math.max(3.2, rawHeight(p.x, p.z, seed)));
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    const x = ix * CELL - MAP_HALF, z = iz * CELL - MAP_HALF, i = gi(ix, iz);
    POIS.forEach((p, k) => {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d > p.r + p.blend) return;
      const t = 1 - smoothstep(p.r, p.r + p.blend, d);
      heights[i] = lerp(heights[i], padY[k], t);
      pad[i] = Math.max(pad[i], 1 - smoothstep(p.r * 0.7, p.r + 6, d));
    });
  }

  // 2. roads: wandering centre line, smoothed height profile, carved into the grid
  const best = new Float32Array(N * N).fill(1e9), target = new Float32Array(N * N);
  ROADS.forEach(([a, b], ri) => {
    const A = POIS[a], B = POIS[b];
    const len = Math.hypot(B.x - A.x, B.z - A.z), n = Math.ceil(len / 2);
    const nx = -(B.z - A.z) / len, nz = (B.x - A.x) / len;
    const pts: [number, number][] = [], ys: number[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, w = Math.sin(t * Math.PI) * (noise2(t * 3.1, ri * 7.7, seed + 40) * 24);
      const x = lerp(A.x, B.x, t) + nx * w, z = lerp(A.z, B.z, t) + nz * w;
      pts.push([x, z]); ys.push(Math.max(2.4, map.height(x, z)));
    }
    for (let pass = 0; pass < 14; pass++) for (let i = 1; i < n; i++) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
    map.roads.push(pts);
    pts.forEach(([x, z], i) => {
      const R = 11, x0 = Math.floor((x - R + MAP_HALF) / CELL), x1 = Math.ceil((x + R + MAP_HALF) / CELL);
      const z0 = Math.floor((z - R + MAP_HALF) / CELL), z1 = Math.ceil((z + R + MAP_HALF) / CELL);
      for (let iz = Math.max(0, z0); iz <= Math.min(N - 1, z1); iz++) for (let ix = Math.max(0, x0); ix <= Math.min(N - 1, x1); ix++) {
        const d = Math.hypot(ix * CELL - MAP_HALF - x, iz * CELL - MAP_HALF - z), k = gi(ix, iz);
        if (d < best[k]) { best[k] = d; target[k] = ys[i]; }
      }
    });
  });
  for (let i = 0; i < N * N; i++) {
    if (best[i] > 11) continue;
    road[i] = 1 - smoothstep(1.6, 4.4, best[i]);
    heights[i] = lerp(heights[i], target[i], (1 - smoothstep(3, 11, best[i])) * (1 - pad[i]));
  }

  // 3. buildings
  const rng = makeRng(seed + 11);
  POIS.forEach((p, k) => p.build(new Builder(map, rng, p.x, padY[k], p.z, 0), rng));

  // 4. vegetation and rocks
  const slope = (x: number, z: number) => Math.hypot(map.height(x + 1.5, z) - map.height(x - 1.5, z), map.height(x, z + 1.5) - map.height(x, z - 1.5)) / 3;
  const forestAt = (x: number, z: number) => smoothstep(-0.12, 0.3, noise2(x * 0.017, z * 0.017, seed + 70) + noise2(x * 0.05, z * 0.05, seed + 71) * 0.35);
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) forest[gi(ix, iz)] = forestAt(ix * CELL - MAP_HALF, iz * CELL - MAP_HALF) * (1 - pad[gi(ix, iz)]);

  const taken = new Map<number, [number, number, number][]>();
  const cellKey = (x: number, z: number) => Math.floor((x + 400) / 8) * 1000 + Math.floor((z + 400) / 8);
  const free = (x: number, z: number, r: number) => {
    for (let dx = -8; dx <= 8; dx += 8) for (let dz = -8; dz <= 8; dz += 8)
      for (const [ox, oz, or] of taken.get(cellKey(x + dx, z + dz)) ?? []) if (Math.hypot(ox - x, oz - z) < r + or) return false;
    return true;
  };
  const take = (x: number, z: number, r: number) => { const k = cellKey(x, z); taken.set(k, [...(taken.get(k) ?? []), [x, z, r]]); };
  const inPoi = (x: number, z: number, m: number) => POIS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + m);
  const onRoad = (x: number, z: number) => sampleGrid(road, x, z) > 0.05;

  for (let i = 0; i < 900 && map.rocks.length < 190; i++) {
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * 245, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const y = map.height(x, z);
    if (y < 0.4 || inPoi(x, z, 3) || onRoad(x, z)) continue;
    const s = rng.chance(0.28) ? rng.range(1.5, 2.9) : rng.range(0.5, 1.2);
    if (!free(x, z, s + 0.8)) continue;
    take(x, z, s);
    const rk: Rock = { x, y: y - s * 0.18, z, yaw: rng.range(0, 6.28), sx: s * rng.range(0.9, 1.2), sy: s * rng.range(0.65, 0.95), sz: s * rng.range(0.85, 1.1), v: rng.int(3) };
    map.rocks.push(rk);
    map.cyls.push({ x, z, r: Math.min(rk.sx, rk.sz) * 0.86, y0: y - 1, y1: rk.y + rk.sy * 0.86 });
  }
  for (let i = 0; i < 9000 && map.trees.length < 1150; i++) {
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * 240, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const y = map.height(x, z);
    if (y < 2.3 || inPoi(x, z, 1) || onRoad(x, z) || slope(x, z) > 0.75) continue;
    const f = forestAt(x, z);
    if (!rng.chance(0.025 + f * 0.9) || !free(x, z, 1.5)) continue;
    take(x, z, 0.9);
    const kind = noise2(x * 0.012, z * 0.012, seed + 90) + y * 0.018 + rng.range(-0.25, 0.25) > 0.12 ? 0 : 1;
    const scale = rng.range(0.8, 1.3);
    map.trees.push({ x, y, z, yaw: rng.range(0, 6.28), scale, kind });
    map.cyls.push({ x, z, r: 0.27 * scale, y0: y - 1, y1: y + 6 * scale });
  }
  for (let i = 0; i < 4000 && map.bushes.length < 520; i++) {
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * 238, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const y = map.height(x, z);
    if (y < 2 || inPoi(x, z, -2) || onRoad(x, z) || !rng.chance(0.2 + forestAt(x, z) * 0.6) || !free(x, z, 0.5)) continue;
    map.bushes.push({ x, y, z, yaw: rng.range(0, 6.28), scale: rng.range(0.6, 1.25) });
  }
  // a little loot in the open, always beside cover
  for (let i = 0; i < map.rocks.length; i += 6) {
    const k = map.rocks[i], x = k.x + k.sx + 0.8, z = k.z, y = map.height(x, z);
    if (y > 1) map.lootSpots.push({ x, y, z });
  }
  return map;
}

export { MAP_SIZE, sampleGrid };
