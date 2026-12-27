import * as B from "./buildings";
import { CELL, GRID_N, MAP_HALF } from "./constants";
import { Builder, gi, sampleGrid, type GameMap, type TreeKind } from "./map";
import { MAPS, type MapId, type MapInfo } from "./maps";
import { World, rayBox } from "./physics";
import { fbm, lerp, makeRng, noise2, smoothstep, type Rng } from "./rng";

type Build = (b: Builder, r: Rng) => void;
interface Recipe {
  /** untouched ground height */
  raw(x: number, z: number, seed: number): number;
  /** 0 where water must stay water, so pads and roads leave it alone */
  dry?(x: number, z: number): number;
  /** one per place, in the order of MapInfo.places */
  builds: Build[];
  /** everything outside the named places */
  extra?: Build;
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
const MAX_SPOTS = 340;

const island: Recipe = {
  raw(x, z, seed) {
    const d = Math.hypot(x, z);
    const coast = 238 + noise2(x * 0.011, z * 0.011, seed + 5) * 26 + noise2(x * 0.035, z * 0.035, seed + 6) * 8;
    let h = 5.5 + fbm(x * 0.0085, z * 0.0085, seed, 5) * 15;
    h += bump(x, z, 28, -165, 26, 52) + bump(x, z, 202, 25, 24, 48) + bump(x, z, -205, -8, 26, 50) + bump(x, z, -58, 128, 15, 34) + bump(x, z, 70, 40, 9, 34) + bump(x, z, -60, -150, 16, 40);
    h = Math.max(h, 2.2 + noise2(x * 0.03, z * 0.03, seed + 9) * 0.6);
    return lerp(-9, h, smoothstep(coast + 16, coast - 34, d));
  },
  builds: [B.fort, B.village, B.hamlet, B.farm, B.garrison, B.radar, B.landing, (b) => B.town(b), B.camp],
  padMin: 3.2, roadMin: 2.4, rocks: 190, trees: 1150, spread: [0.025, 0.9], bushes: 560, tall: [40, 4, 8, 0.7], minY: 2.3,
  tree: (y, n) => (n + y * 0.018 > 0.12 ? 0 : 1),
};

const valley: Recipe = {
  raw(x, z, seed) {
    const d = Math.abs(x - river(z)), R = Math.hypot(x, z);
    let h = 4.4 + fbm(x * 0.009, z * 0.009, seed, 5) * 11 * smoothstep(8, 60, d) + smoothstep(34, 200, d) * 25;
    h += bump(x, z, -120, -110, 9, 46) + bump(x, z, -150, 60, 12, 50) + bump(x, z, 170, 60, 12, 46) + smoothstep(222, 292, R) * 36;
    return lerp(Math.max(h, 1.7), -1.3, smoothstep(17, 8, d + noise2(x * 0.06, z * 0.06, seed + 3) * 2.5));
  },
  dry: (x, z) => smoothstep(15, 22, Math.abs(x - river(z))),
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
    B.camp,
  ],
  padMin: 2.6, roadMin: 1.9, rocks: 150, trees: 1350, spread: [0.02, 1], bushes: 640, tall: [74, 5, 10, 0.7], minY: 1.8,
  tree: (y, n) => (n + y * 0.012 > 0.22 ? 0 : 1),
};

const palms = (b: Builder, list: [number, number][]) => { for (const [x, z] of list) b.tree(x, z, 2, b.rng.range(0.85, 1.2)); };
const desert: Recipe = {
  raw(x, z, seed) {
    const dune = 1 - Math.abs(noise2(x * 0.011 + z * 0.004, z * 0.016, seed + 2)), R = Math.hypot(x, z), m = noise2(x * 0.0115, z * 0.0115, seed + 3) + noise2(x * 0.05, z * 0.05, seed + 4) * 0.12;
    const h = 5 + dune * dune * 6 + fbm(x * 0.012, z * 0.012, seed, 4) * 5 + smoothstep(0.34, 0.52, m) * 11 + smoothstep(0.55, 0.66, m) * 7;
    return Math.max(3, h) + smoothstep(214, 262, R + noise2(x * 0.03, z * 0.03, seed + 8) * 12) * 30;
  },
  builds: [
    (b) => {
      const spots: [number, number, number, number, number][] = [[-26, -24, 0.05, 9, 7], [-8, -30, -0.1, 10, 7.5], [14, -27, 0.1, 9, 7], [32, -16, 1.5, 9.5, 7], [-34, -4, 1.65, 9, 7], [33, 7, 1.6, 9, 7], [-30, 17, 3.2, 10, 7.5], [-9, 31, 3.1, 9, 7], [12, 30, 3.05, 10, 7.5], [28, 25, 2.5, 9, 7]];
      for (const [x, z, y, w, d] of spots) B.mudhouse(b.at(x, z, y), w, d);
      B.tenement(b.at(-8, -8, 0.1), 2, "plaster", 0xe6cda2); B.shop(b.at(13, -8, 0.05), 0x9c5a3a);
      // market stalls round the well
      B.well(b, 2, 9); B.circle(5, 9, (x, z, a, i) => { const s = b.at(x + 2, z + 11, -a); for (const p of [-1.2, 1.2]) for (const q of [-0.8, 0.8]) s.box(p, 0, q, 0.08, 2.2, 0.08, "planks", 0x8f7355, { solid: false }); s.box(0, 2.2, 0, 2.9, 0.05, 2.1, "plaster", [0xa8483a, 0x4b7480, 0xc09a4a, 0x6b7f52, 0xb06a3a][i], { solid: false }); B.counter(s, 0, -0.5, 0, 2.3); });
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
  ],
  padMin: 4, roadMin: 3.4, rocks: 300, trees: 150, spread: [0.1, 0.35], bushes: 330, tall: [30, 3, 5, 0.5], minY: 2,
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
/** Blocks taken up by named places, by grid position. */
const DISTRICTS = new Set(["0,0", "2,-1", "-2,1", "0,2", "-1,-2", "2,2"]);
const urban: Recipe = {
  raw: (x, z, seed) => 4 + smoothstep(280, 360, Math.hypot(x, z)) * (6 + noise2(x * 0.02, z * 0.02, seed) * 5),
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
      for (const x of [-11, -6.4, 6.4, 11]) for (const z of [-3, 3]) { B.counter(b, x, z, y, 2.6); b.box(x, y + 2.2, z, 3, 0.05, 2, "plaster", (x + z) % 2 ? 0xa8483a : 0x4b7480, { solid: false }); b.box(x - 1.4, y, z, 0.06, 2.2, 0.06, "metal", 0x8a8f88, { solid: false }); b.box(x + 1.4, y, z, 0.06, 2.2, 0.06, "metal", 0x8a8f88, { solid: false }); }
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
  ],
  extra(b, r) {
    const N = 6;
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
      const x = i * BLOCK, z = j * BLOCK, R = Math.hypot(x, z);
      if (R > 312 || DISTRICTS.has(`${i},${j}`)) continue;
      const c = b.at(x, z, r.int(4) * (Math.PI / 2));
      if (R > 222) { const w = r.range(26, 34); B.sealed(c, w, r.range(24, 32), r.range(14, 36), ...facade(r)); continue; }
      // neighbours never repeat, and the mix favours buildings that can be entered
      cityBlock(c, r, [0, 5, 1, 0, 3, 4, 0, 2, 1][(((i * 2 + j * 5) % 9) + 9) % 9]);
    }
    for (let i = -5; i < 5; i++) for (let j = -5; j <= 5; j++) for (const flip of [false, true]) {
      // along each street between two crossings
      const s = (i + 0.5) * BLOCK, t = j * BLOCK, x = flip ? t : s, z = flip ? s : t, R = Math.hypot(x, z);
      if (R > 255) continue;
      const c = b.at(x, z, flip ? 0 : Math.PI / 2);
      if (R > 218) { B.roadblock(c); continue; }
      if ((i + j * 3 + (flip ? 1 : 0)) % 4 === 0) { c.park(2.4, 0, 0); continue; }
      B.lamp(c, -12, 5.6); B.lamp(c, 12, -5.6, Math.PI);
      if (r.chance(0.75)) B.car(c, r.range(-14, -5), r.pick([-2.6, 2.6]), r.range(-0.3, 0.3), r.pick(CARS));
      if (r.chance(0.5)) B.car(c, r.range(4, 14), r.pick([-2.6, 2.6]), r.range(2.8, 3.5), r.pick(CARS));
      if (r.chance(0.55)) B.barrier(c, r.range(-3, 3), r.range(-3, 3), r.range(0, 3));
      if (r.chance(0.25)) B.sandbags(c, 0, 0, r.pick([0, 1.57]));
    }
  },
  padMin: 4, roadMin: 4, rocks: 0, trees: 0, spread: [0, 0], bushes: 0, tall: [0, 0, 0, 0], minY: 0, tree: () => 1,
};

const mountain: Recipe = {
  raw(x, z, seed) {
    const R = Math.hypot(x, z), ridge = 1 - Math.abs(noise2(x * 0.0085, z * 0.0085, seed + 2));
    let h = 7 + ridge * ridge * 13 + fbm(x * 0.013, z * 0.013, seed, 5) * 9;
    h += bump(x, z, 10, -20, 40, 74) + bump(x, z, -14, 146, 18, 42) + bump(x, z, -118, 44, 10, 50) + smoothstep(206, 286, R + noise2(x * 0.025, z * 0.025, seed + 8) * 14) * 52;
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
    B.camp,
  ],
  padMin: 6, roadMin: 4, rocks: 300, trees: 1250, spread: [0.05, 0.9], bushes: 380, tall: [40, 4, 7, 0.65], minY: 2, treeLine: 36,
  tree: () => 0,
};

export const RECIPES: Record<MapId, Recipe> = { island, valley, desert, urban, mountain };

/** Builds a map in stages, handing back progress from 0 to 1 so a page can breathe in between. */
export function* buildSteps(id: MapId): Generator<number, GameMap> {
  const info: MapInfo = MAPS[id], base = RECIPES[id], { seed, radius, scale } = info, N = GRID_N, area = scale * scale;
  // Recipes are written at a small scale: ground shapes stretch to the size of the map, buildings do not.
  const rec: Recipe = {
    ...base, raw: (x, z, s) => base.raw(x / scale, z / scale, s), dry: base.dry && ((x, z) => base.dry!(x / scale, z / scale)),
    rocks: base.rocks * area * 0.75, trees: base.trees * area * 0.8, bushes: base.bushes * area * 0.75, tall: [base.tall[0] * area * 0.6, base.tall[1], base.tall[2], base.tall[3]],
  };
  const named = info.places.map(([name, x, z, r, blend]) => ({ name, x, z, r, blend })), pois = [...named];
  const heights = new Float32Array(N * N), road = new Float32Array(N * N), pad = new Float32Array(N * N), forest = new Float32Array(N * N);
  const at = (i: number) => i * CELL - MAP_HALF;
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) heights[gi(ix, iz)] = rec.raw(at(ix), at(iz), seed);
    if (iz % 48 === 47) yield 0.05 + (iz / N) * 0.15;
  }
  const map: GameMap = {
    id, radius, top: 0, heights, road, pad, forest, boxes: [], cyls: [], gables: [], props: [], trees: [], rocks: [], bushes: [], tall: [],
    pois: named.map(({ name, x, z, r }) => ({ name, x, z, r })), roads: [], trails: [], lootSpots: [], doors: [], ladders: [], parks: [],
    height: (x, z) => sampleGrid(heights, x, z),
  };
  const dry = rec.dry ?? (() => 1);

  const line = ([a, b]: [number, number], salt: number, wander: number) => {
    const A = pois[a], Z = pois[b], len = Math.hypot(Z.x - A.x, Z.z - A.z), n = Math.ceil(len / 2), nx = -(Z.z - A.z) / len, nz = (Z.x - A.x) / len, pts: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, w = Math.sin(t * Math.PI) * noise2(t * 3.1, salt * 7.7, seed + 40) * wander;
      pts.push([lerp(A.x, Z.x, t) + nx * w, lerp(A.z, Z.z, t) + nz * w]);
    }
    return pts;
  };
  // Lone buildings beside the roads, wherever the ground is fairly even and nothing else is near.
  const stops: { x: number; z: number; yaw: number }[] = [];
  info.roads.forEach((pair, ri) => {
    const pts = line(pair, ri, 24);
    for (let i = 20, side = ri % 2 ? 1 : -1; i < pts.length - 20; i += 9) {
      const [x, z] = pts[i], tx = pts[i + 2][0] - pts[i - 2][0], tz = pts[i + 2][1] - pts[i - 2][1], l = Math.hypot(tx, tz), nx = (-tz / l) * side, nz = (tx / l) * side, px = x + nx * 18, pz = z + nz * 18;
      const y = rec.raw(px, pz, seed), flat = [[9, 0], [-9, 0], [0, 9], [0, -9]].every(([a, c]) => Math.abs(rec.raw(px + a, pz + c, seed) - y) < 2.6);
      if (!flat || y < rec.padMin || y > (rec.treeLine ?? 1e9) || dry(px, pz) < 0.999 || Math.hypot(px, pz) > radius - 34) continue;
      if (named.some((p) => Math.hypot(p.x - px, p.z - pz) < p.r + p.blend + 16) || stops.some((p) => Math.hypot(p.x - px, p.z - pz) < 74)) continue;
      // Every other road has to keep its distance too, or it would run through the building.
      if (info.roads.some((q, k) => line(q, k, 24).some(([a, c]) => Math.hypot(a - px, c - pz) < 14.5))) continue;
      stops.push({ x: px, z: pz, yaw: Math.atan2(nx, nz) }); side = side > 0 ? -1 : 1;
    }
  });
  for (const s of stops) pois.push({ name: "", x: s.x, z: s.z, r: 11, blend: 9 });

  // 1. level the ground under each location
  const padY = pois.map((p) => Math.max(rec.padMin, rec.raw(p.x, p.z, seed)));
  for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
    const x = at(ix), z = at(iz), i = gi(ix, iz);
    pois.forEach((p, k) => {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d > p.r + p.blend) return;
      const t = (1 - smoothstep(p.r, p.r + p.blend, d)) * dry(x, z);
      heights[i] = lerp(heights[i], padY[k], t);
      pad[i] = Math.max(pad[i], (1 - smoothstep(p.r * 0.7, p.r + 6, d)) * dry(x, z));
    });
    if (id === "urban") {
      pad[i] = 1;
      const off = (v: number) => Math.abs(v - (Math.round(v / BLOCK - 0.5) + 0.5) * BLOCK);
      road[i] = Math.max(1 - smoothstep(4.5, 6.2, off(x)), 1 - smoothstep(4.5, 6.2, off(z)));
    }
  }
  yield 0.25;

  // 2. roads: wandering centre line, smoothed height profile, carved into the grid
  const best = new Float32Array(N * N).fill(1e9), target = new Float32Array(N * N);
  const stamp = (pts: [number, number][], R: number, f: (k: number, d: number, i: number) => void) => pts.forEach(([x, z], i) => {
    const x0 = Math.floor((x - R + MAP_HALF) / CELL), x1 = Math.ceil((x + R + MAP_HALF) / CELL), z0 = Math.floor((z - R + MAP_HALF) / CELL), z1 = Math.ceil((z + R + MAP_HALF) / CELL);
    for (let iz = Math.max(0, z0); iz <= Math.min(N - 1, z1); iz++) for (let ix = Math.max(0, x0); ix <= Math.min(N - 1, x1); ix++) f(gi(ix, iz), Math.hypot(at(ix) - x, at(iz) - z), i);
  });
  const decks: [number, number][][] = [], deckY: number[][] = [];
  info.roads.forEach((pair, ri) => {
    const pts = line(pair, ri, 24), n = pts.length - 1, ys = pts.map(([x, z]) => Math.max(rec.roadMin, map.height(x, z)));
    for (let pass = 0; pass < 14; pass++) for (let i = 1; i < n; i++) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
    map.roads.push(pts); decks.push(pts); deckY.push(ys);
    stamp(pts, 11, (k, d, i) => { if (d < best[k]) { best[k] = d; target[k] = ys[i]; } });
  });
  for (let i = 0; i < N * N; i++) {
    if (best[i] > 11) continue;
    const keep = dry(at(i % N), at(Math.floor(i / N)));
    road[i] = (1 - smoothstep(1.6, 4.4, best[i])) * keep;
    heights[i] = lerp(heights[i], target[i], (1 - smoothstep(3, 11, best[i])) * (1 - pad[i]) * keep);
  }
  info.trails.forEach((pair, ti) => {
    const pts = line(pair, ti + 30, 40);
    map.trails.push(pts);
    stamp(pts, 3, (k, d) => { road[k] = Math.max(road[k], (1 - smoothstep(0.6, 2.8, d)) * 0.62 * dry(at(k % N), at(Math.floor(k / N)))); });
  });
  yield 0.35;

  // 3. buildings, and a plank bridge wherever a road meets water
  const rng = makeRng(seed + 11), ground = new Builder(map, rng);
  for (const [k, p] of named.entries()) { rec.builds[k](new Builder(map, rng, p.x, padY[k], p.z, 0), rng); yield 0.35 + (0.2 * (k + 1)) / named.length; }
  stops.forEach((s, i) => B.wayside(new Builder(map, rng, s.x, padY[named.length + i], s.z, s.yaw), (i * 5 + seed) % 6, id === "desert"));
  rec.extra?.(new Builder(map, rng, 0, rec.padMin, 0, 0), rng);
  decks.forEach((pts, ri) => pts.forEach(([x, z], i) => {
    if (i === 0 || i === pts.length - 1 || dry(x, z) > 0.97 || map.boxes.some((q) => q.mat === "planks" && q.hx === 1.2 && Math.hypot(q.x - x, q.z - z) < 1.6)) return;
    const [ax, az] = pts[i - 1], [cx, cz] = pts[i + 1], yaw = Math.atan2(-(cz - az), cx - ax), b = ground.at(x, z, yaw), y = Math.max(rec.roadMin, deckY[ri][i]);
    b.box(0, y - 0.3, 0, 2.4, 0.32, 5, "planks", 0xa98b62);
    for (const s of [-1, 1]) {
      b.box(0, y + 0.85, s * 2.42, 2.4, 0.1, 0.08, "planks", 0x9a8262, { solid: false }); b.box(0, y, s * 2.42, 0.12, 0.9, 0.12, "planks", 0x9a8262, { solid: false });
      b.box(0, y, s * 2.42, 2.4, 0.95, 0.1, "planks", 0xffffff, { vis: false, soft: true });
      if (i % 2) b.box(0, y - 3.6, s * 2, 0.35, 3.4, 0.35, "planks", 0x8a7050);
    }
  }));
  yield 0.62;

  // 4. vegetation and rocks
  const slope = (x: number, z: number) => Math.hypot(map.height(x + 1.5, z) - map.height(x - 1.5, z), map.height(x, z + 1.5) - map.height(x, z - 1.5)) / 3;
  const forestAt = (x: number, z: number) => smoothstep(-0.12, 0.3, noise2(x * 0.017, z * 0.017, seed + 70) + noise2(x * 0.05, z * 0.05, seed + 71) * 0.35);
  if (rec.trees || rec.bushes) for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) forest[gi(ix, iz)] = forestAt(at(ix), at(iz)) * (1 - pad[gi(ix, iz)]) * Math.min(1, rec.spread[1] + 0.1);

  const taken = new Map<number, [number, number, number][]>();
  const cellKey = (x: number, z: number) => Math.floor((x + 600) / 8) * 1000 + Math.floor((z + 600) / 8);
  const free = (x: number, z: number, r: number) => {
    for (let dx = -8; dx <= 8; dx += 8) for (let dz = -8; dz <= 8; dz += 8)
      for (const [ox, oz, or] of taken.get(cellKey(x + dx, z + dz)) ?? []) if (Math.hypot(ox - x, oz - z) < r + or) return false;
    return true;
  };
  const take = (x: number, z: number, r: number) => { const k = cellKey(x, z), l = taken.get(k); if (l) l.push([x, z, r]); else taken.set(k, [[x, z, r]]); };
  const inPoi = (x: number, z: number, m: number) => pois.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + m);
  const onRoad = (x: number, z: number) => sampleGrid(road, x, z) > 0.05;
  const spot = (R: number): [number, number, number] => { const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * R, x = Math.cos(a) * d, z = Math.sin(a) * d; return [x, z, map.height(x, z)]; };
  // Inland maps carry their scenery past the edge of play; the island ends at its beach.
  const reach = id === "island" ? 245 * scale : radius + 24;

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
  map.tall = map.tall.filter((t) => dry(t.x, t.z) > 0.8 && sampleGrid(road, t.x, t.z) < 0.2);
  yield 0.82;
  // vehicles wait at the road just outside each place, and here and there along the way
  map.roads.forEach((pts) => {
    const off = (i: number) => { const [x, z] = pts[i], [ax, az] = pts[Math.max(0, i - 1)], [cx, cz] = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(cx - ax, cz - az) || 1; const px = x - ((cz - az) / l) * 3, pz = z + ((cx - ax) / l) * 3; if (dry(px, pz) > 0.99) map.parks.push({ x: px, y: map.height(px, pz), z: pz, yaw: Math.atan2(-(cx - ax), -(cz - az)) }); };
    const out = pts.findIndex(([x, z]) => !inPoi(x, z, 4)), back = pts.length - 1 - [...pts].reverse().findIndex(([x, z]) => !inPoi(x, z, 4));
    if (out > 0) off(out); if (back > out + 40) off(back); if (back > out + 90) off(Math.round((out + back) / 2));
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
  // a city has more rooms than a match needs items
  if (map.lootSpots.length > MAX_SPOTS) { const n = map.lootSpots.length; map.lootSpots = map.lootSpots.filter((_, i) => Math.floor((i * MAX_SPOTS) / n) !== Math.floor(((i + 1) * MAX_SPOTS) / n)); }
  for (const h of heights) if (h > map.top) map.top = h;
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

export function buildMap(id: MapId = "island"): GameMap {
  const steps = buildSteps(id);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

const worlds = new Map<MapId, World>();
/** Worlds never change once built, so every room and every match on a map shares one. */
export function getWorld(id: MapId): World {
  let w = worlds.get(id);
  if (!w) worlds.set(id, (w = new World(buildMap(id))));
  return w;
}
/** The same, without holding up the page for longer than one stage at a time. */
export async function loadWorld(id: MapId, onProgress?: (p: number) => void): Promise<World> {
  const have = worlds.get(id);
  if (have) { onProgress?.(1); return have; }
  const steps = buildSteps(id);
  for (;;) {
    const s = steps.next();
    if (s.done) { const w = worlds.get(id) ?? new World(s.value); worlds.set(id, w); onProgress?.(1); return w; }
    onProgress?.(s.value);
    await new Promise((r) => setTimeout(r));
  }
}
