import * as B from "./buildings";
import { GRID } from "./constants";
import { Builder, sampleGrid, type GameMap, type Grid, type MatId, type Spawn } from "./map";
import { MAPS, mapKey, type ArenaId } from "./maps";
import { fbm, lerp, makeRng, noise2, smoothstep } from "./rng";
import { buildWard, WARD_X, WARD_Z } from "./ward";
import { arch, broken, buildSite } from "./sites";

/**
 * The small maps for the modes with respawns. Each is a walled ground on a little island of its own, and both halves are the same
 * layout turned half a circle, so neither team has the better side.
 */
interface Arena {
  /** corners of the ground inside the wall, clockwise seen from above */
  edge: [number, number][];
  wall: { mat: MatId; tint: number; h: number };
  /** hills inside the wall, added to the level ground */
  hill?(x: number, z: number): number;
  /** level places on those hills for buildings on the west half and in the middle: [x, z, radius] */
  pads?: [number, number, number][];
  /** how paved the ground is, 0 to 1 */
  paved: number;
  /** built twice, the second time turned round */
  half(b: Builder): void;
  /** built once, in the middle */
  middle(b: Builder): void;
  /** meadows of tall grass on the west half: [x, z, radius]. They leave out whatever is built there. */
  grass?: [number, number, number][];
  /** places to start on the west half: [x, z, height above the ground]. The first `base` belong to the team on that side. */
  starts: [number, number, number?][];
  base: number;
  /** spots for Hold the zone */
  holds: [number, number][];
  /** built once and not alike on both halves, with its own outer wall and starts. Nothing above but `edge` and `paved` counts then. */
  whole?(b: Builder, map: GameMap): void;
}

/** Ground level of every arena. */
const LEVEL = 4.5;
const HALF_TURN = Math.PI;

/** Bookcase along local x, open on neither side. */
function books(b: Builder, x: number, z: number, y: number, len: number, yaw = 0, tall = 2.3) {
  const c = b.at(x, z, yaw), r = b.rng, spines = [0x7a3b32, 0x34506a, 0x6b7a4a, 0x8a6a2e, 0x4c3b52, 0xb9a98a];
  c.box(0, y, 0, len, tall, 0.62, "planks", 0x7d5c3e);
  c.box(0, y + tall, 0, len + 0.12, 0.08, 0.74, "planks", 0x684b32);
  for (const s of [-1, 1]) for (let h = 0.18; h < tall - 0.35; h += 0.54) for (let d = -len / 2 + 0.1; d < len / 2 - 0.3;) {
    const w = Math.min(r.range(0.6, 1.5), len / 2 - 0.1 - d);
    if (r.chance(0.88)) c.box(d + w / 2, y + h, s * 0.312, w - 0.04, r.range(0.3, 0.42), 0.04, "plaster", r.pick(spines), { solid: false });
    d += w;
  }
}
/** A railing that bullets pass, along local x. */
function rail(b: Builder, x: number, z: number, y: number, len: number, yaw = 0) {
  const c = b.at(x, z, yaw);
  c.box(0, y + 0.92, 0, len, 0.1, 0.14, "planks", 0x684b32, { solid: false });
  for (let i = 0, n = Math.max(1, Math.round(len / 0.55)); i <= n; i++) c.box((i / n - 0.5) * len, y, 0, 0.06, 0.92, 0.06, "planks", 0x7d5c3e, { solid: false });
  c.box(0, y, 0, len, 1.02, 0.12, "planks", 0xffffff, { vis: false, soft: true });
}
/** Market stall: a counter under a striped roof. */
function stall(b: Builder, x: number, z: number, yaw: number, tint: number) {
  const c = b.at(x, z, yaw);
  for (const sx of [-1.5, 1.5]) for (const sz of [-0.9, 0.9]) c.box(sx, -0.3, sz, 0.1, 2.6, 0.1, "planks", 0x8f7355);
  c.box(0, 0, -0.5, 2.9, 0.95, 0.8, "planks", 0xb09a7c);
  for (let i = 0; i < 5; i++) c.box(-1.36 + i * 0.68, 2.25, 0, 0.68, 0.1, 2.3, "plaster", i % 2 ? 0xe9e2d0 : tint, { soft: true });
}

const nothing = () => {};
const PLANS: Record<ArenaId, Arena> = {
  ward: { edge: [[-WARD_X, -WARD_Z], [WARD_X, -WARD_Z], [WARD_X, WARD_Z], [-WARD_X, WARD_Z]], wall: { mat: "brick", tint: 0, h: 0 }, paved: 0.55, half: nothing, middle: nothing, starts: [], base: 0, holds: [], whole: buildWard },
  depot: {
    edge: [[-40, -26], [27, -26], [40, -13], [40, 26], [-27, 26], [-40, 13]], wall: { mat: "corrugated", tint: 0x8d9a94, h: 4.6 }, paved: 1,
    middle(b) { B.hangar(b, 0x8fa0a6); for (const s of [-1, 1]) { b.loot(s * 3, 0.12, -s * 1.6); B.lamp(b, s * 14, s * 9.6); } },
    half(b) {
      // screens in front of the base
      B.container(b.at(-28, -16, Math.PI / 2), 0x3f6478); B.container(b.at(-28, -5, Math.PI / 2), 0xa85f3e); B.container(b.at(-28, 6, Math.PI / 2), 0x59724f);
      // the container side
      B.stack(b, -19, -14); B.container(b.at(-8, -13.4), 0xb08a3f); B.container(b.at(-6, -22), 0x6d7a68); B.truck(b, -16, -21.4, 0.1); B.crates(b.at(-12.4, -17.4)); B.barrier(b, 1.5, -18, Math.PI / 2); B.barrel(b, -3.4, -15.8); B.barrel(b, -2.8, -15.3);
      // the office side
      B.block(b.at(-14, 17.4), "concrete", 0xc9ccc6); B.sandbags(b, -20.6, 1, Math.PI / 2, 4); B.crates(b.at(-17.4, -5)); B.barrier(b, -4, 11, 0.2); B.crates(b.at(-22.6, 13, 0.4)); B.hedgehog(b, -24, -10); B.barrel(b, -35, -20);
      b.loot(-24.6, 0, 2); b.loot(-12, 0, -19.4); b.loot(-2, 0, -11); b.loot(-34, 0, -18);
    },
    starts: [[-32.5, -17], [-32.5, -14.5], [-32.5, -6.2], [-32.5, -3.6], [-32.5, 4.8], [-32.5, 7.4], [-23, -23], [-10, -24], [-6, 14], [-23, 21], [-13, -9.6], [-5, 9.6]], base: 6,
    holds: [[0, 0], [-10, -18], [10, 18], [-20, 6], [20, -6]],
  },
  ruins: {
    edge: [[-46, -12], [-30, -32], [4, -34], [30, -24], [46, 12], [30, 32], [-4, 34], [-30, 24]], wall: { mat: "stone", tint: 0x9c978a, h: 4.4 }, paved: 0,
    middle(b) { buildSite(b, "valley", "temple"); },
    half(b) {
      const t = 0xbab4a8;
      broken(b, -36, -13, -36, -3, 3, t); broken(b, -34, 3, -30, 12, 3, t); arch(b, -35.4, 0, Math.PI / 2, t);
      arch(b, -21, -2, Math.PI / 2, t); broken(b, -21, -14, -21, -5, 3.2, t); broken(b, -21, 2, -21, 9, 2.6, t);
      B.ruin(b.at(-20, 17, 0.2), 9, 6); B.ruin(b.at(-23, -21, 0.5), 8, 6); broken(b, -11, -23, 0, -25, 2.6, t); broken(b, -10, 20, -3, 24, 2.2, t);
      for (const [x, z, h] of [[-27, -9, 4.4], [-27, 6, 2.2], [-15, -18, 3.6], [-14, 13, 4.6], [-7, 28, 1.6], [-5, -29, 4.2]]) { b.box(x, -0.5, z, 0.9, h + 0.5, 0.9, "brick", t); b.box(x, -0.1, z, 1.3, 0.4, 1.3, "concrete", t); }
      b.box(-17, -0.2, -9, 2.6, 0.9, 0.9, "stone", t, { yaw: 0.5 }); b.box(-25, -0.2, 1, 2.2, 0.9, 0.8, "stone", t, { yaw: 1.3 }); b.rock(-31, -22, 1.8); b.rock(-15, 24, 1.5); b.rock(-28, -14, 1.1); b.rock(-14, 7, 1);
      b.tall(-25, -5, 3); b.tall(-26, 12, 3); b.tall(-8, -20, 3); b.tall(-12, 29, 2.6); b.tall(-32, -17, 2.4); for (const [x, z] of [[-18, 4], [-30, -26], [-37, 9], [-9, 25], [-2, -31]]) b.bush(x, z, 1.1);
      b.tree(-33, 17, 1, 1); b.tree(-15, -28, 1, 1.1); b.tree(-39, -17, 1, 0.9);
      b.loot(-24, 0, -8); b.loot(-14, 0, 17); b.loot(-7, 0, -27); b.loot(-29, 0, 15);
    },
    starts: [[-41, -11], [-41, -7], [-38.8, -5.4], [-43.6, -9], [-38.6, -18.4], [-39, -14.6], [-26, -27], [-9, -29.6], [-24, 22], [-8, 23.4], [-17, -13], [-26, 9]], base: 6,
    holds: [[0, -21], [0, 21], [-28, -3], [28, 3], [-15, 24], [15, -24]],
  },
  library: {
    edge: [[-26, -17], [26, -17], [26, 17], [-26, 17]], wall: { mat: "brick", tint: 0xd9c9b4, h: 8.4 }, paved: 0.6,
    middle(b) {
      const oak = 0x9a7650, G = 3.5, top = 8.4;
      b.box(0, -1, 0, 52, 1.06, 34, "planks", 0xb08d64);
      // tall windows above the gallery
      for (const [z, yaw] of [[-16.66, 0], [16.66, HALF_TURN]] as const) for (let x = -20; x <= 20; x += 8) { const q = b.at(x, z, yaw); q.box(0, 4.9, 0, 2.2, 2.7, 0.06, "metal", 0xb9d3dc, { solid: false }); for (const s of [-1.15, 0, 1.15]) q.box(s, 4.85, 0.04, 0.12, 2.8, 0.1, "planks", oak, { solid: false }); q.box(0, 6.2, 0.04, 2.3, 0.1, 0.1, "planks", oak, { solid: false }); }
      // the gallery, all the way round
      for (const s of [-1, 1]) {
        b.box(0, G - 0.25, s * 14.4, 52, 0.25, 5.2, "planks", oak); b.box(s * 23.7, G - 0.25, 0, 4.6, 0.25, 23.6, "planks", oak);
        rail(b, 0, s * 11.86, G, 42.4); rail(b, s * 21.4, 0, G, 15.4, Math.PI / 2);
        for (let x = -21; x <= 21; x += 7) b.box(x, 0, s * 11.9, 0.42, G - 0.25, 0.42, "planks", 0x7d5c3e);
        // the roof still covers the sides, and lets daylight in over the middle
        b.box(0, top, s * 12.6, 53, 0.4, 9.4, "planks", 0x8d7253); b.box(s * 21, top, 0, 11, 0.4, 16, "planks", 0x8d7253);
      }
      for (let x = -14; x <= 14; x += 7) b.box(x, top - 0.1, 0, 0.35, 0.5, 16.4, "planks", 0x684b32, { solid: false });
      // a statue in the middle hall
      b.box(0, 0.06, 0, 2.6, 0.7, 2.6, "stone", 0xc9c4ba); b.box(0, 0.76, 0, 1.5, 1.3, 1.5, "stone", 0xb8b2a6); b.box(0, 2.06, 0, 0.62, 1.7, 0.5, "stone", 0xd9d4c8); b.box(0, 3.76, 0, 0.42, 0.5, 0.42, "stone", 0xd9d4c8); b.box(0.5, 2.7, -0.3, 0.2, 0.9, 0.2, "stone", 0xd9d4c8, { yaw: 0.4 });
    },
    half(b) {
      const y = 0.06, G = 3.5;
      // cases across the middle hall, with gaps that never line up
      books(b, -5.4, -6.2, y, 7, Math.PI / 2); books(b, -5.4, 4, y, 4.4, Math.PI / 2); books(b, -10.8, 0, y, 6, Math.PI / 2); books(b, -10.8, -8.6, y, 4, Math.PI / 2); books(b, -10.8, 8.4, y, 4, Math.PI / 2);
      books(b, -16.4, -3.6, y, 4.4, Math.PI / 2, 1.5); books(b, -16.4, 4, y, 4.4, Math.PI / 2, 1.5);
      // under the gallery: along the wall, and out into the aisle
      for (const x of [-20, -12, -4]) { books(b, x, -16.3, y, 5, 0, 2.6); books(b, x, 16.3, y, 5, 0, 2.6); }
      books(b, -8, -14, y, 3, Math.PI / 2, 2.6); books(b, -15.6, 13.6, y, 3, Math.PI / 2, 2.6); books(b, -1.5, 14.2, y, 2.6, Math.PI / 2, 1.5);
      // stairs from the hall up to both ends
      for (const s of [-1, 1]) { b.slabStairs(-17.1, s * 9.6, -1, y, G - y, 1.7, "planks", 0x8d6d4a); b.box(-19.3, G, s * 8.6, 4.2, 1, 0.1, "planks", 0x684b32, { soft: true }); }
      // upstairs: reading desks and low cases as cover
      for (const x of [-17, -6]) { books(b, x, -14.6, G, 2.4, Math.PI / 2, 1.5); books(b, x + 5, 14.6, G, 2.4, Math.PI / 2, 1.5); }
      books(b, -23.8, 0, G, 3.4, 0, 1.5); for (const x of [-13, -2]) B.desk(b, x, 15.9, G, HALF_TURN); B.desk(b, -11, -15.9, G, 0);
      B.desk(b, -8, 0.4, y, Math.PI / 2); B.desk(b, -13.6, -6, y, 0); B.desk(b, -13.6, 6, y, HALF_TURN); B.rug(b, -8, 0, y, 3.4, 9, 0x7d3b32);
      b.loot(-24, G, -13); b.loot(-9, G, 13.4); b.loot(-8, y, 9.6); b.loot(-13.4, y, 14.4); b.loot(-3, y, -14.6); b.loot(-19.6, y, 0);
    },
    starts: [[-24.4, -9], [-24.4, -4.5], [-24.4, 0], [-24.4, 4.5], [-24.4, 9], [-22, -13], [-13, -10.4], [-7.8, 6.4], [-11.6, 14.4], [-4, -13.6], [-22, -14.6, 3.5], [-10, 13.6, 3.5], [-24, 6, 3.5]], base: 6,
    holds: [[0, 6], [0, -6], [-18, 0], [18, 0]],
  },
  town: {
    edge: [[-50, -30], [-15, -30], [-15, -36], [33, -36], [50, -20], [50, 30], [15, 30], [15, 36], [-33, 36], [-50, 20]], wall: { mat: "brick", tint: 0xcfc0ac, h: 4.4 }, paved: 0.55,
    middle(b) { B.well(b, 0, 0); for (const s of [-1, 1]) { b.lowWall(s * 5.6, 0, 5, Math.PI / 2); B.lamp(b, s * 7.6, s * 7); } },
    half(b) {
      B.block(b.at(-31, -21, HALF_TURN), "plaster", 0xe9ddc6); B.shop(b.at(-14.5, -20.6, HALF_TURN), 0xa8483a); B.tenement(b.at(-14, 20.6), 2, "brick", 0xe2d6c8); B.house(b.at(-33, 21, 0), 10, 7.4); B.house(b.at(-34, 1, -Math.PI / 2), 9, 7);
      stall(b, -9, -4, 0.2, 0xa8483a); stall(b, -4, 8.4, HALF_TURN + 0.1, 0x3f6478); B.car(b, -21, -7.6, 0.2, 0x6f6a48); B.truck(b, -19, 9, 0.12); B.crates(b.at(-24.6, 5)); B.crates(b.at(-12, 2.6, 0.3)); b.lowWall(-24.6, -2, 5, Math.PI / 2); b.lowWall(-15, -2.6, 4, 0.3);
      for (const z of [-15.8, -5.6, 6.4]) { b.box(-43.2, -0.4, z, 0.5, 3.4, 7, "brick", 0xcfc0ac); b.box(-43.2, 3, z, 0.7, 0.16, 7.2, "concrete", 0xb5b1a7); } B.sandbags(b, -28, -10.4, 0.1);
      // the yard behind the shop
      b.lowWall(-3.4, -29, 6, 0.1); B.crates(b.at(4, -21.4)); b.tree(-6.4, -32, 1, 0.9); b.bush(-9.6, -27.6); b.tree(-24, 31, 1, 1); b.bush(-41, 24); B.lamp(b, -23, 13); b.tree(-43.6, -25, 1, 0.9);
      b.loot(-20, 0, 1.6); b.loot(-6, 0, -26); b.loot(-44, 0, 14); b.loot(-8, 0, 11.6);
    },
    starts: [[-46.4, -17], [-46.4, -14.6], [-46.4, -6.8], [-46.4, -4.4], [-46.4, 5.2], [-46.4, 7.6], [-38, -14], [-22, -26.6], [-24, 26], [-10, 31], [-8, -30], [-26, 12]], base: 6,
    holds: [[0, 0], [0, -24.6], [0, 24.6], [-24, -1], [24, 1]],
  },
  range: {
    edge: [[-84, -10], [-70, -40], [-30, -52], [26, -46], [66, -40], [84, 10], [70, 40], [30, 52], [-26, 46], [-66, 40]], wall: { mat: "stone", tint: 0xd0a67c, h: 5 }, paved: 0,
    // slopes rise towards the wall and leave a hollow, with a low saddle across it
    hill: (x, z) => 7 * smoothstep(0.5, 0.92, Math.hypot(x / 84, z / 50)) + 2.2 * Math.exp(-((x / 9) ** 2)) * smoothstep(32, 8, Math.abs(z)) + (noise2(x * 0.06, z * 0.06, 31) + noise2(-x * 0.06, -z * 0.06, 31)) * 0.35,
    pads: [[0, 0, 7], [-66, -16, 9], [-34, 36, 4], [-46, -38, 4], [-60, 22, 7.5], [-6, -38, 7.5], [-36, -4, 4], [-24, 14, 5], [-22, -18, 6], [-45, -28, 6.5], [-9, 25, 6.5], [-42, 17, 5.5], [-54, 0, 3.5], [-19, 2, 3.5], [-70, 12, 4.5]],
    middle(b) { B.ruin(b, 11, 8); },
    half(b) {
      const on = (x: number, z: number, yaw = 0) => b.at(x, z, yaw).up(b.ground(x, z)), t = 0xdcc296;
      B.tower(on(-66, -16, HALF_TURN)); B.mudhouse(on(-45, -28), 8.5, 7); B.mudhouse(on(-9, 25, HALF_TURN), 9, 7); { const q = on(-42, 17, 0.5); B.ruin(q, 8, 6); } B.tower(on(-34, 36, Math.PI / 2)); B.hide(on(-46, -38, 0.6)); B.bunker(on(-60, 22, Math.PI / 2)); B.mudhouse(on(-6, -38), 10, 7.5);
      // down in the hollow
      { const q = on(-36, -4, 0.3); B.container(q, 0xb0683f); } { const q = on(-24, 14); B.truck(q, 0, 0, 0.5); } { const q = on(-22, -18, 0.4); B.ruin(q, 9, 6); } { const q = on(-46, 9); B.sandbags(q, 0, 0, 1.4, 4); } { const q = on(-12, 5); B.sandbags(q, 0, 0, 1.7, 4); }
      { const q = on(-54, 0, 1.2); B.container(q, 0x6d7a68); } { const q = on(-19, 2, 1.1); B.container(q, 0x8b6a4d); } { const q = on(-28, -42); B.car(q, 0, 0, 0.7, 0x8a7350); } { const q = on(-70, 12, 0.3); B.stack(q, 0, 0); }
      { const q = on(-26, 26, 0.4); B.sandbags(q, 0, 0, 0, 4); } { const q = on(-31, -13, 1.2); B.sandbags(q, 0, 0, 0, 4); } { const q = on(-60, -6); B.crates(q); } { const q = on(-34, 8, 0.6); B.crates(q); }
      // garden walls and what is left of others, so there is always something to run to
      for (const [x0, z0, x1, z1, h] of [[-16, 15, -8, 17, 2.2], [-33.5, 16, -32, 22, 2], [-36, -22, -30, -20, 2.4], [-53, -22, -52, -15, 2], [-50, 12, -50, 18, 2], [-4, -24, 3, -21, 2.4], [-10, -17, -4, -15, 2.2], [-74, -20, -73, -13, 2], [-28, 32, -20, 32, 2]] as const) broken(b.up(b.ground((x0 + x1) / 2, (z0 + z1) / 2)), x0, z0, x1, z1, h, t);
      const low = b.up(b.ground(-14, -8)); broken(low, -14, -10, -10, -4, 2, t); const far = b.up(b.ground(-44, -16)); broken(far, -47, -16, -41, -19, 2.2, t);
      for (const [x, z, s] of [[-52, -8, 1.8], [-30, 24, 2.2], [-32, -28, 2], [-70, 2, 1.7], [-14, -27, 1.5], [-54, 34, 1.9], [-74, -28, 1.6], [-28, 5, 1.2], [-58, -28, 1.5]]) b.rock(x, z, s);
      // standing stones, taller than a man
      for (const [x, z, s] of [[-41, 2, 2.2], [-28, -2, 2], [-14, -1.5, 1.9], [-24, 7, 1.9], [-49, -8, 2.1], [-20, 20, 2.1], [-37, -14, 2], [-5, 11, 1.9], [-63, 8, 2.2], [-38, -40, 1.9], [-70, -24, 2], [-52, 40, 2]]) b.rock(x, z, s, 1.35);
      for (const [x, z] of [[-48, 26], [-20, -34], [-62, -34], [-25, -26], [-2, 17], [-40, -10], [-57, 12], [-15, 36]]) b.tree(x, z, 2, 1);
      for (const [x, z, s] of [[-30, 10, 0.8], [-47, 3, 0.85], [-14, -21, 0.8], [-66, -4, 0.8], [-34, 28, 0.85], [-54, -33, 0.8]]) b.tree(x, z, 1, s);
      for (const [x, z] of [[-38, 12], [-32, -9], [-56, 4], [-16, 23], [-66, 28], [-44, -4], [-33, 3], [-18, -2], [-17, 9], [-9, -12], [-50, -12], [-62, -22], [-37, 24], [-30, -31], [-13, -31], [-72, -8], [-46, 34], [-25, 20], [-58, -2], [-8, 6]]) b.bush(x, z, 1.4);
      for (const [x, z] of [[-40, -8], [-18, 12], [-52, 28], [-28, -20], [-8, -30], [-52, 5], [-22, 28]]) b.loot(x, b.ground(x, z), z);
    },
    grass: [[-28, 3, 7], [-44, -1, 6.5], [-12, 10, 6], [-35, -15, 5], [-60, -9, 6], [-24, 22, 6.5], [-54, 29, 6], [-68, 2, 5.5], [-54, -30, 6], [-17, -28, 5.5], [-74, -24, 5], [-3, 19, 5]],
    starts: [[-76, -14], [-74, 4], [-70, -30], [-62, 32], [-52, -40], [-40, 28], [-18, -42], [-20, 38], [-54, -14], [-30, -36], [-30, 18], [-36, 6]], base: 6,
    holds: [[0, 0], [-34, 6], [34, -6], [-24, 22], [24, -22]],
  },
};

/** Distance inside the wall, negative outside. */
export function insideOf(edge: [number, number][], x: number, z: number) {
  let near = Infinity, inside = false;
  for (let i = 0, j = edge.length - 1; i < edge.length; j = i++) {
    const [ax, az] = edge[j], [bx, bz] = edge[i], ex = bx - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    near = Math.min(near, Math.hypot(x - ax - ex * t, z - az - ez * t));
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) inside = !inside;
  }
  return inside ? near : -near;
}
export const edgeOf = (id: ArenaId) => PLANS[id].edge;

export function* arenaSteps(id: ArenaId): Generator<number, GameMap> {
  const plan = PLANS[id], info = MAPS[id], { seed, radius } = info, { span, n: N } = GRID.A, grid: Grid = { span, half: span / 2, n: N, cell: span / (N - 1) };
  const heights = new Float32Array(N * N), road = new Float32Array(N * N), pad = new Float32Array(N * N), forest = new Float32Array(N * N), dusty = id === "range";
  const land = new Float32Array(N * N);
  const ground = (x: number, z: number) => {
    let h = plan.hill?.(x, z) ?? 0;
    for (const [px, pz, r] of plan.pads ?? []) for (const s of [1, -1]) { const d = Math.hypot(x - px * s, z - pz * s); if (d < r + 5) h = lerp(h, plan.hill!(px * s, pz * s), smoothstep(r + 5, r, d)); }
    return h;
  };
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    const x = ix * grid.cell - grid.half, z = iz * grid.cell - grid.half, k = iz * N + ix, d = insideOf(plan.edge, x, z), hill = ground(x, z);
    // Outside the wall the ground runs down to a shore of its own shape.
    const coast = 26 + noise2(x * 0.022, z * 0.022, seed) * 13 + noise2(x * 0.07, z * 0.07, seed + 1) * 4, out = smoothstep(4, coast, -d), wild = d < -5 ? fbm(x * 0.05, z * 0.05, seed + 2, 3) * 2.2 * smoothstep(5, 16, -d) : 0;
    heights[k] = lerp(LEVEL + hill + wild, -7, out * out * (3 - 2 * out)); land[k] = d;
    const worn = noise2(x * 0.09, z * 0.09, seed + 4) * 0.35;
    road[k] = d > -2 ? Math.min(1, Math.max(0, plan.paved === 1 ? 1 : plan.paved ? plan.paved + worn : 0)) : 0;
    pad[k] = d > -2 && !dusty ? 1 : 0;
    forest[k] = d < -4 ? smoothstep(-0.1, 0.3, noise2(x * 0.03, z * 0.03, seed + 3)) : 0;
  }
  yield 0.3;
  const map: GameMap = {
    id, size: "A", key: mapKey(id, "A"), grid, lift: 1, radius, top: 0, heights, road, pad, forest, boxes: [], cyls: [], gables: [], props: [], trees: [], rocks: [], bushes: [], tall: [],
    pois: [{ name: info.name, x: 0, z: 0, r: info.places[0][3] }], sites: [], roads: [], trails: [], bridges: [], lootSpots: [], doors: [], ladders: [], parks: [], spawns: [], holds: [],
    height: (x, z) => sampleGrid(grid, heights, x, z),
  };
  const rng = makeRng(seed), b = new Builder(map, rng, 0, LEVEL, 0, 0), centre = dusty ? b.up(map.height(0, 0) - LEVEL) : b;
  plan.whole?.(b, map);
  plan.middle(centre);
  yield 0.5;
  // The same random numbers for both halves, so both really are alike.
  for (const yaw of [0, HALF_TURN]) plan.half(new Builder(map, makeRng(seed + 1), 0, LEVEL, 0, yaw));
  if (plan.grass) {
    // Grass comes last: it only grows where nothing stands.
    const free = (x: number, y: number, z: number) => insideOf(plan.edge, x, z) > 0.8 && !map.cyls.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.2)
      && !map.boxes.some((q) => { const dx = x - q.x, dz = z - q.z; return q.y - q.hy < y + 0.9 && q.y + q.hy > y - 0.3 && Math.abs(dx * q.c - dz * q.s) < q.hx + 0.5 && Math.abs(dx * q.s + dz * q.c) < q.hz + 0.5; });
    for (const yaw of [0, HALF_TURN]) { const q = new Builder(map, makeRng(seed + 2), 0, LEVEL, 0, yaw); for (const [x, z, r] of plan.grass) q.tall(x, z, r, 0.75); }
    map.tall = map.tall.filter((t) => free(t.x, t.y, t.z));
  }
  yield 0.7;

  // The wall: solid to well above anything that can be climbed, though only its lower part is drawn.
  const { mat, tint, h } = plan.wall, n = plan.edge.length;
  if (!plan.whole) for (let i = 0; i < n; i++) {
    const [ax, az] = plan.edge[i], [bx, bz] = plan.edge[(i + 1) % n], len = Math.hypot(bx - ax, bz - az), parts = Math.max(1, Math.round(len / 8)), yaw = Math.atan2(-(bz - az), bx - ax), l = len / parts;
    for (let k = 0; k < parts; k++) {
      const t = (k + 0.5) / parts, x = lerp(ax, bx, t), z = lerp(az, bz, t), y = map.height(x, z) - LEVEL;
      // pushed outwards by half its depth, so the ground inside keeps its size
      const q = b.at(x, z, yaw), s = insideOf(plan.edge, x + Math.sin(yaw), z + Math.cos(yaw)) > 0 ? -1 : 1;
      q.box(0, y - 2, s * 0.3, l + (k === 0 || k === parts - 1 ? 0.5 : 0), h + 2, 0.6, mat, tint); q.box(0, y + h, s * 0.3, l + 0.1, 0.22, 0.86, "concrete", 0xb5b1a7, { solid: false });
      q.hid(0, y + h, s * 0.3, l + 0.6, 26 - h, 0.6);
      if (id !== "library") q.box(-l / 2, y - 2, s * 0.3 - s * 0.36, 0.5, h + 2.1, 0.3, mat === "stone" ? "stone" : "concrete", 0xa5a196, { solid: false });
    }
  }
  // Trees and stones on the shore outside, to look at.
  for (let i = 0, trees = 0; i < 900 && trees < 60; i++) {
    const a = rng.next() * Math.PI * 2, r = rng.range(radius * 0.5, radius + 34), x = Math.cos(a) * r, z = Math.sin(a) * r, d = insideOf(plan.edge, x, z), y = map.height(x, z);
    if (d > -5 || y < 2 || map.waves?.breaches.some((q) => Math.hypot(q.x - q.nx * 5 - x, q.z - q.nz * 5 - z) < 5) || map.trees.some((q) => Math.hypot(q.x - x, q.z - z) < 3.4)) continue;
    if (rng.chance(0.16)) b.rock(x, z, rng.range(0.9, 2.4)); else if (rng.chance(dusty ? 0.35 : 1)) b.tree(x, z, dusty ? 2 : rng.chance(0.4) ? 0 : 1, rng.range(0.85, 1.3));
    trees++;
  }
  if (!plan.whole) for (const side of [0, 1] as const) plan.starts.forEach(([x, z, up], i) => {
    const s = side ? -1 : 1, px = x * s, pz = z * s, spawn: Spawn = { x: px, y: map.height(px, pz) + (up ?? 0) + (id === "library" ? 0.06 : 0), z: pz, team: i < plan.base ? side : -1 };
    map.spawns!.push(spawn);
  });
  map.holds = plan.holds.map(([x, z]) => [x, map.height(x, z), z]);
  yield 0.9;
  return map;
}
