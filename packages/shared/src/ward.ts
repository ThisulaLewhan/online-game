import * as B from "./buildings";
import type { Builder, GameMap, MatId } from "./map";
import { PERKS, type PerkId, type Station, type WaveSite } from "./waves";

type Hole = [number, number, number, number];
/** The outer wall, from the middle of the grounds. */
export const WARD_X = 46, WARD_Z = 32;
const IN = 16, WALL = 0.6, PART = 0.44, TOP = 26, QUARTER = Math.PI / 2;
/** Sill and top of a boarded window. */
export const SILL = 0.85, LINTEL = 2.4, GAP = 1.9;
const OUTER = 0xb39c8c, INNER = 0xc2b6a6, SOOT = 0xa5a196;

/** Way through without a door leaf. */
const way = (at: number, w = 2.1): Hole => [at, w, 0, 2.5], pane = (at: number, w = 1.6): Hole => [at, w, 0.95, 2.3];
interface Sides { n: Hole[]; s: Hole[]; w: Hole[]; e: Hole[] }
/** One storey with a flat roof, its corners given on the grounds. */
function hall(b: Builder, x0: number, z0: number, x1: number, z1: number, h: number, mat: MatId, tint: number, floor: number, o: Sides) {
  const t = 0.3, w = x1 - x0, d = z1 - z0, x = (x0 + x1) / 2, z = (z0 + z1) / 2, y = 0.08;
  b.box(x, -0.6, z, w + 0.5, 0.6 + y, d + 0.5, "concrete", floor);
  b.wall("x", z0, x0 - t / 2, x1 + t / 2, y, h, t, mat, tint, o.n); b.wall("x", z1, x0 - t / 2, x1 + t / 2, y, h, t, mat, tint, o.s);
  b.wall("z", x0, z0 + t / 2, z1 - t / 2, y, h, t, mat, tint, o.w); b.wall("z", x1, z0 + t / 2, z1 - t / 2, y, h, t, mat, tint, o.e);
  b.box(x, y + h, z, w + 0.9, 0.22, d + 0.9, "concrete", 0x9f9b92);
  for (const s of [-1, 1]) { b.box(x, y + h + 0.22, z + s * (d / 2 + 0.33), w + 0.9, 0.4, 0.24, "concrete", SOOT); b.box(x + s * (w / 2 + 0.33), y + h + 0.22, z, 0.24, 0.4, d + 0.42, "concrete", SOOT); }
}
/** Nobody gets on top of this: players are kept off, bullets pass. */
const cap = (b: Builder, x: number, y: number, z: number, w: number, d: number, yaw = 0) => b.box(x, y, z, w, 9 - y, d, "metal", 0xffffff, { vis: false, soft: true, yaw });
function bed(b: Builder, x: number, z: number, yaw: number, y = 0.08) { b.prop("bed", x, y, z, yaw); b.box(x, y, z, 2, 0.55, 1.05, "planks", 0xffffff, { vis: false, yaw }); }
function box(b: Builder, x: number, z: number, yaw: number, tint: number) { const c = b.at(x, z, yaw); B.container(c, tint); cap(c, 0, 2.6, 0, 6.1, 2.5); }
/** Folding screen between two beds: hides, but does not stop a bullet. */
function screen(b: Builder, x: number, z: number, yaw: number, y = 0.08) {
  const c = b.at(x, z, yaw);
  for (const s of [-1, 0, 1]) c.box(s * 0.62, y + 0.1, s ? 0.08 : 0, 0.6, 1.6, 0.03, "plaster", 0x9fb3a6, { solid: false, yaw: s * 0.28 });
  c.box(0, y, 0, 1.9, 1.75, 0.2, "plaster", 0xffffff, { vis: false, soft: true });
}
function grave(b: Builder, x: number, z: number, kind: number, yaw: number) {
  const c = b.at(x, z, yaw), o = { solid: false };
  c.box(0, -0.05, 0.95, 0.9, 0.16, 1.7, "plaster", 0x4b3d2f, o);
  if (kind === 0) { c.box(0, -0.3, 0, 0.7, 1.2, 0.18, "stone", 0xa9aaa2); c.box(0, 0.9, 0, 0.44, 0.18, 0.18, "stone", 0xa9aaa2, o); }
  else if (kind === 1) { c.box(0, -0.3, 0, 0.16, 1.6, 0.16, "stone", 0xb5b5ac); c.box(0, 0.82, 0, 0.72, 0.16, 0.15, "stone", 0xb5b5ac, o); }
  else { c.box(0, -0.2, 0, 0.95, 0.75, 0.3, "stone", 0x9c9d95); c.box(0, 0.55, 0, 1.05, 0.1, 0.4, "stone", 0x8e8f88, o); }
}

/** Everything inside the outer wall of the hospital, and the wall itself. */
export function buildWard(b: Builder, map: GameMap) {
  const stations: Station[] = [], site: WaveSite = {
    stations, breaches: [], graves: [], gates: [],
    areas: [[-IN, 2, IN, WARD_Z], [-WARD_X, -WARD_Z, -IN, WARD_Z], [IN, -WARD_Z, WARD_X, WARD_Z], [-IN, -WARD_Z, IN, 2]],
  };
  const put = (k: Station["k"], what: string, x: number, z: number, yaw: number, price: number, y = 0) => stations.push({ k, what, x, y: b.oy + y, z, yaw, price });
  /** A machine or cupboard with its back to a wall. */
  const stand = (x: number, z: number, yaw: number, w: number, h: number, d: number, y = 0) => { b.hid(x, y, z, w, h, d, yaw); cap(b, x, y + h, z, w, d, yaw); };
  const perk = (id: PerkId, x: number, z: number, yaw: number, y = 0) => { put("perk", id, x, z, yaw, PERKS[id].price, y); stand(x, z, yaw, 1.15, 2.05, 0.8, y); };
  const crate = (n: number, x: number, z: number, yaw: number) => { put("crate", String(n), x, z, yaw, 950); b.hid(x, 0, z, 1.9, 0.78, 0.95, yaw); };

  // The outer wall with its boarded windows, three to every side of the grounds that lies on it.
  const out = WALL / 2, tall = 4.4, hole = (at: number): Hole => [at, GAP, SILL + 1, LINTEL + 1];
  const south = [-11, 0, 11], north = [-11, 0, 11], west = [-20, 3, 23], east = [-22, -2, 21];
  for (const [side, list] of [[1, south], [-1, north]] as const) {
    const z = side * (WARD_Z + out);
    b.wall("x", z, -WARD_X - WALL, WARD_X + WALL, -1, tall + 1, WALL, "brick", OUTER, list.map(hole)); b.hid(0, tall, z, WARD_X * 2 + WALL * 2, TOP - tall, WALL);
    b.box(0, tall, z, WARD_X * 2 + 1.4, 0.2, 0.9, "concrete", 0xb5b1a7, { solid: false });
    for (const x of list) { b.hid(x, SILL, z, GAP, LINTEL - SILL, 0.3); map.boxes[map.boxes.length - 1].soft = true; site.breaches.push({ x, y: b.oy + SILL, z, nx: 0, nz: -side, region: side > 0 ? 0 : 3 }); }
    for (let x = -WARD_X; x <= WARD_X; x += WARD_X / 4) if (!list.some((q) => Math.abs(q - x) < 1.6)) b.box(x, -1, z - side * 0.36, 0.6, tall + 1.1, 0.3, "concrete", SOOT, { solid: false });
  }
  for (const [side, list] of [[-1, west], [1, east]] as const) {
    const x = side * (WARD_X + out);
    b.wall("z", x, -WARD_Z, WARD_Z, -1, tall + 1, WALL, "brick", OUTER, list.map(hole)); b.hid(x, tall, 0, WALL, TOP - tall, WARD_Z * 2);
    b.box(x, tall, 0, 0.9, 0.2, WARD_Z * 2 + 1.4, "concrete", 0xb5b1a7, { solid: false });
    for (const z of list) { b.hid(x, SILL, z, 0.3, LINTEL - SILL, GAP); map.boxes[map.boxes.length - 1].soft = true; site.breaches.push({ x, y: b.oy + SILL, z, nx: -side, nz: 0, region: side < 0 ? 1 : 2 }); }
    for (let z = -WARD_Z; z <= WARD_Z; z += WARD_Z / 4) if (!list.some((q) => Math.abs(q - z) < 1.6)) b.box(x - side * 0.36, -1, z, 0.3, tall + 1.1, 0.6, "concrete", SOOT, { solid: false });
  }

  // Walls between the four areas, each with its gate.
  const low = 3.7, gate = 2.4;
  const between = (axis: "x" | "z", at: number, from: number, to: number, gates: [number, number, number, number][]) => {
    b.wall(axis, at, from, to, -0.6, low + 0.6, PART, "brick", INNER, gates.map(([c]): Hole => [c, gate, 0.6, 3.2]).map(([c, w, y0, y1]): Hole => [c, w, y0 - 0.6, y1]));
    const m = (from + to) / 2, l = to - from;
    if (axis === "x") { b.hid(m, low, at, l, TOP - low, PART); b.box(m, low, at, l, 0.16, PART + 0.22, "concrete", 0xb5b1a7, { solid: false }); } else { b.hid(at, low, m, PART, TOP - low, l); b.box(at, low, m, PART + 0.22, 0.16, l, "concrete", 0xb5b1a7, { solid: false }); }
    for (const [c, price, a, z] of gates) {
      const [x, y, yaw] = axis === "x" ? [c, at, 0] : [at, c, QUARTER];
      b.door(x, 0, y, gate, 2.6, yaw, 1);
      const door = map.doors.length - 1; map.doors[door].price = price; map.doors[door].tint = 0x5f6d68; site.gates.push({ door, a, b: z, price });
      for (const s of [-1, 1]) { const [px, pz] = axis === "x" ? [c + s * (gate / 2 + 0.2), at] : [at, c + s * (gate / 2 + 0.2)]; b.box(px, -0.6, pz, 0.62, low + 0.9, 0.62, "concrete", SOOT); }
    }
  };
  between("z", -IN, -WARD_Z, WARD_Z, [[18, 750, 0, 1], [-18, 1250, 3, 1]]);
  between("z", IN, -WARD_Z, WARD_Z, [[18, 750, 0, 2], [-18, 1250, 3, 2]]);
  between("x", 2, -IN + PART / 2, IN - PART / 2, [[0, 1000, 0, 3]]);

  // The court: a dry fountain, the ambulance that never left, and a tent where the sick were sorted.
  const o = { solid: false };
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; b.box(Math.sin(a) * 2.9, -0.3, 16 + Math.cos(a) * 2.9, 2.5, 0.7, 0.42, "concrete", 0xc2beb3, { yaw: a }); }
  b.cyl(0, 0, 16, 0.72, 2.7); b.box(0, 0, 16, 1.1, 0.9, 1.1, "stone", 0xb0afa6, { ...o, yaw: 0.4 }); b.box(0, 0.9, 16, 0.6, 1.5, 0.6, "stone", 0xc0bfb6, { ...o, yaw: 0.4 }); b.box(0, 2.4, 16, 1.7, 0.18, 1.7, "stone", 0xb0afa6, { ...o, yaw: 0.4 });
  b.box(0, -0.02, 16, 5, 0.05, 5, "plaster", 0x4a4a40, o); cap(b, 0, 2.6, 16, 1.8, 1.8);
  B.truck(b, -9, 9.5, 0.35); cap(b.at(-9, 9.5, 0.35), -0.4, 2.35, 0, 7, 2.4);
  const tent = b.at(9.6, 10.6, QUARTER); for (const x of [-2.9, 2.9]) for (const z of [-1.9, 1.9]) tent.box(x, -0.4, z, 0.1, 2.75, 0.1, "planks", 0xa28d6b);
  tent.gable(6.4, 2.35, 1.1, 4.6, "plaster", 0x8d9478, "plaster", 0x8d9478); bed(tent, -1.7, 1.1, 0, 0); bed(tent, 1.4, 1.1, 0, 0); b.loot(9.4, 0, 10.6);
  B.sandbags(b, -5.5, 24, 0.2, 4); B.sandbags(b, 6, 25, -0.15, 4); B.barrier(b, 12.4, 20.5, 1.2); B.barrier(b, -12, 25.4, 0.5);
  B.barrel(b, -14.6, 14); B.barrel(b, -14.3, 13.2); B.barrel(b, 14.6, 4); B.lamp(b, -13.5, 21.4, 0); B.lamp(b, 13.6, 14.6, Math.PI); B.lamp(b, 3.4, 4.2, QUARTER);
  put("gun", "pdw", IN - PART / 2, 25.5, -QUARTER, 900); put("gun", "shotgun", -IN + PART / 2, 25, QUARTER, 1100); put("gear", "medkit", -5.4, 2 + PART / 2, 0, 400); perk("wind", 7.2, 2 + PART / 2 + 0.42, 0); crate(0, -13.6, 4, 0);

  // West: the ward with a laboratory at its far end, and the dispensary behind it.
  hall(b, -41, -9, -23, 12, 3.4, "plaster", 0xd9d8cb, 0xa9aea6, { s: [way(-36.5), pane(-32), way(-26.5)], n: [way(-37), pane(-32), way(-27)], w: [pane(-4), pane(3), pane(9)], e: [pane(-6), way(2), pane(9)] });
  b.wall("x", -1, -40.85, -23.15, 0.08, 3.4, 0.2, "plaster", 0xc7cfc4, [way(-36), pane(-31, 2.4), way(-25.6)]);
  for (const [x, z] of [[-39.7, 4.6], [-39.7, 7.6], [-33.4, 2], [-33.4, 5], [-29.6, 8.2], [-29.6, 5]]) bed(b, x, z, 0);
  screen(b, -39.4, 6.1, 0); screen(b, -33.4, 3.5, 0); screen(b, -29.6, 6.6, 0);
  B.desk(b, -31.6, -4.8, 0.08, 0); B.counter(b, -31, -2.0, 0.08, 4.4); B.locker(b, -24, -4, 0.08, -QUARTER); b.prop("shelf", -34.6, 0.08, -8.5); b.box(-34.6, 0.08, -8.5, 1.6, 1.9, 0.5, "planks", 0xffffff, { vis: false });
  b.loot(-37, 0.08, 6); b.loot(-26.5, 0.08, 6); b.loot(-37, 0.08, -5); b.loot(-27, 0.08, -5.5);
  hall(b, -42, -28.5, -31, -19, 3.2, "brick", 0xcbb8a6, 0xa8a59b, { s: [pane(-39.4), way(-35.6)], n: [pane(-36.5)], w: [pane(-24)], e: [way(-23.6)] });
  B.counter(b, -39, -22.4, 0.08, 3.4); B.locker(b, -41.4, -26, 0.08, QUARTER); b.loot(-37, 0.08, -24);
  B.car(b, -24.6, 24.4, 0.5, 0xcfd2cc); B.sandbags(b, -36, 21, 0.4, 4); B.barrier(b, -28.6, 18, 0.2); B.barrier(b, -22.4, -14, 1.3); B.barrel(b, -20, -26.6); B.barrel(b, -19.2, -26.9); B.logs(b, -25.6, -23.6, 0.3); bed(b, -31, 25.6, 0.9, 0); bed(b, -39.6, 27.2, 0.2, 0);
  for (const [x, z, s] of [[-43.4, 16.6, 1.1], [-19.2, 9, 1], [-43.8, -13.2, 1.15], [-28.8, 29.4, 0.95]]) b.tree(x, z, 1, s);
  B.lamp(b, -20, 14.4, Math.PI); B.lamp(b, -37, 15.8, 0); B.lamp(b, -28, -15.6, 0);
  put("gun", "smg", -23 - 0.15, 5.6, -QUARTER, 1300, 0.08); perk("skin", -40.4, -6.8, QUARTER, 0.08); put("gear", "vest2", -29.2, -1 + 0.1, 0, 1500, 0.08); put("gun", "rifle", -40, -19 - 0.15, Math.PI, 1900, 0.08); crate(1, -23, -30.6, 0);

  // East: the power house, and the yard where the supplies came in.
  hall(b, 23, -12, 41, 8, 4.6, "corrugated", 0x8fa0a0, 0x9e9c94, { s: [way(27, 2.6), pane(32), way(37, 2.6)], n: [way(27, 2.6), way(37, 2.6)], w: [way(-3, 2.6), pane(4)], e: [pane(-8), pane(4)] });
  for (const z of [-5.6, 1.6]) { // the two generators
    b.box(32, 0.08, z, 5.2, 0.3, 2.6, "concrete", 0xb0ada3); b.box(31.4, 0.38, z, 3.2, 1.6, 1.9, "metal", 0x6f8a63); b.box(33.9, 0.38, z, 1.5, 1.2, 1.5, "metal", 0x4f5b56); cap(b, 32, 1.98, z, 5.2, 2.6);
    for (let i = 0; i < 6; i++) b.box(30.2 + i * 0.48, 0.6, z, 0.12, 1.2, 1.98, "metal", 0x4b5a48, o);
    b.box(31.4, 1.98, z, 0.4, 2.7, 0.4, "metal", 0x5a625e, o);
  }
  B.locker(b, 25, 7.5, 0.08, Math.PI); B.barrel(b.up(0.08), 40.2, 6.9); B.barrel(b.up(0.08), 39.4, 7.2);
  for (const [x, z] of [[27, -8.5], [37, -8.5], [27, 4.6], [37, 4.6], [27, -2]]) b.loot(x, 0.08, z);
  box(b, 24, 24.6, 0, 0x7d5a42); box(b, 34.6, 18.4, QUARTER, 0x53706f); box(b, 40.6, 28.8, 0.06, 0x7a7c5a); B.truck(b, 27.6, 14.6, Math.PI + 0.12); cap(b.at(27.6, 14.6, Math.PI + 0.12), -0.4, 2.35, 0, 7, 2.4);
  B.barrel(b, 30, 28.4); B.barrel(b, 30.7, 28); B.barrel(b, 43.8, 12.4); B.sandbags(b, 40.4, 13.2, 0.3, 4); B.barrier(b, 20, 14.2, 0.2); B.barrier(b, 21.6, -14.8, -0.5); B.barrier(b, 40.2, -17, 0.9);
  for (const [x, z] of [[30, -24], [34.6, -24]]) { b.prop("silo", x, 0, z, 0); b.cyl(x, 0, z, 2.05, 9); }
  B.logs(b, 24.4, -27.6, 1.2); B.barrel(b, 38.4, -28.8); B.barrel(b, 39.2, -28.4);
  B.lamp(b, 20, 10.4, 0); B.lamp(b, 31, 11, 0); B.lamp(b, 38.6, -14.6, Math.PI);
  put("power", "power", 32, -12 + 0.15, 0, 0, 0.08); put("gun", "ak", 33.9, 8 - 0.15, Math.PI, 2100, 0.08); perk("hands", 40.3, -2, -QUARTER, 0.08); put("gun", "auto12", IN + PART / 2, 2.5, QUARTER, 2400); put("gear", "frag", 23 + 0.15, 1.4, QUARTER, 350, 0.08); crate(2, 25.6, 30.6, Math.PI);

  // North: the chapel among its graves.
  const from = map.doors.length; B.chapel(b.at(1.4, -15.6)); unhinge(map, from);
  let k = 0;
  for (const [x, z] of [[-12.6, -4.6], [-9.4, -4.2], [-6, -5], [4.8, -4.6], [8, -5.2], [11.6, -4.4], [-12.8, -9], [13, -9.4], [-13, -25], [-9.6, -26], [-6, -25.2], [-2.2, -26], [3, -25.4], [6.4, -26.2], [9.6, -25.2], [12.8, -22.4], [13.2, -14]]) {
    grave(b, x, z, k % 3, (((k * 7) % 5) - 2) * 0.07);
    if (k++ % 3 === 0) site.graves.push([x, map.height(x, z + 1), z + 1, 3]);
  }
  for (const [x, z, s] of [[-13.9, -14, 1.2], [14, -27.6, 1.05], [-13.6, -29.6, 1], [13.9, -1.4, 0.9]]) b.tree(x, z, 1, s);
  B.lamp(b, -3.4, -4.4, QUARTER); B.lamp(b, -12.4, -20.4, 0); B.lamp(b, 12.6, -18, Math.PI);
  put("gun", "scar", -9.4, 2 - PART / 2, Math.PI, 2300); put("gun", "dmr", -IN + PART / 2, -26.4, QUARTER, 2600); perk("hard", IN - PART / 2 - 0.42, -24.4, -QUARTER); put("gear", "medkit", 11.2, 2 - PART / 2, Math.PI, 400); crate(3, 5.6, -31, 0);
  put("bench", "bench", 5.6, -19.05, 0, 0, 0.3); b.hid(5.6, 0.3, -19.05, 2.1, 0.95, 0.85);
  site.graves.push([-20.4, map.height(-20.4, 27), 27, 1], [-34, map.height(-34, 16), 16, 1], [21, map.height(21, -20), -20, 2], [38, map.height(38, 23), 23, 2]);
  map.waves = site;
  map.spawns = Array.from({ length: 10 }, (_, i) => ({ x: ((i % 5) - 2) * 1.9, y: map.height(((i % 5) - 2) * 1.9, 21.2 + Math.floor(i / 5) * 1.6), z: 21.2 + Math.floor(i / 5) * 1.6, team: 0 }));
}
/** Takes away the doors made since `from`: the dead would only stand in front of them. */
function unhinge(map: GameMap, from: number) { map.boxes = map.boxes.filter((q) => q.door === undefined || q.door < from); map.doors.length = from; }
