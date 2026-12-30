import { arenaSteps } from "./arenas";
import * as B from "./buildings";
import { GRID } from "./constants";
import { Builder, sampleGrid, type GameMap, type Grid, type TreeKind } from "./map";
import { joinIsle } from "./isle";
import { LANDMARKS, type LandmarkId } from "./landmarks";
import { ISLE_SHIFT, MAPS, grandLayout, isleLayout, layoutOf, mapKey, type Isle, type Layout, type ArenaId, type MapId, type MapSize, type RoyaleId } from "./maps";
import { World, rayBox } from "./physics";
import { buildSite, siteAt, sitePit, siteRadius, type SiteKind } from "./sites";
import { fbm, lerp, makeRng, noise2, smoothstep, type Rng } from "./rng";

type Build = (b: Builder, r: Rng) => void;
interface Recipe {
  /** untouched ground height; rivers are cut into it afterwards */
  raw(x: number, z: number, seed: number, big: boolean): number;
  /** one per place, in the order of MapInfo.places */
  builds: Build[];
  /** everything outside the named places */
  /** `gone` gives the builder to use instead where something else stands */
  extra?(b: Builder, r: Rng, lay: Layout, gone: (x: number, z: number) => Builder | null): void;
  /** lowest level for pads and for roads */
  padMin: number;
  roadMin: number;
  roadWidth?: number;
  rocks: number;
  trees: number;
  /** chance of a tree outside the forest, and how strongly forest gathers them */
  spread: [number, number];
  tree(y: number, n: number): TreeKind;
  bushes: number;
  /** patches of tall grass, their radius range, and clumps per square metre */
  tall: [number, number, number, number];
  minY: number;
  treeLine?: number;
}

const bump = (x: number, z: number, bx: number, bz: number, amp: number, s: number) => amp * Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / (s * s));
/** Where Green Valley's river runs at a given z. */
const river = (z: number) => Math.sin(z * 0.012) * 34;
const BLOCK = 46;
/** Bridges on a map with a river. */
const BRIDGES = 2;
/** On the large map the city ends this far from its centre, and only every fourth street goes on. */
const CITY = 410;
const MAX_SPOTS: Record<"S" | "L", number> = { S: 360, L: 680 };

const island: Recipe = {
  raw(x, z, seed) {
    let h = 5.5 + fbm(x * 0.0085, z * 0.0085, seed, 5) * 15;
    h += bump(x, z, 28, -165, 26, 52) + bump(x, z, 202, 25, 24, 48) + bump(x, z, -205, -8, 26, 50) + bump(x, z, -58, 128, 15, 34) + bump(x, z, 70, 40, 9, 34) + bump(x, z, -60, -150, 16, 40);
    return Math.max(h, 2.2 + noise2(x * 0.03, z * 0.03, seed + 9) * 0.6);
  },
  builds: [B.fort, B.village, B.hamlet, B.farm, B.garrison, B.radar, B.landing, (b) => B.town(b), B.camp, (b) => B.town(b, [["brick", 0xe2d6c8], ["plaster", 0xdcc9b0]]), B.village, B.port, B.hamlet],
  padMin: 3.2, roadMin: 2.4, rocks: 190, trees: 1150, spread: [0.025, 0.9], bushes: 560, tall: [40, 4, 8, 0.7], minY: 2.3,
  tree: (y, n) => (n + y * 0.018 > 0.12 ? 0 : 1),
};

const valley: Recipe = {
  raw(x, z, seed) {
    const d = Math.abs(x - river(z)), R = Math.hypot(x, z);
    let h = 4.4 + fbm(x * 0.009, z * 0.009, seed, 5) * 11 * smoothstep(8, 60, d) + smoothstep(34, 200, d) * 25;
    h += bump(x, z, -120, -110, 9, 46) + bump(x, z, -150, 60, 12, 50) + bump(x, z, 170, 60, 12, 46);
    return lerp(Math.max(h, 1.7), -1.3, smoothstep(17, 8, d + noise2(x * 0.06, z * 0.06, seed + 3) * 2.5));
  },
  builds: [
    (b) => {
      B.village(b); B.shop(b.at(-32, -30, 2.4), 0x6b7f52);
    },
    (b) => {
      // the mill itself, on the east bank
      B.tenement(b.at(6, 4, Math.PI / 2), 2, "brick", 0xe2d6c8); B.house(b.at(12, -20, 0.4), 9, 7); B.house(b.at(17, 18, 2.8), 9.5, 7); B.shed(b.at(-4, 24, 0.2));
      B.logs(b, 14, 3, 1.5); B.truck(b, 0, -14, 0.9); B.well(b, 18, -4); b.fence(22, -12, 24, 10); b.fence(4, -27, 20, -28);
      b.tall(20, -26, 5); b.tall(-9, 13, 4); B.sandbags(b, -9, -6, 1.5); B.crates(b.at(-6, -22)); b.lowWall(3, -9, 6, 0.1); b.tree(11, 10, 1, 1.1); b.bush(10, -9); b.bush(-2, 16);
    },
    (b) => { B.farm(b); B.shed(b.at(-2, 24, -0.2), 11, 6); },
    (b) => {
      B.chapel(b.at(2, 0, 0.3)); B.house(b.at(-15, 14, 1.2), 9, 7); B.ruin(b.at(14, -15, 0.5), 9, 7);
      // churchyard
      for (let i = 0; i < 9; i++) b.box(-14 + (i % 3) * 2.6, -0.2, -17 + Math.floor(i / 3) * 3, 0.8, 1.2, 0.18, "concrete", 0xb5b2a8, { yaw: b.rng.range(-0.15, 0.15) });
      b.lowWall(-11, -21, 12, 0, "brick", 0xbab4a8); b.lowWall(-18, -14, 11, Math.PI / 2, "brick", 0xbab4a8); b.lowWall(8, 17, 9, 0.2, "brick", 0xbab4a8);
      b.tree(-4, -14, 0, 1.1); b.tree(18, 8, 1, 1.2); b.tall(16, 14, 4.5); b.tall(-20, 2, 3.5); b.bush(-6, 15); b.bush(9, -9);
    },
    (b) => {
      B.hangar(b.at(-4, -8, 0.1), 0x8c6b4a, true); B.shed(b.at(16, 14, 1.4), 12, 6); B.shed(b.at(-14, 15, 0.1), 12, 6); B.house(b.at(20, -15, 0.2), 9, 7);
      for (const [x, z, y] of [[2, 10, 0.2], [2, 14, 0.25], [-1, 22, 1.4], [-22, -16, 0.4], [10, 22, 0.8], [-24, 4, 1.5]]) B.logs(b, x, z, y);
      B.truck(b, 7, 6, 2.2); B.truck(b, 16, 0, 0.4); B.crates(b.at(-20, -2)); b.fence(-27, -10, -26, 10); b.fence(-20, 24, 0, 27); b.tall(-20, -24, 4); b.tall(24, 4, 4);
    },
    (b) => {
      B.house(b.at(20, -14, 0.6), 9, 7); B.shed(b.at(-18, -16, 0.5)); B.ruin(b.at(16, 18, 0.9), 9, 7);
      for (const [x, z, r] of [[0, 0, 10], [-18, 6, 8], [6, 22, 7], [-8, -22, 7], [20, 4, 6]]) b.tall(x, z, r, 0.72);
      for (const [x, z] of [[-6, 12], [10, -6], [-14, -4], [2, -14], [-22, 18]]) { b.prop("hay", x, 0, z, b.rng.range(0, 3)); b.cyl(x, 0, z, 0.85, 1.35); }
      b.fence(-28, -8, -24, 16); b.fence(-14, 26, 4, 30); b.fence(6, -26, 14, -24); b.rock(-10, 14, 1.6); b.rock(11, 10, 1.3); b.tree(-2, 6, 1, 1.3); b.tree(12, -16, 1, 1.1);
    },
    (b) => {
      B.house(b.at(17, -10, 0.2), 9, 7); B.bunker(b.at(16, 13, 2.6)); B.barracks(b.at(-19, -4, Math.PI / 2)); B.tent(b.at(-17, 14, 0.3));
      B.sandbags(b, 9, 2, 1.5); B.sandbags(b, -10, 4, 1.6); B.truck(b, 20, 2, 1.2); b.tall(10, -20, 4); b.tall(-12, 20, 3.5); b.fence(12, 21, 22, 17); b.bush(8, -12); B.crates(b.at(-11, -12));
    },
    (b) => B.town(b, [["brick", 0xe2d6c8], ["plaster", 0xe9ddc6]]),
    B.camp, B.hamlet, B.farm, (b) => B.town(b), B.garrison, (b) => B.town(b, [["plaster", 0xd2d6cf], ["brick", 0xe0cfc4]]),
  ],
  padMin: 2.6, roadMin: 1.9, rocks: 150, trees: 1350, spread: [0.02, 1], bushes: 640, tall: [74, 5, 10, 0.7], minY: 1.8,
  tree: (y, n) => (n + y * 0.012 > 0.22 ? 0 : 1),
};

const palms = (b: Builder, list: [number, number][]) => { for (const [x, z] of list) b.tree(x, z, 2, b.rng.range(0.85, 1.2)); };
const desert: Recipe = {
  raw(x, z, seed) {
    const dune = 1 - Math.abs(noise2(x * 0.011 + z * 0.004, z * 0.016, seed + 2)), m = noise2(x * 0.0115, z * 0.0115, seed + 3) + noise2(x * 0.05, z * 0.05, seed + 4) * 0.12;
    const h = 5 + dune * dune * 6 + fbm(x * 0.012, z * 0.012, seed, 4) * 5 + smoothstep(0.34, 0.52, m) * 11 + smoothstep(0.55, 0.66, m) * 7;
    return Math.max(3, h);
  },
  builds: [
    (b) => {
      const spots: [number, number, number, number, number][] = [[-26, -24, 0.05, 9, 7], [-8, -30, -0.1, 10, 7.5], [14, -27, 0.1, 9, 7], [32, -16, 1.5, 9.5, 7], [-34, -4, 1.65, 9, 7], [33, 7, 1.6, 9, 7], [-30, 17, 3.2, 10, 7.5], [-9, 31, 3.1, 9, 7], [12, 30, 3.05, 10, 7.5], [28, 25, 2.5, 9, 7]];
      for (const [x, z, y, w, d] of spots) B.mudhouse(b.at(x, z, y), w, d);
      B.tenement(b.at(-8, -8, 0.1), 2, "plaster", 0xe6cda2); B.shop(b.at(13, -8, 0.05), 0x9c5a3a);
      // market stalls round the well
      B.well(b, 2, 9); B.circle(5, 9, (x, z, a, i) => { const s = b.at(x + 2, z + 11, -a); for (const p of [-1.2, 1.2]) for (const q of [-0.8, 0.8]) s.box(p, 0, q, 0.08, 2.2, 0.08, "planks", 0x8f7355, { soft: true }); s.box(0, 2.2, 0, 2.9, 0.05, 2.1, "plaster", [0xa8483a, 0x4b7480, 0xc09a4a, 0x6b7f52, 0xb06a3a][i], { soft: true }); B.counter(s, 0, -0.5, 0, 2.3); });
      b.lowWall(-19, 4, 8, 1.5, "plaster", 0xdfc094); b.lowWall(18, 16, 7, 0.5, "plaster", 0xdfc094); b.lowWall(22, -28, 5, 0.1, "plaster", 0xdfc094); B.car(b, -18, -17, 0.9, 0xb3a489); B.truck(b, 22, -1, 1.4);
      palms(b, [[-16, 12], [5, -18], [20, 10], [-4, 20], [-38, 10], [38, -5], [0, 40]]);
    },
    (b) => {
      B.perimeter(b, 33, 27, { n: null, s: -8, e: 4, w: -6 });
      B.hangar(b.at(-14, -14), 0xb59a72, true); B.hangar(b.at(15, 13), 0xa8a493, true); B.barracks(b.at(18, -16)); B.tower(b.at(28, -22)); B.tower(b.at(-26, 21, Math.PI));
      B.truck(b, -8, 4, 0.2); B.truck(b, 0, -4, 1.7); B.container(b.at(-20, 7), 0xa85f3e); B.container(b.at(-20, 9.8), 0x59724f); B.container(b.at(-12, 18, 0.5), 0x3f6478); B.crates(b.at(2, -20)); B.sandbags(b, -8, 23, 0); B.sandbags(b, 27, 2, 1.57); B.tank(b, -27, -4, 1.4);
      for (const [x, z] of [[3, 3], [3.8, 3.3], [-28, 14]]) B.barrel(b, x, z);
    },
    (b) => {
      // old fort: broken walls, corner towers, sunken court
      const t = 0xdcc296;
      const q = b.at(0, 0, Math.PI / 4);
      B.circle(4, 27, (x, z, a) => { const k = q.at(x, z, -a); k.box(0, -1, 0, 6, 6.5, 6, "brick", t); k.box(0, 5.5, 2.8, 6, 0.9, 0.4, "brick", t); k.box(0, 5.5, -2.8, 6, 0.9, 0.4, "brick", t); k.box(2.8, 5.5, 0, 0.4, 0.9, 5.2, "brick", t); k.slabStairs(-9.5, 0, 1, -0.4, 5.9, 1.3, "brick", t); k.loot(0, 5.5, 0); });
      B.ruin(b.at(0, 0, 0.3), 13, 10); B.ruin(b.at(-17, 0, 1.57), 9, 7); B.ruin(b.at(17, 1, 1.57), 10, 7); B.ruin(b.at(-1, 13.5, 0.1), 8, 6); B.mudhouse(b.at(0, -14.5, 0.1), 9, 7); B.bunker(b.at(0, 26, Math.PI)); B.tent(b.at(1, -26, 0)); b.rock(29, 5, 2.6); b.rock(-28, 5, 2.2); b.rock(-10, -9, 1.6); palms(b, [[-26, -10], [26, -4]]);
    },
    (b) => {
      b.box(0, -0.5, 0, 82, 0.58, 13, "concrete", 0xb9ae98);
      for (let x = -36; x <= 36; x += 8) b.box(x, 0.07, 0, 4, 0.02, 0.5, "plaster", 0xf2efe4, { solid: false });
      B.hangar(b.at(-20, -22, 0), 0xb4ab93); B.hangar(b.at(12, -22, 0), 0x9c8a66, true); B.barracks(b.at(-20, 20)); B.barracks(b.at(2, 21)); B.tower(b.at(24, 20)); B.bunker(b.at(33, -14, 1.2));
      for (const [x, z, y] of [[-10, 9.5, 0], [12, 10, 0.2], [30, 9, -0.3], [-32, -10, 0.4], [30, 1.5, 1.57], [-29, 1, 1.4]]) B.sandbags(b, x, z, y);
      B.truck(b, -6, -3, 0.1); B.truck(b, 14, 3, 2.9); B.tank(b, -38, 12, 0.3); B.container(b.at(4, 4.6, 0.1), 0x59724f); B.container(b.at(-20, 3.6, 0.6), 0xa85f3e); B.crates(b.at(24, -4)); B.crates(b.at(-12, 1.8)); B.tent(b.at(30, 26, 0.2)); b.loot(0, 0.08, 0); b.loot(20, 0.08, 1); b.loot(-34, 0, 14);
    },
    (b) => {
      B.shop(b.at(-10, -13, 0.1), 0xa8483a); B.mudhouse(b.at(14, -14, -0.2), 9, 7); B.shed(b.at(-15, 12, 0.1)); B.mudhouse(b.at(12, 17, 2.9), 9, 7);
      // pump canopy
      for (const [x, z] of [[-4, -2], [4, -2], [-4, 3], [4, 3]]) b.box(x, -0.4, z, 0.35, 4, 0.35, "concrete", 0xd8d2c2); b.box(0, 3.6, 0.5, 11, 0.4, 7.5, "metal", 0xb5bbb4); b.box(0, 3.55, -3.3, 11, 0.55, 0.1, "metal", 0xa8483a, { solid: false });
      for (const x of [-1.8, 1.8]) b.box(x, 0, 0.5, 0.7, 1.6, 0.5, "metal", 0xb5534a);
      b.prop("silo", 21, 0, 2); b.cyl(21, 0, 2, 2.4, 9.5); B.car(b, -2, -5, 1.5, 0x4b6478); B.car(b, 4, 6.4, 0.2, 0x8a7a4e); B.truck(b, -18, 0, 1.5); B.container(b.at(6, 24, 0.1), 0x8b4d3b); B.sandbags(b, 0, 12, 0.1); palms(b, [[-22, -8], [20, 12], [0, -22]]); b.loot(0, 0, 2.6);
    },
    (b) => {
      // a pass between boulders, with a checkpoint in it
      for (const [x, z, s, t] of [[-15, -6, 4.6, 1.3], [-17, 6, 3.8, 1.1], [15, -9, 4.4, 1.4], [18, 3, 3.6, 1.2], [13, 16, 3.2, 1], [-11, 18, 3, 1], [-9, -19, 2.8, 1], [6, -21, 2.4, 1], [3, 14, 1.6, 0.8], [-5, -9, 1.4, 0.8], [8, 7, 1.3, 0.9]]) b.rock(x, z, s, t);
      B.bunker(b.at(-1, 23, Math.PI)); B.tent(b.at(6, -9, 0.4)); B.sandbags(b, -4, 2, 0.1); B.sandbags(b, 6, 1, -0.2); B.barrier(b, 1, 6, 0); B.truck(b, -6, 9, 0.7); B.crates(b.at(9, 1)); B.mudhouse(b.at(-22, -17, 0.6), 8.5, 7); B.tower(b.at(22, 17)); b.loot(0, 0, -2); b.loot(-8, 0, 12); palms(b, [[0, -16], [11, 24]]);
    },
    B.camp,
    (b) => {
      for (const [x, z, y, w, d] of [[-18, -16, 0.1, 9, 7], [2, -20, -0.05, 10, 7.5], [20, -12, 1.5, 9, 7], [-21, 6, 1.6, 9.5, 7], [-6, 21, 3.1, 10, 7.5]]) B.mudhouse(b.at(x, z, y), w, d);
      B.block(b.at(15, 14, Math.PI), "concrete", 0xe0c9a0); B.shop(b.at(-1, 2, 0.1), 0x9c5a3a); B.well(b, 10, 0); B.truck(b, -10, -5, 0.7); B.car(b, 10, -7, 1.1, 0xb3a489);
      b.lowWall(-10, 12, 6, 0.4, "plaster", 0xdfc094); B.crates(b.at(24, 2)); palms(b, [[-12, 0], [8, 8], [26, 8]]); b.park(4, 10, 0.3); b.park(-10, -26, 1.5); b.loot(6, 0, -4); b.loot(-14, 0, 12);
    },
    (b) => {
      B.hangar(b.at(-13, -12), 0xb4ab93, true); B.block(b.at(15, -13, Math.PI), "concrete", 0xe0c9a0); B.shed(b.at(-14, 14, 0.05), 12, 6); B.mudhouse(b.at(14, 15, 3), 9, 7);
      // evaporation ponds and heaps of salt
      for (const [x, z] of [[0, 2], [0, 12]]) { b.box(x, -0.2, z, 10, 0.3, 7, "plaster", 0xf2efe4); for (const s of [-1, 1]) b.lowWall(x, z + s * 3.8, 10, 0, "plaster", 0xdfc094); }
      B.truck(b, 4, -10, 1.4); B.crates(b.at(24, 0)); B.barrel(b, -4, -20); palms(b, [[-26, 2], [24, 24]]); b.park(22, -2, 0); b.park(4, 22, 1.5);
    },
    (b) => {
      for (const [x, z, y, w, d] of [[-17, -14, 0.1, 9, 7], [4, -19, -0.05, 10, 7.5], [20, -4, 1.5, 9, 7], [-20, 8, 1.6, 9.5, 7], [2, 20, 3.1, 10, 7.5]]) B.mudhouse(b.at(x, z, y), w, d);
      B.well(b, 0, 0); B.shop(b.at(17, 14, -1.5), 0x4b7480); B.car(b, 8, -8, 0.4, 0xb3a489); b.lowWall(-8, 9, 6, 0.4, "plaster", 0xdfc094); b.tall(-6, 3, 3.5); b.tall(9, 6, 3);
      palms(b, [[-5, -5], [5, -4], [6, 6], [-6, 6], [-26, -4], [26, 6]]); b.park(-8, -4, 0.3); b.park(12, 24, 1.5);
    },
    (b) => { B.port(b); for (const [x, z] of [[-24, -2], [-25, 8], [25, 9]]) { b.prop("silo", x, 0, z); b.cyl(x, 0, z, 2.4, 9.5); } },
    (b) => {
      for (const [x, z, y] of [[-12, -12, 0.3], [0, -17, 0.1], [13, -11, -0.4]]) B.tent(b.at(x, z, y)); B.mudhouse(b.at(-16, 8, 1.6), 10, 7.5); B.mudhouse(b.at(14, 11, 3), 9, 7); B.shed(b.at(0, 18, 0.05)); B.well(b, 0, 0);
      B.truck(b, 8, -2, 0.8); B.crates(b.at(-7, -3)); palms(b, [[-5, 6], [6, 6], [-20, -3], [22, 0]]); b.park(4, 8, 1.4); b.park(20, -18, 0.2);
    },
  ],
  padMin: 4, roadMin: 3.4, rocks: 300, trees: 330, spread: [0.12, 0.6], bushes: 460, tall: [75, 4, 7, 0.5], minY: 2,
  tree: () => 2,
};

const PLASTER = [0xe6ddcb, 0xd2d6cf, 0xdcc9b0, 0xc9d0d4], BRICK = [0xffffff, 0xe0cfc4, 0xcdbdb4];
const facade = (r: Rng): ["brick" | "plaster" | "concrete", number] => { const k = r.int(3); return k === 0 ? ["brick", r.pick(BRICK)] : k === 1 ? ["plaster", r.pick(PLASTER)] : ["concrete", 0xd8d6cb]; };
const CARS = [0x7d3b32, 0x3d5566, 0x8a8474, 0x4f5b46, 0xa38b4c, 0x9ba0a0];
/** Two flats facing each other across a yard, with planks laid between the roofs. */
const flats = (b: Builder, n: number, r: Rng) => {
  B.tenement(b.at(0, -9.5), n, ...facade(r)); B.tenement(b.at(0, 9.5, Math.PI), n, ...facade(r));
  const top = 0.3 + n * 3.2, x = r.pick([-5, 5]);
  b.box(x, top + 0.86, 0, 1.3, 0.1, 11, "planks", 0xb59a72); for (const s of [-1, 1]) { b.box(x, top, s * 5.55, 1.3, 0.5, 0.7, "planks", 0xa98b62); }
  B.car(b, -11, 0, 1.5, r.pick(CARS)); b.lowWall(12, 0, 7, Math.PI / 2); b.bush(3, 0); b.loot(0, 0, 0);
};
const cityBlock = (b: Builder, r: Rng, k: number) => {
  if (k === 0) flats(b, 2 + r.int(3), r);
  else if (k === 1) { B.sealed(b.at(-6, -4), 17, 19, r.range(20, 34), ...facade(r)); B.shop(b.at(11, 10, -Math.PI / 2), r.pick([0xa8483a, 0x3f6478, 0x6b7f52])); B.car(b, -8, 11, 0.1, r.pick(CARS)); B.barrier(b, 9, -8, 1.2); B.crates(b.at(8, -14)); }
  else if (k === 2) {
    // overgrown park
    for (const [x, z] of [[-11, -10], [10, -12], [-10, 11], [12, 9], [0, 13], [3, -5]]) b.tree(x, z, 1, r.range(0.9, 1.25));
    b.tall(-5, -8, 5); b.tall(8, 3, 5); b.tall(-7, 6, 4); for (const [x, z] of [[-14, 0], [14, -3], [2, 5], [-2, -14]]) b.bush(x, z, 1.15);
    b.lowWall(0, -17, 14, 0, "brick"); b.lowWall(-17, 4, 12, Math.PI / 2, "brick"); b.lowWall(17, -6, 10, Math.PI / 2, "brick"); b.lowWall(-3, 17, 10, 0, "brick"); B.well(b, -1, 1); b.loot(3, 0, 1); b.loot(-9, 0, -3);
  } else if (k === 3) {
    // car park behind a row of shops
    B.shop(b.at(-9, -12), r.pick([0xa8483a, 0x4b7480])); B.shop(b.at(5, -12), r.pick([0xb08a3f, 0x6b7f52]));
    for (const [x, z] of [[-12, 4], [-6, 4.4], [6, 3.8], [12, 12], [-9, 13], [0, 12.6]]) if (r.chance(0.8)) B.car(b, x, z, Math.PI / 2 + r.range(-0.1, 0.1), r.pick(CARS));
    B.container(b.at(13, 1, Math.PI / 2), 0x59724f); B.lamp(b, 0, 4); b.lowWall(0, 17, 16, 0, "concrete", 0xc9c4ba); b.loot(3, 0, 8);
  } else if (k === 4) { B.ruin(b.at(-8, -8), 13, 11); B.ruin(b.at(9, -9, 0.05), 11, 10); B.ruin(b.at(8, 10), 12, 9); B.tenement(b.at(-8, 9, Math.PI), 2, "brick", 0xcdbdb4); B.barrel(b, 0, 0); b.bush(0, 3); b.tall(2, -1, 3); }
  else { B.hangar(b.at(0, -7), r.pick([0x9a8f7a, 0x8fa0a6, 0x9c5a45]), r.chance(0.6)); B.container(b.at(-10, 9), 0x3f6478); B.container(b.at(-2, 11.5, 0.2), 0x8b4d3b); B.truck(b, 9, 9, 0.1); B.sandbags(b, -10, 15, 0); B.crates(b.at(4, 6)); }
};
/** What stands between the centre and the open country. Cheaper to draw than the centre: there is a lot of it. */
const outerBlock = (b: Builder, r: Rng, k: number) => {
  if (k === 0) { B.sealed(b.at(-7, 0), 18, 30, r.range(8, 13), ...facade(r)); B.shop(b.at(11, 8, -Math.PI / 2), r.pick([0xa8483a, 0x3f6478, 0x6b7f52])); b.tree(11, -10, 1, 1.1); }
  else if (k === 1) { B.house(b.at(-10, -10, 0), 9, 7); B.house(b.at(10, -9, 0.05), 9.5, 7); B.house(b.at(0, 11, Math.PI), 10, 7.4); b.fence(-18, 0, 18, 1); b.tree(-13, 6, 1, 1.1); b.tree(13, 5, 1, 1); b.tall(8, 2, 3.5); B.car(b, -1, -13, 0.2, r.pick(CARS)); }
  else if (k === 2) { b.tall(-8, -7, 7); b.tall(8, 9, 6); for (const [x, z] of [[-13, 9], [12, -12], [2, 1], [-3, 15]]) b.tree(x, z, 1, r.range(0.9, 1.2)); b.bush(5, -4, 1.1); b.bush(-14, -2, 1.1); b.lowWall(0, -17, 20, 0, "brick"); B.ruin(b.at(13, -2, 1.5), 8, 6); }
  else if (k === 3) { B.sealed(b.at(0, -8), 32, 15, r.range(7, 12), ...facade(r)); B.crates(b.at(-10, 6)); B.container(b.at(3, 9, 0.2), 0x3f6478); B.car(b, 11, 12, 1.4, r.pick(CARS)); b.lowWall(-8, 15, 9, 0, "concrete", 0xc9c4ba); }
  else cityBlock(b, r, 5);
};
/** Which street of the grid is nearest to a coordinate, and how far it is. */
const street = (v: number): [number, number] => { const m = Math.round(v / BLOCK - 0.5); return [m, Math.abs(v - (m + 0.5) * BLOCK)]; };
const urban: Recipe = {
  raw(x, z, seed, big) {
    const R = Math.hypot(x, z), n = noise2(x * 0.02, z * 0.02, seed);
    if (!big) return 4;
    return 4 + smoothstep(CITY + 16, CITY + 110, R) * (1.6 + noise2(x * 0.009, z * 0.009, seed + 1) * 3 + n);
  },
  builds: [
    (b, r) => {
      // square with a monument, trees and a barricaded bus stop
      b.box(0, -0.3, 0, 7, 0.9, 7, "concrete", 0xcfcabd); b.box(0, 0.6, 0, 3.4, 2.2, 3.4, "concrete", 0xbdb8ab); b.box(0, 2.8, 0, 1.3, 6, 1.3, "concrete", 0xd8d4c8); b.box(0, 8.8, 0, 1.8, 0.4, 1.8, "metal", 0x8f7b52);
      for (const [x, z] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) { b.lowWall(x, z - 2.4, 4.8, 0, "concrete", 0xc9c4ba); b.lowWall(x - 2.4, z, 4.8, Math.PI / 2, "concrete", 0xc9c4ba); b.tree(x, z, 1, 1.15); b.tall(x + 0.4, z + 0.3, 2); b.bush(x + 1, z - 1); }
      B.sandbags(b, 0, -13, 0); B.sandbags(b, 0, 13, 0); B.sandbags(b, 13, 0, 1.57); B.tank(b, -12, 1.5, 0.4); B.car(b, 7, 6.5, 0.7, r.pick(CARS)); B.barrier(b, -6, 8, 0.6); B.barrier(b, 7, -7, 2.2); B.lamp(b, 6, 0); B.lamp(b, -6, -2); b.loot(4.4, 0, 1); b.loot(-5, 0, -5); b.loot(12, 0, -5);
    },
    (b, r) => { flats(b, 4, r); B.barrier(b, 17, 3, 1.4); },
    (b) => {
      for (const [x, z, y] of [[-11, -12, 0], [2, -12.5, 0], [13, -8, 1.57], [-12, 1, 1.57], [-11, 13, 3.14], [2, 12.5, 3.14], [13, 9, -1.57]]) B.house(b.at(x, z, y), 9, 7);
      B.well(b, 1, 0); b.lowWall(6, 1, 5, 1.5); b.lowWall(-5, 2, 5, 0.2); b.tree(-4, -4, 1, 1); b.bush(6, -4); b.tall(-4, 6, 2.5); B.barrel(b, 7, 4);
    },
    (b) => {
      // covered market: long hall with stalls down the middle
      const w = 32, d = 20, h = 5.4, y = 0.15;
      b.box(0, -2, 0, w, 2 + y, d, "concrete", 0xbcb7aa);
      for (const s of [-1, 1]) { b.wall("x", (s * d) / 2, -w / 2, w / 2, y, h, 0.35, "brick", 0xe0d4c8, [[-11, 3, 0.95, 3.2], [-5.5, 3, 0, 3.4], [0, 3, 0.95, 3.2], [5.5, 3, 0, 3.4], [11, 3, 0.95, 3.2]]); b.wall("z", (s * w) / 2, -d / 2 + 0.2, d / 2 - 0.2, y, h, 0.35, "brick", 0xe0d4c8, [[-5, 2.6, 0.95, 3.2], [0, 3, 0, 3.4], [5, 2.6, 0.95, 3.2]]); }
      for (const x of [-10, -3.4, 3.4, 10]) for (const z of [-4.5, 4.5]) b.box(x, y, z, 0.4, h, 0.4, "metal", 0x6b7f78);
      b.at(0, 0).gable(w + 0.8, y + h, 3, d + 1, "corrugated", 0x8d9a92, "brick", 0xe0d4c8);
      for (const x of [-11, -6.4, 6.4, 11]) for (const z of [-3, 3]) { B.counter(b, x, z, y, 2.6); b.box(x, y + 2.2, z, 3, 0.05, 2, "plaster", (x + z) % 2 ? 0xa8483a : 0x4b7480, { soft: true }); b.box(x - 1.4, y, z, 0.06, 2.2, 0.06, "metal", 0x8a8f88, { soft: true }); b.box(x + 1.4, y, z, 0.06, 2.2, 0.06, "metal", 0x8a8f88, { soft: true }); }
      B.crates(b.at(-0.5, 5)); B.crates(b.at(0.5, -6)); B.rack(b, -10, 8, y); B.rack(b, 10, -8, y);
      for (const [x, z] of [[-9, 0], [9, 0], [0, 0], [-13, -7], [13, 7], [3, 8]]) b.loot(x, y, z);
      B.car(b, -8, 14, 0.1, 0x8a8474); B.sandbags(b, 8, 14.6, 0);
    },
    (b) => {
      B.tenement(b.at(-8.5, -9.5), 3, "plaster", 0xe4e8e4); B.tenement(b.at(8.5, 6, Math.PI / 2), 3, "plaster", 0xe4e8e4); B.block(b.at(-9, 10, Math.PI), "plaster", 0xe4e8e4);
      b.box(8.5, 9.6, 13.4, 3, 0.8, 0.12, "metal", 0xb5453c, { solid: false }); b.box(8.5, 8.6, 13.4, 0.8, 2.8, 0.13, "metal", 0xb5453c, { solid: false });
      B.truck(b, 4, -12, 0.2); B.barrier(b, 12, -10, 0.5); B.barrier(b, -1, 0, 1.5); b.bush(-1, 4); b.loot(1, 0, 1);
    },
    (b) => {
      // tracks, wagons and an engine shed
      for (const z of [2, 8]) { for (const s of [-0.75, 0.75]) b.box(0, 0.05, z + s, 36, 0.12, 0.1, "metal", 0x8a7a68, { solid: false }); for (let x = -17; x <= 17; x += 1.4) b.box(x, -0.02, z, 0.3, 0.08, 2.4, "planks", 0x6f5b45, { solid: false }); }
      for (const [x, z, c] of [[-11, 2, 0x8b4d3b], [1, 2, 0x5d6b52], [9, 8, 0x3f6478], [-3, 8, 0x8b4d3b]] as const) { b.box(x, 0.9, z, 9, 2.5, 2.6, "corrugated", c); b.box(x, 0.45, z, 8.6, 0.45, 2.1, "metal", 0x3a3f3c); for (const w of [-3, 3]) b.box(x + w, 0.05, z, 1.8, 0.5, 1.7, "metal", 0x2b2f2d, { solid: false }); }
      B.hangar(b.at(2, -9), 0x8f8a7a, true); B.container(b.at(-12, 14), 0xb08a3f); B.container(b.at(-4, 14.2), 0x59724f); B.stack(b, 9, 14); B.barrel(b, -13, -4); b.loot(-6, 0, 5); b.loot(6, 0, 5); b.loot(14, 0, 11);
    },
    (b) => {
      B.hangar(b.at(-6, 9, Math.PI), 0x8fa0a6, true); B.block(b.at(13, 10, -Math.PI / 2), "brick", 0xd9d0c4); B.stack(b, -12, -7); B.stack(b, 1, -9); B.container(b.at(11, -8, 0.2), 0xb08a3f); B.crates(b.at(-3, -2)); B.barrel(b, 6, -14); B.sandbags(b, -5, -15, 0);
    },
    B.plant,
    (b) => {
      for (const [x, z, y] of [[-11, -12, 0], [2, -12.5, 0], [13, -8, 1.57], [-12, 2, 1.57], [-8, 13, 3.14], [6, 12.5, 3.14]]) B.house(b.at(x, z, y), 9, 7);
      B.well(b, 2, 0); b.lowWall(-3, 5, 5, 0.2); b.tree(7, 4, 1, 1); b.bush(-4, -5); b.tall(4, 5, 2.5);
    },
    (b, r) => { flats(b, 3, r); B.barrier(b, 16, 3, 1.4); },
    (b, r) => { B.block(b.at(-10, -10), "plaster", 0xe6ddcb); B.tenement(b.at(9, 6, Math.PI / 2), 3, "brick", 0xcdbdb4); B.shop(b.at(8, -14), 0x3f6478); B.house(b.at(-11, 10, Math.PI), 9, 7); B.car(b, -2, 0, 0.6, r.pick(CARS)); b.tree(-2, 5, 1, 1); },
  ],
  extra(root, r, lay, gone) {
    const big = lay.size === "L", N = big ? 9 : 6, end = big ? CITY - 20 : 212, taken = new Set(lay.places.map(([, x, z]) => `${Math.round(x / BLOCK)},${Math.round(z / BLOCK)}`));
    // two blocks at the edge of the small map are fortified, with more to find than elsewhere
    const posts = big ? [] : ["4,-2", "-2,4"];
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
      const x = i * BLOCK, z = j * BLOCK, R = Math.hypot(x, z);
      if (R > end || taken.has(`${i},${j}`) || (big && (j === 4 || j === 5))) continue;
      const b = gone(x, z) ?? root, c = b.at(x, z, r.int(4) * (Math.PI / 2)), mix = (((i * 2 + j * 5) % 9) + 9) % 9;
      if (posts.includes(`${i},${j}`)) { B.outpost(c.at(-5, 8), 3, false); B.bunker(c.at(-9, -11)); B.tower(c.at(13, -12)); b.park(x, z + 3, 0); continue; }
      if (!big && i === -3 && j === 1) { buildSite(c, "urban", "wreck"); continue; }
      if (R > 222) { outerBlock(c, r, [1, 0, 4, 2, 3, 1, 0, 2, 3][mix]); continue; }
      // neighbours never repeat, and the mix favours buildings that can be entered
      cityBlock(c, r, [0, 5, 1, 0, 3, 4, 0, 2, 1][mix]);
    }
    const M = big ? 9 : 5;
    for (let i = -M; i < M; i++) for (let j = -M; j <= M; j++) for (const flip of [false, true]) {
      // along each street between two crossings
      const s = (i + 0.5) * BLOCK, t = j * BLOCK, x = flip ? t : s, z = flip ? s : t, R = Math.hypot(x, z);
      if (R > (big ? CITY - 24 : 222) || (big && z > 160 && z < 254)) continue;
      const c = (gone(x, z) ?? root).at(x, z, flip ? 0 : Math.PI / 2);
      if (!big && R > 200) { B.roadblock(c); continue; }
      if ((i + j * 3 + (flip ? 1 : 0)) % 4 === 0) { c.park(2.4, 0, 0); continue; }
      if (R < 230) { B.lamp(c, -12, 5.6); B.lamp(c, 12, -5.6, Math.PI); }
      if (r.chance(R < 230 ? 0.75 : 0.35)) B.car(c, r.range(-14, -5), r.pick([-2.6, 2.6]), r.range(-0.3, 0.3), r.pick(CARS));
      if (r.chance(R < 230 ? 0.5 : 0.2)) B.car(c, r.range(4, 14), r.pick([-2.6, 2.6]), r.range(2.8, 3.5), r.pick(CARS));
      if (r.chance(0.4)) B.barrier(c, r.range(-3, 3), r.pick([-2.8, 2.8]), r.range(-0.4, 0.4));
      if (r.chance(0.2)) B.sandbags(c, 0, r.pick([-2.6, 2.6]), r.pick([0, 1.57]), 3);
    }
  },
  padMin: 4, roadMin: 4, rocks: 0, trees: 0, spread: [0, 0], bushes: 0, tall: [0, 0, 0, 0], minY: 0, tree: () => 1,
};

const mountain: Recipe = {
  raw(x, z, seed) {
    const ridge = 1 - Math.abs(noise2(x * 0.0085, z * 0.0085, seed + 2));
    let h = 7 + ridge * ridge * 13 + fbm(x * 0.013, z * 0.013, seed, 5) * 9;
    h += bump(x, z, 10, -20, 40, 74) + bump(x, z, -14, 146, 18, 42) + bump(x, z, -118, 44, 10, 50);
    return Math.max(h, 3);
  },
  builds: [
    (b) => {
      B.block(b.at(-14, -10, 0.1), "concrete", 0xc9ccc6); B.tower(b.at(20, -16, 0.6)); B.tower(b.at(-19, 16, 3.6)); B.bunker(b.at(14, 14, 2.6)); B.barracks(b.at(4, 2, 0.2));
      b.prop("radar", 6, 0, -17); b.cyl(6, 0, -17, 2.1, 5); b.prop("mast", -22, 0, 2); b.hid(-22, 0, 2, 1.2, 18, 1.2);
      B.sandbags(b, 24, 0, 1.5); B.sandbags(b, 0, 23, 0); B.sandbags(b, -4, -23, 0.1); B.sandbags(b, -24, -8, 1.7); B.crates(b.at(-6, 14)); B.container(b.at(18, 2, 1.4), 0x7d8a82); B.tent(b.at(-8, 21, 0.3)); b.rock(24, 9, 1.8); b.rock(-15, 24, 1.6); b.loot(9, 0, -10); b.loot(0, 0, 12);
    },
    (b) => {
      B.perimeter(b, 28, 24, { n: 3, s: null, e: -6, w: 6 }); B.barracks(b.at(-15, -14)); B.barracks(b.at(-15, -1)); B.block(b.at(15, 11, -Math.PI / 2), "concrete", 0xc9ccc6); B.hangar(b.at(-12, 14.6), 0x9aa39f); B.tower(b.at(22, -18)); B.tank(b, 7, -9, 1.1); B.truck(b, 6, 2, 1.6); B.sandbags(b, 3, -19, 0); B.crates(b.at(14, -8)); B.barrel(b, 1, 7); B.barrel(b, 1.8, 7.3); b.loot(16, 0, -16);
    },
    (b) => {
      B.vault(b.at(0, -4, 0.15)); B.bunker(b.at(-20, 14, 0.7)); B.bunker(b.at(20, 14, -0.7)); B.barracks(b.at(2, 17)); B.truck(b, -22, -4, 0.1); B.truck(b, 21, -8, 0.4); B.barrier(b, -19, -9, 1.4); B.barrier(b, 20, 0, 1.6); B.sandbags(b, 0, 6, 0); B.container(b.at(-6, -16, 0.1), 0x7d8a82); B.container(b.at(3, -17, -0.1), 0x8b4d3b); B.crates(b.at(10, -15)); b.rock(-14, -16, 2.4); b.rock(16, -19, 2.8); b.rock(26, 5, 2); b.loot(-2, 0, 10); b.loot(13, 0, -12);
    },
    (b) => {
      for (const [x, z, y] of [[-14, -10, 0.3], [-3, -16, 0.1], [9, -13, -0.4], [-17, 2, 1.4]]) B.tent(b.at(x, z, y)); B.house(b.at(12, 12, 2.9), 10, 7.4); B.shed(b.at(-8, 15, 0.1)); B.logs(b, 2, 4, 0.5); B.logs(b, 18, -2, 1.4); B.tower(b.at(20, 3, -0.4)); B.truck(b, -1, -3, 2.4); B.crates(b.at(8, 0));
      for (const [x, z] of [[-9, 6], [5, -7], [15, -17], [-20, 12], [3, 20]]) b.tree(x, z, 0, 1.1); b.rock(-6, 1, 1.4); b.tall(6, 21, 3.5); b.tall(-21, -14, 3.5); b.loot(0, 0, 0);
    },
    (b) => {
      B.hangar(b.at(-8, -12), 0x8fa0a6, true); B.hangar(b.at(10, 14, Math.PI), 0x9aa39f); B.block(b.at(17, -13, Math.PI), "concrete", 0xc9ccc6); B.container(b.at(-18, 6), 0x3f6478); B.container(b.at(-18, 9), 0xa85f3e); B.stack(b, -10, 11); B.truck(b, 4, 0, 0.2); B.truck(b, -8, 1, 1.4); B.sandbags(b, 24, 0, 1.6); B.crates(b.at(-22, -4)); B.lamp(b, 0, 4); b.prop("mast", 26, 0, 8); b.hid(26, 0, 8, 1.2, 18, 1.2); b.rock(-20, 20, 2); b.loot(0, 0, -2); b.loot(-12, 0, 18);
    },
    (b) => {
      B.bunker(b.at(0, 2, 0.2)); b.prop("mast", -10, 0, -8); b.hid(-10, 0, -8, 1.2, 18, 1.2); B.tower(b.at(12, 10, 0.8)); B.tent(b.at(-13, 5, 1.2)); B.barracks(b.at(4, -13, 0.1)); B.sandbags(b, 0, 14, 0.1); B.sandbags(b, 17, -3, 1.6); B.container(b.at(-8, 14, 0.6), 0x7d8a82); B.crates(b.at(10, -2)); b.rock(-17, -3, 1.9); b.rock(6, 18, 1.6); b.loot(-6, 0, -3); b.loot(12, 0, 4);
    },
    (b) => B.town(b, [["concrete", 0xc9ccc6], ["plaster", 0xdfe3e0]]),
    B.camp, B.port, B.village, B.garrison, (b) => B.town(b, [["planks", 0xb9a488], ["plaster", 0xdfe3e0]]),
  ],
  padMin: 6, roadMin: 4, rocks: 300, trees: 1250, spread: [0.05, 0.9], bushes: 380, tall: [40, 4, 7, 0.65], minY: 2, treeLine: 36,
  tree: () => 0,
};

/** What joins Military Island in the north: low farmland with a few hills, written in metres. */
const NORTH: Recipe = {
  ...island,
  raw(x, z, seed) {
    let h = 5 + fbm(x * 0.0033, z * 0.0033, seed, 5) * 13;
    h += bump(x, z, -470, 40, 15, 130) + bump(x, z, -130, -210, 12, 110) + bump(x, z, 330, -40, 11, 100) + bump(x, z, 500, 170, 14, 110) + bump(x, z, 60, 90, 6, 90) + bump(x, z, -400, 430, 9, 90);
    return Math.max(h, 2.2 + noise2(x * 0.011, z * 0.011, seed + 9) * 0.6);
  },
  builds: [desert.builds[3], B.hamlet, (b) => B.town(b, [["plaster", 0xe9ddc6], ["brick", 0xe0cfc4]]), desert.builds[1], B.farm, B.village, B.garrison, B.village, (b) => B.town(b)],
};
export const RECIPES: Record<RoyaleId, Recipe> = { island, valley, desert, urban, mountain };

/** A smooth curve through the drawn points of a river, about every 12 m. */
function curve(line: [number, number][]) {
  const out: [number, number][] = [], p = (i: number) => line[Math.max(0, Math.min(line.length - 1, i))];
  for (let i = 0; i < line.length - 1; i++) {
    const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)], n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 12));
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(line[line.length - 1]);
  return out;
}

/** Builds a map in stages, handing back progress from 0 to 1 so a page can breathe in between. */
export function* buildSteps(id: MapId, size: MapSize = "L"): Generator<number, GameMap> {
  const isle = (MAPS[id] as { isle?: Isle }).isle;
  const map = MAPS[id].arena ? yield* arenaSteps(id as ArenaId) : size === "XL" && isle ? yield* grandSteps(id as RoyaleId, isle) : yield* royaleSteps(id as RoyaleId, size === "S" ? "S" : "L");
  map.top = 0;
  for (const h of map.heights) if (h > map.top) map.top = h;
  // Things that can break are numbered from the start of each map, so everybody means the same one.
  const ids = new Map<number, number>();
  for (const b of map.boxes) if (b.weak) { if (!ids.has(b.weak)) ids.set(b.weak, ids.size + 1); b.weak = ids.get(b.weak); }
  return map;
}
/** The two halves of the large map, stretched, and its new island, each built as if it were alone, then laid side by side and joined by two bridges. */
function* grandSteps(id: RoyaleId, isle: Isle): Generator<number, GameMap> {
  const slow = function* (steps: Generator<number, GameMap>, from: number, to: number): Generator<number, GameMap> { for (;;) { const s = steps.next(); if (s.done) return s.value; yield lerp(from, to, s.value); } };
  const south = yield* slow(royaleSteps(id, "L", { lands: ["base", "nuclear", "shipyard", "containers", "city"], lay: grandLayout(id), recipe: RECIPES[id], seed: MAPS[id].seed, grid: { span: 2560, n: 801 }, more: 8, posts: 4, stops: 70, sites: 96, spots: 1400, villages: 24 }), 0, 0.56);
  const north = yield* slow(royaleSteps(id, "L", { lands: ["airport", "prison", "school"], lay: isleLayout(id, isle), recipe: NORTH, seed: isle.seed, grid: { span: 2560, n: 801 }, more: 5.4, posts: 2, stops: 40, sites: 62, spots: 1000, villages: 19 }), 0.56, 0.94);
  return joinIsle(south, north, [0, ISLE_SHIFT], [isle.at[0], isle.at[1] + ISLE_SHIFT], layoutOf(id, "XL"));
}
/** A piece of land that is not one of the maps of the list: where and what it is, and how much stands on it. */
interface Part { lands: LandmarkId[]; lay: Layout; recipe: Recipe; seed: number; grid: { span: number; n: number }; more: number; posts: number; stops: number; sites: number; spots: number; /** small villages in the open country */ villages: number }
function* royaleSteps(id: RoyaleId, size: "S" | "L", part?: Part, lands: LandmarkId[] = part?.lands ?? (size === "L" ? ["base", "nuclear", "shipyard", "containers", "city", "airport", "prison", "school"] : ["prison", "school", "containers", "base"])): Generator<number, GameMap> {
  const lay = part?.lay ?? layoutOf(id, size), base = part?.recipe ?? RECIPES[id], { radius, scale, lift } = lay, seed = part?.seed ?? MAPS[id].seed, big = size === "L", town = id === "urban";
  const { span, n: N } = part?.grid ?? GRID[size], grid: Grid = { span, half: span / 2, n: N, cell: span / (N - 1) }, { half, cell: CELL } = grid;
  const gi = (ix: number, iz: number) => iz * N + ix;
  // Recipes are written at a small scale: ground shapes stretch to the size of the map, buildings do not. Growth is
  // kept thinner on the large map than its area asks for, so that phones can still draw it.
  const more = part?.more ?? (big ? 5 : 1), wild = town && big ? { rocks: 130, trees: 2700, spread: [0.1, 0.85] as [number, number], bushes: 1500, tall: [190, 5, 10, 0.6] as Recipe["tall"], minY: 2 } : null;
  const rec: Recipe = {
    ...base, treeLine: base.treeLine && base.treeLine * lift, tree: (y, n) => base.tree(y / lift, n),
    rocks: base.rocks * more * (big ? 0.7 : 1), trees: base.trees * more * (big ? 1.05 : 1.1), bushes: base.bushes * more * (big ? 0.95 : 1.25), tall: [base.tall[0] * more * (big ? 1.2 : 1.35), base.tall[1], base.tall[2], base.tall[3]], ...wild,
  };
  const named = lay.places.map(([name, x, z, r, blend]) => ({ name, x, z, r, blend })), pois = [...named];
  const heights = new Float32Array(N * N), road = new Float32Array(N * N), pad = new Float32Array(N * N), forest = new Float32Array(N * N);
  const at = (i: number) => i * CELL - half;
  /** Calls `f` for every sample within `R` of a point. */
  const around = (x: number, z: number, R: number, f: (k: number, d: number, x: number, z: number) => void) => {
    const x0 = Math.max(0, Math.floor((x - R + half) / CELL)), x1 = Math.min(N - 1, Math.ceil((x + R + half) / CELL)), z0 = Math.max(0, Math.floor((z - R + half) / CELL)), z1 = Math.min(N - 1, Math.ceil((z + R + half) / CELL));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) { const px = at(ix), pz = at(iz), d = Math.hypot(px - x, pz - z); if (d <= R) f(gi(ix, iz), d, px, pz); }
  };

  // How far every sample is from the river's shore: negative in the water.
  const shoreline = new Float32Array(N * N).fill(1e3), river_ = lay.river;
  if (river_) {
    const pts = curve(river_.line), far = river_.half + river_.bank + 24;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], ex = pts[i + 1][0] - ax, ez = pts[i + 1][1] - az, l2 = ex * ex + ez * ez || 1;
      if (Math.max(Math.abs(ax), Math.abs(az)) > half + far + 400) continue;
      const len = Math.sqrt(l2), steps = Math.ceil(len / 40);
      for (let s = 0; s < steps; s++) around(ax + (ex * (s + 0.5)) / steps, az + (ez * (s + 0.5)) / steps, far + len / steps, (k, _, x, z) => {
        const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / l2)), d = Math.hypot(x - ax - ex * t, z - az - ez * t) - river_.half;
        if (d < shoreline[k]) shoreline[k] = d;
      });
    }
    // Banks are never ruler straight, except along a city quay.
    if (!town) for (let i = 0; i < N * N; i++) if (shoreline[i] < 900) { const x = at(i % N), z = at(Math.floor(i / N)); shoreline[i] += noise2(x * 0.03, z * 0.03, seed + 3) * river_.half * 0.12; }
  }
  const stream = (x: number, z: number) => sampleGrid(grid, shoreline, x, z), firm = river_ ? Math.min(10, river_.bank - 1) : 10;
  // Every map is an island with an outline of its own. This is how far inland a point lies, waves and all.
  const wave = 2.6 / (big ? 750 : MAPS[id].radius), inland = (x: number, z: number) => lay.inland(x, z) - (big ? 34 : 14) + (noise2(x * wave, z * wave, seed + 5) * (big ? 24 : 9) + noise2(x * wave * 3.2, z * wave * 3.2, seed + 6) * (big ? 8 : 3)) * (town ? 0.5 : 1);
  const beach = town ? (big ? 60 : 14) : big ? 100 : 44;
  /** How far a point is from the nearest water, negative in it. */
  const shore = (x: number, z: number) => Math.min(stream(x, z), inland(x, z));
  /** Ground `h` cut down to a shore `e` metres away, with a bank `wide` metres across. */
  const cut = (h: number, e: number, deep: number, wide: number, fall: number) => {
    const low = e < 0 ? -Math.min(deep, -e * fall) : e * 0.24;
    return h <= low ? h : e <= 2 ? low : lerp(low, h, smoothstep(2, wide, e));
  };
  /** 0 where water must stay water, so pads and roads leave it alone. */
  const dry = (x: number, z: number) => smoothstep(1, firm, shore(x, z));
  /** The ground before anybody built on it. */
  const wildAt = (x: number, z: number) => {
    let h = rec.raw(x / scale, z / scale, seed, big);
    if (big && !town) h = h > 0 ? h * lift + (h > 1 ? noise2(x * 0.021, z * 0.021, seed + 60) * 1.3 + noise2(x * 0.05, z * 0.05, seed + 61) * 0.4 : 0) : h;
    if (river_) h = cut(h, stream(x, z), river_.deep, river_.bank, 0.36);
    return cut(h, inland(x, z), 9, beach, 0.3);
  };
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) heights[gi(ix, iz)] = wildAt(at(ix), at(iz));
    if (iz % 48 === 47) yield 0.02 + (iz / N) * 0.18;
  }
  const map: GameMap = {
    id, size, key: mapKey(id, size), grid, lift, radius, top: 0, heights, road, pad, forest, boxes: [], cyls: [], gables: [], props: [], trees: [], rocks: [], bushes: [], tall: [],
    pois: named.map(({ name, x, z, r }) => ({ name, x, z, r })), sites: [], roads: [], trails: [], bridges: [], lootSpots: [], doors: [], ladders: [], parks: [],
    height: (x, z) => sampleGrid(grid, heights, x, z),
  };

  const line = ([a, b]: [number, number], salt: number, wander: number) => {
    const A = pois[a], Z = pois[b], len = Math.hypot(Z.x - A.x, Z.z - A.z), n = Math.ceil(len / 2), nx = -(Z.z - A.z) / len, nz = (Z.x - A.x) / len, pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, w = Math.sin(t * Math.PI) * noise2(t * 3.1, salt * 7.7, seed + 40) * wander;
      pts.push([lerp(A.x, Z.x, t) + nx * w, lerp(A.z, Z.z, t) + nz * w]);
    }
    return pts;
  };
  // Mountain bridges start higher up the slope, and span the whole gorge.
  const gorge = id === "mountain", abut = gorge ? 34 : 13;
  // Where a road comes to the river it runs straight across, bank to bank.
  const cross = (pts: [number, number][]) => {
    const wet = pts.map(([x, z]) => stream(x, z) < abut), over: [number, number][] = [];
    let i0 = wet.indexOf(true);
    // A road along the bank is no crossing.
    if (i0 < 0 || !pts.some(([x, z]) => stream(x, z) < 0)) return { pts, over };
    let i1 = wet.lastIndexOf(true); i0 = Math.max(0, i0 - 1); i1 = Math.min(pts.length - 1, i1 + 1);
    const [ax, az] = pts[i0], [bx, bz] = pts[i1], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2));
    const mid = Array.from({ length: n + 1 }, (_, i): [number, number] => [lerp(ax, bx, i / n), lerp(az, bz, i / n)]);
    return { pts: [...pts.slice(0, i0), ...mid, ...pts.slice(i1 + 1)], over: [[i0, i0 + n]] as [number, number][] };
  };
  const wander = big ? 60 : 24, planned: { pair: [number, number]; pts: [number, number][]; over: [number, number][]; /** leads from a big place to the next road */ spur?: boolean }[] = lay.roads.map((pair, ri) => ({ pair, ...cross(line(pair, ri, wander)) }));
  // A map has two bridges, well apart. Roads that would need another one are left out.
  const spans = planned.filter((w) => w.over.length).map((w) => ({ w, at: w.pts[(w.over[0][0] + w.over[0][1]) >> 1] }));
  let two = spans.slice(0, BRIDGES), most = -Infinity;
  for (const [i, p] of spans.entries()) for (const q of spans.slice(i + 1)) {
    const score = Math.min(Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1]), radius) - Math.max(Math.hypot(...p.at), Math.hypot(...q.at)) * 0.4;
    if (score > most) { most = score; two = [p, q]; }
  }
  const ways = planned.filter((w) => !w.over.length || two.some((q) => q.w === w));
  // A place that lost all its roads gets one to the nearest place on its own side of the river.
  named.forEach((p, k) => {
    if (town || ways.some((w) => w.pair.includes(k))) return;
    const near = named.map((q, j) => ({ j, d: Math.hypot(q.x - p.x, q.z - p.z) })).filter((q) => q.j !== k).sort((q, r) => q.d - r.d);
    for (const { j } of near) { const pair: [number, number] = [k, j], pts = line(pair, 60 + k, wander * 0.5); if (pts.every(([x, z]) => shore(x, z) > 12)) { ways.push({ pair, pts, over: [] }); return; } }
  });
  // streets of the city, as straight pieces with the river cut out of them
  const streets: [number, number][][] = [];
  if (town) for (let m = -Math.ceil(half / BLOCK); m < half / BLOCK; m++) for (const flip of [false, true]) {
    const v = (m + 0.5) * BLOCK; let from: number | null = null;
    for (let t = -half; t <= half + 4; t += 4) {
      const x = flip ? t : v, z = flip ? v : t, ok = t <= half && shore(x, z) > 7 && (!big || Math.hypot(x, z) < CITY || (((m % 4) + 4) % 4 === 0 && Math.hypot(x, z) < radius + 40));
      if (ok && from === null) from = t;
      if (!ok && from !== null) { const a = from, b = t - 4; if (b > a) streets.push(flip ? [[a, v], [b, v]] : [[v, a], [v, b]]); from = null; }
    }
  }

  // Lone buildings beside the roads, wherever the ground is fairly even and nothing else is near.
  const stops: { x: number; z: number; yaw: number; edge?: boolean }[] = [], gapS = big ? 112 : 74;
  const even = (px: number, pz: number, most: number) => { const y = wildAt(px, pz); return y >= rec.padMin && y <= (rec.treeLine ?? 1e9) && [[9, 0], [-9, 0], [0, 9], [0, -9]].every(([a, c]) => Math.abs(wildAt(px + a, pz + c) - y) < most); };
  const roadside = town ? streets.filter(([a, b]) => big && Math.hypot(b[0] - a[0], b[1] - a[1]) > 120).map(([a, b]) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2); return Array.from({ length: n }, (_, i): [number, number] => [lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)]); }) : ways.map((w) => w.pts);
  const nearRoad = (x: number, z: number, d: number) => roadside.some((q) => q.some(([a, c]) => Math.abs(a - x) < d && Math.hypot(a - x, c - z) < d));
  const claimed = (x: number, z: number, room: number) => named.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + p.blend + room) || (town && Math.hypot(x, z) < CITY + 24);
  // First the edge of the map: a few posts with nothing else around, somewhere different on every map.
  const lone = makeRng(seed + 77);
  for (let i = 0, want = part?.posts ?? (big ? 4 : town ? 0 : 2); i < 500 && stops.length < want; i++) {
    const a = lone.next() * Math.PI * 2;
    for (let d = radius - 26; d > radius * 0.66; d -= 7) {
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (shore(x, z) < 34 || !even(x, z, 4.5) || claimed(x, z, 14) || nearRoad(x, z, 24)) continue;
      if (stops.every((p) => Math.hypot(p.x - x, p.z - z) > radius * 0.7)) stops.push({ x, z, yaw: Math.atan2(-x, -z) + Math.PI, edge: true });
      break;
    }
  }
  const posts = stops.length;
  roadside.forEach((pts, ri) => {
    for (let i = 20, side = ri % 2 ? 1 : -1; i < pts.length - 20 && stops.length < posts + (part?.stops ?? 44); i += 9) {
      const [x, z] = pts[i], tx = pts[i + 2][0] - pts[i - 2][0], tz = pts[i + 2][1] - pts[i - 2][1], l = Math.hypot(tx, tz), nx = (-tz / l) * side, nz = (tx / l) * side, px = x + nx * 18, pz = z + nz * 18;
      if (Math.hypot(px, pz) > radius - 34 || shore(px, pz) < 26 || !even(px, pz, 2.6)) continue;
      if (claimed(px, pz, 16) || stops.some((p) => Math.hypot(p.x - px, p.z - pz) < gapS)) continue;
      // Every other road has to keep its distance too, or it would run through the building.
      if (nearRoad(px, pz, 14.5)) continue;
      stops.push({ x: px, z: pz, yaw: Math.atan2(nx, nz) }); side = side > 0 ? -1 : 1;
    }
  });
  // Then the open country: homes, fields, ruins, caves and the like, away from the roads and never close together.
  const sites: { kind: SiteKind; x: number; z: number; r: number; yaw: number; drop: number }[] = [], far = makeRng(seed + 131);
  let next = 0, misses = 0;
  for (let i = 0, want = part?.sites ?? (big ? 58 : town ? 0 : 11); i < 16000 && sites.length < want; i++) {
    // Whatever finds no room makes way for the next on the list.
    if (misses++ > (big ? 500 : 900)) { next++; misses = 0; }
    const kind = siteAt(id, next), r = siteRadius(kind), pit = sitePit(kind), room = (big ? 34 : 9) * (i < 7000 ? 1 : 0.6), a = far.next() * Math.PI * 2, d = Math.sqrt(far.next()) * (radius - r - 12);
    // A cellar is dug along the lines of the height grid, so its edges come out straight.
    const snap = (v: number) => (pit ? Math.round(v / CELL) * CELL : v), x = snap(Math.cos(a) * d), z = snap(Math.sin(a) * d);
    if (shore(x, z) < r + 12 || claimed(x, z, r + (big ? 12 : 3))) continue;
    if (stops.some((p) => Math.hypot(p.x - x, p.z - z) < r + (p.edge ? 15 : 11) + room * 0.6) || sites.some((p) => Math.hypot(p.x - x, p.z - z) < r + p.r + room)) continue;
    const y = wildAt(x, z), rim = Array.from({ length: 12 }, (_, k) => wildAt(x + Math.cos(k * 0.524) * r, z + Math.sin(k * 0.524) * r)), drop = Math.max(...rim.map((h) => Math.abs(h - y)));
    if (y < rec.padMin || y > (rec.treeLine ?? 1e9) || Math.min(...rim) < rec.minY || drop > (kind === "cave" ? 7 : 5) || nearRoad(x, z, r + 9) || (pit && y < pit.deep + 1.2)) continue;
    sites.push({ kind, x, z, r, yaw: pit ? far.int(4) * (Math.PI / 2) : far.range(0, Math.PI * 2), drop }); next++; misses = 0;
  }
  // The places that stand only once. Each goes where the ground is most even, far out and far from the others, and takes the
  // place of any lone building that stood there. A road of its own leads from its gate to the next one.
  const bigs: { id: LandmarkId; x: number; z: number; r: number; yaw: number; hx: number; hz: number; blend: number }[] = [], pick = makeRng(seed + 211);
  /** How far a point is from the rectangle a big place stands on. */
  const off = (q: { x: number; z: number; yaw: number; hx: number; hz: number }, x: number, z: number) => { const c = Math.cos(q.yaw), s = Math.sin(q.yaw), dx = x - q.x, dz = z - q.z; return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - q.hx), Math.max(0, Math.abs(dx * s + dz * c) - q.hz)); };
  /** Its corners and the middles of its sides, `m` metres further out. */
  const rim = (q: { x: number; z: number; yaw: number; hx: number; hz: number }, m: number) => { const c = Math.cos(q.yaw), s = Math.sin(q.yaw); return [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].map(([a, b]): [number, number] => { const x = a * (q.hx + m), z = b * (q.hz + m); return [q.x + x * c + z * s, q.z - x * s + z * c]; }); };
  if (town && !big) {
    // In the small city each takes the ground of nine blocks. The streets round them stay, those between them go.
    for (const want of lands) {
      const { r, hx, hz, gate } = LANDMARKS[want], side = 1.5 * BLOCK; if (Math.max(hx, hz) > side - 8 || bigs.length > 1) continue;
      const spots: [number, number][] = []; for (let i = -5; i <= 5; i++) for (let k = -5; k <= 5; k++) spots.push([i * BLOCK, k * BLOCK]);
      const ok = spots.filter(([x, z]) => named.every((p) => Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) > side + 20) && bigs.every((q) => Math.max(Math.abs(q.x - x), Math.abs(q.z - z)) > side * 2 - 1) && rim({ x, z, yaw: 0, hx: side, hz: side }, -6).every(([a, c]) => shore(a, c) > 4));
      if (!ok.length) continue;
      const [x, z] = pick.pick(ok), turns = [0, 1, 2, 3].map((k) => k * (Math.PI / 2)).sort((a, b) => Math.hypot(x - Math.sin(a) * side, z - Math.cos(a) * side) - Math.hypot(x - Math.sin(b) * side, z - Math.cos(b) * side)), yaw = turns[0];
      bigs.push({ id: want, x, z, r, yaw, hx, hz, blend: 1 });
      const n = Math.ceil((side - gate + 2) / 2); ways.push({ pair: [-1, -1], pts: Array.from({ length: n + 1 }, (_, k): [number, number] => { const l = lerp(gate - 2, side, k / n); return [x - Math.sin(yaw) * l, z - Math.cos(yaw) * l]; }), over: [], spur: true });
      for (const [a, b] of streets.splice(0)) {
        const flip = a[1] === b[1], v = flip ? a[1] : a[0], from = flip ? a[0] : a[1], to = flip ? b[0] : b[1], [mid, along] = flip ? [z, x] : [x, z], put = (p: number, q: number) => { if (q - p > 4) streets.push(flip ? [[p, v], [q, v]] : [[v, p], [v, q]]); };
        if (Math.abs(v - mid) > side - 2 || to < along - side || from > along + side) put(from, to); else { put(from, along - side); put(along + side, to); }
      }
    }
  } else {
    const lanes = town ? streets.map(([a, b]) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)); return Array.from({ length: n + 1 }, (_, i): [number, number] => [lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)]); }) : ways.map((w) => w.pts), open = lanes.flat();
    const caves = sites.some((s) => s.kind === "cave");
    for (const want of lands) {
      if (!big && bigs.length > 2) break;
      const { r, hx, hz, gate } = LANDMARKS[want]; let best: { x: number; z: number; yaw: number; blend: number; spur: [number, number][]; score: number } | null = null;
      for (let i = 0; i < (big ? 1400 : 9000); i++) {
        const a = pick.next() * Math.PI * 2, d = lerp(big ? 0.34 : 0.1, 1, Math.sqrt(pick.next())) * (radius - r * 0.6), x = Math.cos(a) * d, z = Math.sin(a) * d;
        if (shore(x, z) < Math.min(hx, hz) + 8 || (town && Math.hypot(x, z) < CITY + 24 + r)) continue;
        if (bigs.some((q) => Math.hypot(q.x - x, q.z - z) < (big ? q.r + r + 40 : q.hz + hz + 8))) continue;
        const y = wildAt(x, z); if (y < rec.padMin || y > (rec.treeLine ?? 1e9)) continue;
        let near: [number, number] | null = null, least = Infinity; for (const p of open) { const l = Math.hypot(p[0] - x, p[1] - z); if (l < least) { least = l; near = p; } }
        if (!near || least < gate + 7 || least > r + (big ? 330 : 100)) continue;
        const dx = (near[0] - x) / least, dz = (near[1] - z) / least, q = { x, z, hx, hz, yaw: Math.atan2(-dx, -dz) };
        if (rim(q, 0).some(([px, pz]) => shore(px, pz) < (big ? 10 : 4)) || open.some(([px, pz]) => off(q, px, pz) < (big ? 6 : 4.5))) continue;
        const room = Math.min(...named.map((p) => off(q, p.x, p.z) - p.r - (big ? 6 : 1)), ...bigs.map((p) => Math.min(...rim(p, 0).map(([px, pz]) => off(q, px, pz)), ...rim(q, 0).map(([px, pz]) => off(p, px, pz))) - (big ? 40 : 6)));
        if (room < (big ? 14 : 4)) continue;
        const drop = Math.max(...[...rim(q, 0), ...rim(q, -hz * 0.5)].map(([px, pz]) => Math.abs(wildAt(px, pz) - y))); if (drop > (gorge ? 26 : 16)) continue;
        const score = drop * 9 + least * 0.12 - d * (big ? 0.14 : 0.1) + (want === "shipyard" ? Math.min(200, shore(x, z) - r) * 0.6 : 0);
        if (best && score >= best.score) continue;
        const n = Math.ceil((least - gate + 2) / 2), spur = Array.from({ length: n + 1 }, (_, k): [number, number] => { const l = lerp(gate - 2, least, k / n); return [x + dx * l, z + dz * l]; });
        if (spur.some(([px, pz]) => shore(px, pz) < 8 || named.some((p) => Math.hypot(p.x - px, p.z - pz) < p.r + 3) || bigs.some((p) => off(p, px, pz) < 8)) || Math.abs(wildAt(near[0], near[1]) - y) / Math.max(1, least - gate) > (big ? 0.2 : 0.42)) continue;
        best = { x, z, yaw: q.yaw, blend: Math.min(room, Math.max(12, drop * 2.4)), spur, score };
      }
      if (!best) continue;
      const { spur, score: _, ...spot } = best, q = { id: want, r, hx, hz, ...spot }; bigs.push(q); ways.push({ pair: [-1, -1], pts: spur, over: [], spur: true });
      const clear = (p: { x: number; z: number }, m: number) => off(q, p.x, p.z) > m + 12 && !spur.some(([a, c]) => Math.hypot(a - p.x, c - p.z) < m + 9);
      for (let i = stops.length - 1; i >= 0; i--) if (!clear(stops[i], stops[i].edge ? 15 : 11)) stops.splice(i, 1);
      for (let i = sites.length - 1; i >= 0; i--) if (!clear(sites[i], sites[i].r)) sites.splice(i, 1);
    }
    // When the only cave had to go, another one is dug somewhere else.
    for (let i = 0; caves && i < 12000 && !sites.some((s) => s.kind === "cave"); i++) {
      const r = siteRadius("cave"), a = pick.next() * Math.PI * 2, d = Math.sqrt(pick.next()) * (radius - r - 12), x = Math.cos(a) * d, z = Math.sin(a) * d, y = wildAt(x, z);
      if (shore(x, z) < r + 12 || claimed(x, z, r + 3) || nearRoad(x, z, r + 9) || y < rec.padMin || y > (rec.treeLine ?? 1e9)) continue;
      if (bigs.some((q) => off(q, x, z) < r + 12) || ways.some((w) => w.spur && w.pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < r + 9)) || stops.some((p) => Math.hypot(p.x - x, p.z - z) < r + 18) || sites.some((p) => Math.hypot(p.x - x, p.z - z) < r + p.r + 5)) continue;
      const hs = Array.from({ length: 12 }, (_, k) => wildAt(x + Math.cos(k * 0.524) * r, z + Math.sin(k * 0.524) * r)), drop = Math.max(...hs.map((h) => Math.abs(h - y)));
      if (drop <= 7 && Math.min(...hs) >= rec.minY) sites.push({ kind: "cave", x, z, r, yaw: pick.range(0, Math.PI * 2), drop });
    }
  }
  // Small villages, each at the end of a short lane from the nearest road. They go where nothing stands yet and have random numbers of
  // their own, so everything else stays where it was.
  const villages: { x: number; z: number; yaw: number; drop: number }[] = [], settle = makeRng(seed + 401), R = B.CLUSTER;
  if (part?.villages) {
    const lanes = ways.map((w) => w.pts);
    for (let i = 0; i < 9000 && villages.length < part.villages; i++) {
      const a = settle.next() * Math.PI * 2, d = Math.sqrt(settle.next()) * (radius - R - 16), x = Math.cos(a) * d, z = Math.sin(a) * d, y = wildAt(x, z);
      if (shore(x, z) < R + 14 || y < rec.padMin || y > (rec.treeLine ?? 1e9) || claimed(x, z, R + 14)) continue;
      if (stops.some((p) => Math.hypot(p.x - x, p.z - z) < R + 24) || sites.some((p) => Math.hypot(p.x - x, p.z - z) < R + p.r + 10) || bigs.some((q) => off(q, x, z) < R + 26) || villages.some((p) => Math.hypot(p.x - x, p.z - z) < (i < 5000 ? 170 : 110))) continue;
      let near: [number, number] | null = null, least = Infinity; for (const l of lanes) for (const p of l) { const e = Math.hypot(p[0] - x, p[1] - z); if (e < least) { least = e; near = p; } }
      if (!near || least < R + 10 || least > R + 110) continue;
      const drop = Math.max(...Array.from({ length: 12 }, (_, k) => Math.abs(wildAt(x + Math.cos(k * 0.524) * R, z + Math.sin(k * 0.524) * R) - y))); if (drop > (i < 5000 ? 5 : 7)) continue;
      const dx = (near[0] - x) / least, dz = (near[1] - z) / least, n = Math.ceil((least - 12) / 2), pts = Array.from({ length: n + 1 }, (_, k): [number, number] => { const l = lerp(12, least, k / n); return [x + dx * l, z + dz * l]; });
      if (pts.some(([px, pz]) => shore(px, pz) < 10 || stops.some((p) => Math.hypot(p.x - px, p.z - pz) < 22) || sites.some((p) => Math.hypot(p.x - px, p.z - pz) < p.r + 9) || bigs.some((q) => off(q, px, pz) < 10)) || Math.abs(wildAt(near[0], near[1]) - y) / Math.max(1, least - R) > 0.2) continue;
      villages.push({ x, z, yaw: Math.atan2(-dx, -dz), drop }); ways.push({ pair: [-1, -1], pts, over: [], spur: true });
    }
  }
  for (const s of stops) pois.push({ name: "", x: s.x, z: s.z, r: s.edge ? 15 : 11, blend: s.edge ? 14 : 9 });
  for (const s of sites) pois.push({ name: "", x: s.x, z: s.z, r: s.r, blend: Math.max(8, s.drop * 2.6) });
  for (const q of bigs) { const { name } = LANDMARKS[q.id]; pois.push({ name, x: q.x, z: q.z, r: q.r, blend: q.blend }); map.pois.push({ name, x: q.x, z: q.z, r: q.r, big: true }); }
  for (const v of villages) pois.push({ name: "", x: v.x, z: v.z, r: R, blend: Math.max(12, v.drop * 2.6) });

  // 1. level the ground under each location
  const padY = pois.map((p) => Math.max(rec.padMin, wildAt(p.x, p.z)));
  const first = pois.length - bigs.length - villages.length;
  pois.forEach((p, k) => around(p.x, p.z, p.r + p.blend, (i, away, x, z) => {
    // The big ones are level right up to their fences, not in a circle.
    const w = dry(x, z), q = bigs[k - first], d = q ? p.r + off(q, x, z) - (off(q, x, z) ? 0 : p.r * 0.3) : away;
    heights[i] = lerp(heights[i], padY[k], (1 - smoothstep(p.r, p.r + Math.max(p.blend, 0.1), d)) * w);
    pad[i] = Math.max(pad[i], (1 - smoothstep(p.r * 0.7, p.r + 6, d)) * w);
  }));
  if (town) for (let i = 0; i < N * N; i++) {
    const x = at(i % N), z = at(Math.floor(i / N)), R = Math.hypot(x, z), [mx, dx] = street(x), [mz, dz] = street(z), inner = !big || R < CITY;
    pad[i] = Math.max(pad[i], big ? 1 - smoothstep(CITY - 6, CITY + 14, R) : 1);
    const lane = (m: number, d: number) => (inner || ((m % 4) + 4) % 4 === 0 ? 1 - smoothstep(4.5, 6.2, d) : 0);
    road[i] = !big && bigs.some((q) => Math.max(Math.abs(q.x - x), Math.abs(q.z - z)) < 1.5 * BLOCK - 7) ? 0 : Math.max(lane(mx, dx), lane(mz, dz)) * dry(x, z);
  }
  yield 0.25;

  // 2. roads: wandering centre line, smoothed height profile, carved into the grid
  const best = new Float32Array(N * N).fill(1e9), target = new Float32Array(N * N), clearing: [number, number, number][] = [];
  const LOW = gorge ? 13 : big ? 4.4 : 3.2;
  for (const { pts, over, spur } of ways) {
    const n = pts.length - 1, ys = pts.map(([x, z]) => Math.max(rec.roadMin, map.height(x, z)));
    // It meets the other road at the height that one has there.
    if (spur) { const [x, z] = pts[n], k = gi(Math.round((x + half) / CELL), Math.round((z + half) / CELL)); if (best[k] < 11) ys[n] = target[k]; for (let i = n - 1; i > n - 5 && i > 0; i--) ys[i] = ys[n]; }
    for (let pass = 0; pass < 14; pass++) for (let i = 1; i < n; i++) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
    for (const [i0, i1] of over) {
      const y = Math.max(LOW, lerp(Math.min(ys[i0], ys[i1]), Math.max(ys[i0], ys[i1]), 0.35));
      for (let i = i0; i <= i1; i++) ys[i] = y;
      // Ramps up to the deck that any vehicle can climb.
      const ramp = (i: number, from: number, k: number) => { const g = Math.min(1.1, 0.3 + Math.max(0, k - 4) * 0.05); ys[i] = Math.min(ys[from] + g, Math.max(ys[from] - g, ys[i])); };
      for (let i = i0 - 1; i >= 0; i--) ramp(i, i + 1, i0 - i);
      for (let i = i1 + 1; i <= n; i++) ramp(i, i - 1, i - i1);
      map.bridges.push({ ax: pts[i0][0], az: pts[i0][1], bx: pts[i1][0], bz: pts[i1][1], y, w: B.BRIDGE_W });
      for (let i = i0 + 4; i <= i1 - 4; i++) clearing.push([pts[i][0], pts[i][1], y - 1.2]);
    }
    map.roads.push(pts);
    pts.forEach(([x, z], i) => { if (!over.some(([a, b]) => i > a + 1 && i < b - 1)) around(x, z, 11, (k, d) => { if (d < best[k]) { best[k] = d; target[k] = ys[i]; } }); });
  }
  for (let i = 0; i < N * N; i++) {
    if (best[i] > 11) continue;
    const keep = dry(at(i % N), at(Math.floor(i / N)));
    road[i] = Math.max(town ? road[i] : 0, (1 - smoothstep(1.6, 4.4, best[i])) * keep);
    heights[i] = lerp(heights[i], target[i], (1 - smoothstep(3.4, 11, best[i])) * (1 - pad[i]) * keep);
  }
  for (const [x, z, y] of clearing) around(x, z, 7, (k) => { if (heights[k] > y) heights[k] = y; });
  if (town && river_) for (const m of [-8, 4]) {
    // two of the through streets cross the river, the others end at the quay
    const x = (m + 0.5) * BLOCK, z = river_.line[0][1], reach = river_.half + 8;
    map.bridges.push({ ax: x, az: z - reach, bx: x, bz: z + reach, y: Math.max(map.height(x, z - reach), map.height(x, z + reach)), w: B.BRIDGE_W });
  }
  // Both ends of a bridge meet the ground at deck height, and the way up to it is never steep.
  const ends = map.bridges.flatMap((q) => { const l = Math.hypot(q.bx - q.ax, q.bz - q.az), dx = (q.bx - q.ax) / l, dz = (q.bz - q.az) / l; return [{ x: q.ax, z: q.az, dx: -dx, dz: -dz, y: q.y }, { x: q.bx, z: q.bz, dx, dz, y: q.y }]; });
  for (const e of ends) around(e.x, e.z, 34, (k, _, x, z) => {
    const out = (x - e.x) * e.dx + (z - e.z) * e.dz, side = Math.abs((x - e.x) * e.dz - (z - e.z) * e.dx), w = (1 - smoothstep(6.5, 11, side)) * (out > 6 ? 1 - pad[k] : 1), h = heights[k];
    if (w <= 0 || out < -12) return;
    const g = Math.max(0, out - 4) * 0.2, to = out < -5 ? Math.min(h, e.y - 0.3) : out < 0 ? e.y - 0.03 : Math.min(e.y + g, Math.max(e.y - g, h));
    heights[k] = lerp(h, to, w);
  });
  map.roads.push(...streets);
  // Cellars go in last, so nothing fills them up again.
  sites.forEach((s, i) => {
    const pit = sitePit(s.kind); if (!pit) return;
    const turned = Math.abs(Math.sin(s.yaw)) > 0.5, [w, d] = turned ? [pit.hz, pit.hx] : [pit.hx, pit.hz];
    around(s.x, s.z, 24, (k, _, x, z) => { if (Math.abs(x - s.x) < w + CELL * 0.99 && Math.abs(z - s.z) < d + CELL * 0.99) heights[k] = padY[named.length + stops.length + i] - pit.deep; });
  });
  lay.trails.forEach((pair, ti) => {
    let run: [number, number][] = [];
    for (const p of [...line(pair, ti + 30, 40), null]) { if (p && shore(p[0], p[1]) > 4) { run.push(p); around(p[0], p[1], 3, (k, d) => { road[k] = Math.max(road[k], (1 - smoothstep(0.6, 2.8, d)) * 0.62); }); } else { if (run.length > 8) map.trails.push(run); run = []; } }
  });
  yield 0.35;

  // 3. buildings, and a bridge wherever a road meets water
  const rng = makeRng(seed + 11), ground = new Builder(map, rng);
  const lists = [map.boxes, map.cyls, map.gables, map.props, map.trees, map.rocks, map.bushes, map.tall, map.lootSpots, map.doors, map.ladders, map.parks] as unknown[][];
  /** How much of what was built since box `n0` and cylinder `c0` stands on the way to a bridge. */
  const inWay = (n0: number, c0: number, n1 = map.boxes.length, c1 = map.cyls.length) => {
    const hit = (x: number, z: number, r: number, lo: number, hi: number) => ends.some((e) => { const out = (x - e.x) * e.dx + (z - e.z) * e.dz; return out > -r && out < 12 + r && Math.abs((x - e.x) * e.dz - (z - e.z) * e.dx) < 3.6 + r && hi > e.y + 0.4 && lo < e.y + 2.5; });
    let n = 0;
    for (let i = n0; i < n1; i++) { const q = map.boxes[i]; if (q.solid && hit(q.x, q.z, Math.max(q.hx, q.hz) * 0.8, q.y - q.hy, q.y + q.hy)) n++; }
    for (let i = c0; i < c1; i++) { const q = map.cyls[i]; if (hit(q.x, q.z, q.r, -1e9, 1e9)) n++; }
    return n;
  };
  for (const [k, p] of named.entries()) {
    const was = lists.map((l) => l.length), undo = () => lists.forEach((l, i) => { l.length = was[i]; });
    const starts: [number, number][] = [], skip = new Set<number>(), site = () => new Builder(map, rng, p.x, padY[k], p.z, 0);
    const first = site(); first.part = () => { starts.push([map.boxes.length, map.cyls.length]); return map; };
    rec.builds[k](first, rng);
    if (!town && inWay(was[0], was[1])) {
      // What stands on the way to a bridge is left out; the rest of the place is built again without it.
      starts.forEach(([n, c], i) => { const next = starts[i + 1]; if (inWay(n, c, next?.[0], next?.[1])) skip.add(i); });
      undo();
      const again = site(), nowhere = { ...map, boxes: [], cyls: [], gables: [], props: [], trees: [], rocks: [], bushes: [], tall: [], lootSpots: [], doors: [], ladders: [], parks: [] } as GameMap;
      again.part = (n) => (skip.has(n) ? nowhere : map);
      rec.builds[k](again, rng);
    }
    yield 0.35 + (0.2 * (k + 1)) / named.length;
  }
  stops.forEach((s, i) => { const b = new Builder(map, rng, s.x, padY[named.length + i], s.z, s.yaw); if (s.edge) B.outpost(b, (i + seed) % 4, id === "desert"); else B.wayside(b, (i * 5 + seed) % 6, id === "desert"); });
  sites.forEach((s, i) => { buildSite(new Builder(map, rng, s.x, padY[named.length + stops.length + i], s.z, s.yaw), id, s.kind); map.sites.push({ kind: s.kind, x: s.x, z: s.z, r: s.r, yaw: s.yaw }); });
  // They have random numbers of their own, so nothing else on the map changes with them.
  bigs.forEach((q, i) => {
    const from = map.lootSpots.length; LANDMARKS[q.id].build(new Builder(map, makeRng(seed + 300 + i), q.x, padY[named.length + stops.length + sites.length + i], q.z, q.yaw));
    for (let k = from; k < map.lootSpots.length; k++) map.lootSpots[k].rich = true;
  });
  villages.forEach((v, i) => B.cluster(new Builder(map, makeRng(seed + 500 + i), v.x, padY[named.length + stops.length + sites.length + bigs.length + i], v.z, v.yaw), i));
  // What would stand where a big place is now goes to a map nobody sees, so the rest of the city stays as it was.
  const lost = new Builder({ ...map, boxes: [], cyls: [], gables: [], props: [], trees: [], rocks: [], bushes: [], tall: [], lootSpots: [], doors: [], ladders: [], parks: [], sites: [] } as GameMap, rng, 0, rec.padMin, 0, 0);
  rec.extra?.(new Builder(map, rng, 0, rec.padMin, 0, 0), rng, lay, (x, z) => (!big && bigs.some((q) => Math.max(Math.abs(q.x - x), Math.abs(q.z - z)) < 1.5 * BLOCK - 7) ? lost : null));
  map.bridges.forEach((q, i) => B.bridge(new Builder(map, rng, q.ax, q.y, q.az, Math.atan2(-(q.bz - q.az), q.bx - q.ax)), Math.hypot(q.bx - q.ax, q.bz - q.az), q.y + (river_?.deep ?? 0) + 1, (i + seed) % 2 === 0));
  yield 0.62;

  // 4. vegetation and rocks
  const slope = (x: number, z: number) => Math.hypot(map.height(x + 1.5, z) - map.height(x - 1.5, z), map.height(x, z + 1.5) - map.height(x, z - 1.5)) / 3;
  // Turned and bent before it is looked up, or the edges of the woods would follow the squares of the noise.
  const forestAt = (px: number, pz: number) => {
    const x = px * 0.8 + pz * 0.6 + noise2(px * 0.021, pz * 0.021, seed + 72) * 24, z = pz * 0.8 - px * 0.6 + noise2(px * 0.021, pz * 0.021, seed + 73) * 24;
    return smoothstep(-0.12, 0.3, noise2(x * 0.017, z * 0.017, seed + 70) + noise2(x * 0.05, z * 0.05, seed + 71) * 0.35);
  };
  if (rec.trees || rec.bushes) for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) forest[gi(ix, iz)] = forestAt(at(ix), at(iz)) * (1 - pad[gi(ix, iz)]) * Math.min(1, rec.spread[1] + 0.1);

  const taken = new Map<number, [number, number, number][]>();
  const cellKey = (x: number, z: number) => Math.floor((x + 900) / 8) * 1000 + Math.floor((z + 900) / 8);
  const free = (x: number, z: number, r: number) => {
    for (let dx = -8; dx <= 8; dx += 8) for (let dz = -8; dz <= 8; dz += 8)
      for (const [ox, oz, or] of taken.get(cellKey(x + dx, z + dz)) ?? []) if (Math.hypot(ox - x, oz - z) < r + or) return false;
    return true;
  };
  const take = (x: number, z: number, r: number) => { const k = cellKey(x, z), l = taken.get(k); if (l) l.push([x, z, r]); else taken.set(k, [[x, z, r]]); };
  // Nothing grows against a wall, where it would close a door or a window.
  for (const b of map.boxes) if (b.solid && !b.weak && b.hy > 0.35 && !(town && Math.hypot(b.x, b.z) < CITY)) {
    const l = Math.max(b.hx, b.hz), w = Math.min(b.hx, b.hz, 3), [ux, uz] = b.hx > b.hz ? [b.c, -b.s] : [b.s, b.c];
    for (let d = -l; d <= l + 0.01; d += Math.max(0.5, Math.min(2, l))) take(b.x + ux * d, b.z + uz * d, w + 1.1);
  }
  const inPoi = (x: number, z: number, m: number) => (town && Math.hypot(x, z) < CITY + 12) || pois.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + m);
  const onRoad = (x: number, z: number) => sampleGrid(grid, road, x, z) > 0.05;
  const spot = (R: number): [number, number, number] => { const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * R, x = Math.cos(a) * d, z = Math.sin(a) * d; return [x, z, map.height(x, z)]; };
  const reach = radius;

  const stop = map.rocks.length + rec.rocks;
  for (let i = 0; i < rec.rocks * 5 && map.rocks.length < stop; i++) {
    const [x, z, y] = spot(reach), s = rng.chance(0.28) ? rng.range(1.5, id === "island" ? 2.9 : 3.6) : rng.range(0.5, 1.2);
    if (y < 0.4 || dry(x, z) < 0.5 || inPoi(x, z, 3) || onRoad(x, z) || !free(x, z, s + 0.8)) continue;
    take(x, z, s); ground.rock(x, z, s);
  }
  yield 0.68;
  for (let i = 0, n = 0; i < rec.trees * 9 && n < rec.trees; i++) {
    const [x, z, y] = spot(reach - 5), f = forestAt(x, z);
    if (y < rec.minY || y > (rec.treeLine ?? 1e9) + rng.range(-5, 3) || dry(x, z) < 0.9 || inPoi(x, z, 1) || onRoad(x, z) || slope(x, z) > 0.75 || !rng.chance(rec.spread[0] + f * rec.spread[1]) || !free(x, z, 1.5)) continue;
    take(x, z, 0.9); n++;
    ground.tree(x, z, rec.tree(y, noise2(x * 0.012, z * 0.012, seed + 90) + rng.range(-0.25, 0.25)), rng.range(0.8, 1.3));
  }
  yield 0.76;
  for (let i = 0, n = 0; i < rec.bushes * 8 && n < rec.bushes; i++) {
    const [x, z, y] = spot(reach - 7);
    if (y < rec.minY - 0.3 || dry(x, z) < 0.8 || inPoi(x, z, -2) || onRoad(x, z) || !rng.chance(0.2 + forestAt(x, z) * 0.6) || !free(x, z, 0.5)) continue;
    ground.bush(x, z, rng.range(0.6, 1.25)); n++;
  }
  const [patches, r0, r1, density] = rec.tall;
  for (let i = 0, n = 0; i < patches * 12 && n < patches; i++) {
    const [x, z, y] = spot(radius - 12), r = rng.range(r0, r1);
    if (y < rec.minY || y > (rec.treeLine ?? 1e9) - 4 || dry(x, z) < 0.9 || inPoi(x, z, r) || onRoad(x, z) || slope(x, z) > 0.5 || forestAt(x, z) > 0.75) continue;
    ground.tall(x, z, r, density); n++;
  }
  map.tall = map.tall.filter((t) => dry(t.x, t.z) > 0.8 && sampleGrid(grid, road, t.x, t.z) < 0.2);
  yield 0.82;
  // Vehicles wait at the roadside, now on one side and now on the other. There are far more of these places than vehicles, and every
  // match picks others. Yards that lie away from any road are left out.
  const byRoad = (x: number, z: number) => onRoad(x, z) || RING.some(([a, c]) => onRoad(x + a * 4, z + c * 4) || onRoad(x + a * 8, z + c * 8));
  map.parks = map.parks.filter((p) => byRoad(p.x, p.z));
  map.roads.forEach((pts, ri) => {
    let gone = 26 + ((ri * 17) % 20), side = ri % 2 ? 1 : -1;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az); if (l < 0.01) continue;
      const dx = (bx - ax) / l, dz = (bz - az) / l;
      for (gone -= l; gone <= 0; gone += 42) {
        const x = bx + dx * gone - dz * 3 * side, z = bz + dz * gone + dx * 3 * side; side = -side;
        if (dry(x, z) > 0.99 && shore(x, z) > 14 && map.parks.every((p) => Math.hypot(p.x - x, p.z - z) > 14)) map.parks.push({ x, y: map.height(x, z), z, yaw: Math.atan2(-dx, -dz) });
      }
    }
  });
  for (const p of map.parks) p.y = Math.max(p.y, map.height(p.x, p.z));
  // rubble and furniture are placed at random, so drop any spot they landed on
  const near = new Map<number, GameMap["boxes"]>(), cell = (v: number) => Math.floor(v / 4);
  for (const b of map.boxes) {
    if (!b.solid) continue;
    const r = Math.hypot(b.hx, b.hz) + 0.1;
    for (let i = cell(b.x - r); i <= cell(b.x + r); i++) for (let k = cell(b.z - r); k <= cell(b.z + r); k++) { const key = i * 4096 + k, l = near.get(key); if (l) l.push(b); else near.set(key, [b]); }
  }
  map.lootSpots = map.lootSpots.filter((s) => !near.get(cell(s.x) * 4096 + cell(s.z))?.some((b) => {
    const dx = s.x - b.x, dz = s.z - b.z;
    return Math.abs(s.y + 0.3 - b.y) < b.hy && Math.abs(dx * b.c - dz * b.s) < b.hx + 0.05 && Math.abs(dx * b.s + dz * b.c) < b.hz + 0.05;
  }));
  // items belong in buildings: only keep spots with a roof over them and walls around them
  map.lootSpots = map.lootSpots.filter((s) => indoors(near, s));
  // The big places keep up to this many finds each, spread over all their rooms.
  for (const q of bigs) {
    const mine = map.lootSpots.filter((s) => s.rich && off(q, s.x, s.z) < 3), keep = 46; if (mine.length <= keep) continue;
    const lose = new Set(mine.filter((_, i) => Math.floor((i * keep) / mine.length) === Math.floor(((i + 1) * keep) / mine.length))); map.lootSpots = map.lootSpots.filter((s) => !lose.has(s));
  }
  // a city has more rooms than a match needs items
  const room = part?.spots ?? MAX_SPOTS[size], many = map.lootSpots.filter((s) => !s.rich).length;
  if (many > room) map.lootSpots = map.lootSpots.filter((s, i) => s.rich || Math.floor((i * room) / many) !== Math.floor(((i + 1) * room) / many));
  return map;
}

const RING = Array.from({ length: 8 }, (_, i) => [Math.cos(i * 0.785 + 0.2), Math.sin(i * 0.785 + 0.2)]);
/** Whether a spot is inside a building: something overhead, and walls in most directions. */
function indoors(near: Map<number, GameMap["boxes"]>, s: { x: number; y: number; z: number }) {
  const cell = (v: number) => Math.floor(v / 4), cx = cell(s.x), cz = cell(s.z);
  if (!near.get(cx * 4096 + cz)?.some((b) => b.y - b.hy > s.y + 1.6 && rayBox(b, s.x, s.y + 1.5, s.z, 0, 1, 0) < 14)) return false;
  const round = new Set<GameMap["boxes"][number]>();
  for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) for (const b of near.get((cx + i) * 4096 + cz + k) ?? []) if (b.y - b.hy < s.y + 0.6 && b.y + b.hy > s.y + 0.6) round.add(b);
  let walls = 0;
  for (const [dx, dz] of RING) for (const b of round) if (rayBox(b, s.x, s.y + 0.6, s.z, dx, 0, dz) < 16) { walls++; break; }
  return walls >= 5;
}

export function buildMap(id: MapId = "island", size: MapSize = "L"): GameMap {
  const steps = buildSteps(id, size);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

const worlds = new Map<string, World>();
/** Worlds never change once built, so every room and every match on a map shares one. */
export function getWorld(id: MapId, size: MapSize = "L"): World {
  const key = mapKey(id, size);
  let w = worlds.get(key);
  if (!w) worlds.set(key, (w = new World(buildMap(id, size))));
  return w;
}
export const hasWorld = (id: MapId, size: MapSize) => worlds.has(mapKey(id, size));
/** A map as plain data, which can travel between threads. */
export type PackedMap = Omit<GameMap, "height">;
export function packMap({ height: _, ...rest }: GameMap): PackedMap { return rest; }
/** Takes in a map that was built elsewhere. */
export function addWorld(id: MapId, size: MapSize, map: PackedMap): World {
  const key = mapKey(id, size), have = worlds.get(key);
  if (have) return have;
  const { grid, heights } = map, w = new World({ ...map, height: (x, z) => sampleGrid(grid, heights, x, z) });
  worlds.set(key, w);
  return w;
}
/** The same, without holding up the page for longer than one stage at a time. */
export async function loadWorld(id: MapId, size: MapSize, onProgress?: (p: number) => void): Promise<World> {
  const key = mapKey(id, size), have = worlds.get(key);
  if (have) { onProgress?.(1); return have; }
  const steps = buildSteps(id, size);
  for (;;) {
    const s = steps.next();
    if (s.done) { const w = worlds.get(key) ?? new World(s.value); worlds.set(key, w); onProgress?.(1); return w; }
    onProgress?.(s.value);
    await new Promise((r) => setTimeout(r));
  }
}
