import * as B from "./buildings";
import type { Builder, MatId } from "./map";
import type { MapId } from "./maps";

/** The small places between the named ones: a few homes, a field, ruins, a cave. Each fills a circle of radius `r`. */
export type SiteKind = "homes" | "pair" | "field" | "ruins" | "cave" | "graveyard" | "campsite" | "range" | "quarry" | "convoy" | "stones" | "woodyard" | "radio" | "dugout" | "orchard" | "oasis";
interface Look { dusty: boolean; stone: number; tree: 0 | 1 | 2 }

const wild = (b: Builder, list: [number, number][], kind: 0 | 1 | 2) => { for (const [x, z] of list) b.tree(x, z, kind, b.rng.range(0.85, 1.2)); };
const home = (b: Builder, look: Look, small = false) => (look.dusty ? B.mudhouse(b, small ? 8.5 : 10, small ? 7 : 7.5) : B.house(b, small ? 9 : 10, small ? 7 : 7.4));
const hay = (b: Builder, x: number, z: number) => { b.prop("hay", x, 0, z, b.rng.range(0, 3)); b.cyl(x, 0, z, 0.85, 1.35); };

/** One room, one door, two windows. */
function cabin(b: Builder, mat: MatId, tint: number, roof: MatId = "corrugated", w = 5.6, d = 4.8) {
  const y = 0.2, h = 2.7, t = 0.22;
  b.box(0, -1.5, 0, w + 0.2, 1.5 + y, d + 0.2, "concrete", 0xb6b2a8);
  b.wall("x", -d / 2, -w / 2, w / 2, y, h, t, mat, tint, [[-w / 5, 1.3, 0, 2.2]]); b.wall("x", d / 2, -w / 2, w / 2, y, h, t, mat, tint, [[0, 1.3, 0.95, 2]]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, mat, tint); b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, mat, tint, [[0, 1.2, 0.95, 2]]);
  b.gable(w + 0.7, y + h, 1.1, d + 0.8, roof, 0xa39c92, mat, tint);
  B.locker(b, -w / 2 + 0.45, d / 2 - 0.9, y, Math.PI / 2); b.loot(-0.6, y, 0.3); b.loot(w / 2 - 1, y, 0.6);
}

/** A wall that has mostly come down: every length is a different height. */
function broken(b: Builder, x0: number, z0: number, x1: number, z1: number, tall: number, tint: number) {
  const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 1.5)), yaw = Math.atan2(-(z1 - z0), x1 - x0);
  for (let i = 0; i < n; i++) {
    if (b.rng.chance(0.16)) continue;
    const t = (i + 0.5) / n;
    b.box(x0 + (x1 - x0) * t, -0.6, z0 + (z1 - z0) * t, l / n + 0.02, 0.6 + b.rng.range(0.6, tall), 0.7, "brick", tint, { yaw });
  }
}

/** A stone arch wide enough to run through. */
function arch(b: Builder, x: number, z: number, yaw: number, tint: number) {
  const a = b.at(x, z, yaw);
  for (const s of [-1, 1]) a.box(s * 1.7, -0.6, 0, 0.9, 4, 0.9, "brick", tint);
  a.box(0, 3.4, 0, 4.7, 0.8, 1, "brick", tint);
}

/**
 * A cave: a passage with a bend and a chamber off it, open at both ends, under a heap of boulders. The ground cannot have holes in
 * it, so the inside is built from rough stone slabs and the boulders cover them.
 */
function cave(b: Builder, look: Look) {
  const st = look.stone, H = 2.75, r = b.rng, shade = () => { const k = r.range(0.86, 1.06), c = (v: number) => Math.min(255, Math.round(v * k)); return (c(st >> 16) << 16) | (c((st >> 8) & 255) << 8) | c(st & 255); };
  /** Wall between two corners, in slabs of uneven depth that lean out of line. */
  const side = (x0: number, z0: number, x1: number, z1: number) => {
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 2)), yaw = Math.atan2(-(z1 - z0), x1 - x0);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; b.box(x0 + (x1 - x0) * t, -1, z0 + (z1 - z0) * t, l / n + 0.5, H + 1.2, 1.2 + r.range(0, 0.5), "stone", shade(), { yaw: yaw + r.range(-0.07, 0.07) }); }
  };
  // passage from -x, past the chamber on +z, then out through -z at the far end
  side(-8, -2.7, 2.6, -2.7); side(-8, 2.7, -3, 2.7); side(-3.4, 2.6, -3.4, 8); side(-3.4, 8.2, 6, 8.2); side(6.4, 8, 6.4, -7.5); side(2.4, -2.9, 2.4, -7.5);
  for (const [x, z, w, d] of [[-5.7, 0, 5.4, 6.4], [-0.4, -0.4, 5.8, 6], [4.6, -0.2, 5, 6.2], [4.4, -5.2, 5, 5], [0, 5.4, 7.6, 6.6], [5, 5.4, 4, 6.6]]) b.box(x, H + r.range(-0.06, 0.06), z, w, 1, d, "stone", shade());
  // fallen stone to hide behind
  b.rock(-1.6, 5.8, 0.8); b.rock(4.9, 1.2, 0.7); b.rock(-4.6, -1.5, 0.5); B.crates(b.at(3.4, 6.2, 0.2));
  b.loot(-0.4, 0, 3.6); b.loot(1.4, 0, 6.4); b.loot(3.2, 0, 0); b.loot(-3, 0, 0.6); b.loot(4.2, 0, 3.6);
  // bulges along the inside, so no wall runs straight
  for (const [x, z, s] of [[-6.3, -3, 1.05], [-3.6, -3.05, 1.2], [-0.6, -3.1, 1.1], [1.9, -3.2, 0.9], [-4.6, 3.1, 1.1], [-3.7, 4.6, 1.1], [-3.5, 7.4, 1.3], [-0.4, 8.5, 1.2], [2.4, 8.6, 1.4], [5.7, 7.9, 1.4], [6.7, 4.4, 1.2], [6.8, 1.9, 1.1], [6.7, -1.6, 1.15], [6.8, -5, 1.1], [2, -5.2, 0.9]]) b.boulder(x, 0.5, z, s, 1.9 / s, -0.5);
  // the hill over it
  for (const [x, z, s, t] of [
    [-6.9, -5, 2.5, 1.75], [-3.4, -5.6, 2.9, 1.6], [0, -5.9, 2.4, 1.9], [-0.8, -8.6, 2.4, 1.1], [-7, 5, 2.4, 1.8], [-6.6, 8.4, 2.9, 1.35], [-3.4, 11.2, 2.8, 1.5], [0.6, 11.3, 2.8, 1.6], [4.4, 11.2, 2.8, 1.5], [8.6, 10, 2.8, 1.3], [9.2, 6.6, 2.7, 1.7],
    [9.2, 3, 2.7, 1.6], [9.2, -0.6, 2.8, 1.6], [9, -4, 2.5, 1.7], [8.8, -7, 2.3, 1.6], [0.6, -7.8, 2.1, 1.7], [12.4, 1, 2.4, 0.9], [-9.4, 7.4, 1.6, 0.8], [11.6, -5, 1.8, 0.9], [-10.2, -5.4, 1.5, 0.8],
  ]) b.rock(x, z, s, t);
  for (const [x, z, s, t] of [
    [-7.2, -1.4, 2.2, 0.62], [-7.1, 1.5, 2.1, 0.6], [-4.6, 0, 2.8, 0.66], [-1.6, -1.4, 2.8, 0.72], [1.4, 0.8, 3, 0.85], [-1.6, 3.6, 2.7, 0.75], [-1.2, 6.8, 2.7, 0.7], [2, 5, 3, 0.95], [4.6, 7, 2.6, 0.72], [5, 2.6, 2.9, 0.85], [4.9, -1.2, 2.8, 0.75], [4.4, -4.2, 2.5, 0.66], [3.4, -6.7, 1.9, 0.62], [5.6, -6.6, 2, 0.6],
  ]) b.boulder(x, H + 0.55 + s * t * 0.72, z, s, t, H + 0.9);
  b.bush(-10, 3.4); b.bush(2, -10.6); b.tall(-11, -6, 2.5);
}

const SITES: Record<SiteKind, { r: number; build(b: Builder, k: Look): void }> = {
  homes: { r: 18, build(b, k) {
    home(b.at(-9, -6, 0.15), k); home(b.at(8, -8, -0.25), k, true); home(b.at(1, 10, 3.05), k, true);
    B.well(b, -1, 0); b.lowWall(-11, 5, 6, 1.4, k.dusty ? "plaster" : "brick", k.dusty ? 0xdfc094 : 0xd8cdbf); if (!k.dusty) { b.fence(13, -2, 14, 9); b.fence(-16, 4, -10, 13); }
    B.car(b, 9, 3, 0.4, 0x6f6a48); B.crates(b.at(-6, 14)); wild(b, [[-14, 9], [14, 12]], k.tree); b.park(0, -14, Math.PI / 2);
  } },
  pair: { r: 14, build(b, k) {
    home(b.at(-6.5, -3, 0.1), k); if (k.dusty) home(b.at(8, 4, 1.6), k, true); else cabin(b.at(7, 5, -0.3), "planks", 0xb09a7c);
    if (k.dusty) wild(b, [[-8, 9], [3, -10]], 2); else { B.logs(b, -5, 7, 0.2); b.fence(1, -10, 11, -5); hay(b, 3, 9); }
    b.park(5, -5, 0.3);
  } },
  field: { r: 22, build(b, k) {
    // two plots of standing crop with a cart track between them
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.row(-16, s * (4 + i * 2.2), k.dusty ? 4 : 5, s * (4 + i * 2.2), 0.75);
    b.fence(-18, -17, 7, -17); b.fence(-18, 17, 7, 17); b.fence(-18, -17, -18, -3); b.fence(-18, 3, -18, 17);
    cabin(b.at(12, -9, -0.2), k.dusty ? "plaster" : "planks", k.dusty ? 0xe8cfa6 : 0x9c5a45); B.shed(b.at(13, 6, Math.PI / 2 + 0.05), 9, 6);
    // scarecrow
    const s = b.at(-6, 0, 0.5); s.box(0, -0.4, 0, 0.1, 2.3, 0.1, "planks", 0x8f7355, { solid: false }); s.box(0, 1.3, 0, 1.5, 0.09, 0.09, "planks", 0x8f7355, { solid: false }); s.box(0, 0.85, 0, 0.5, 0.65, 0.22, "plaster", 0x7a4c3c, { solid: false }); s.box(0, 1.6, 0, 0.26, 0.3, 0.26, "plaster", 0xd8c08a, { solid: false });
    hay(b, 8, 13); hay(b, 9.6, 14.2); hay(b, -11, 0); b.park(8.5, -1, 0);
  } },
  ruins: { r: 18, build(b, k) {
    const t = k.dusty ? 0xdcc296 : 0xbab4a8;
    // the hall, its arches and what is left of the outer wall
    broken(b, -13, -10, 8, -10, 3.4, t); broken(b, -13, -10, -13, 9, 3, t); broken(b, 13, -4, 13, 10, 2.6, t); broken(b, -9, 12, 9, 13, 2.2, t);
    arch(b, -4, -3, 0, t); arch(b, -4, 3, 0, t); arch(b, 10.6, -8, 0.7, t);
    for (const [x, z, h] of [[1, -4, 4.2], [5, -4, 1.4], [1, 4, 2.4], [5, 4, 4.2], [9, 4, 1]]) { b.box(x, -0.5, z, 0.85, h + 0.5, 0.85, "brick", t); b.box(x, -0.1, z, 1.25, 0.4, 1.25, "concrete", t); }
    B.ruin(b.at(-8, 6.4, 0.1), 7, 5);
    // one corner still has its roof
    const q = b.at(6.5, 9, 0); q.box(0, -1, 0, 6, 1.2, 5, "concrete", t); q.wall("x", 2.4, -3, 3, 0.2, 2.8, 0.6, "brick", t); q.wall("z", 2.7, -2.5, 2.1, 0.2, 2.8, 0.6, "brick", t, [[0, 1.2, 0.95, 2]]); q.wall("z", -2.7, -2.5, 2.1, 0.2, 2.8, 0.6, "brick", t); q.wall("x", -2.4, -2.4, 2.4, 0.2, 2.8, 0.6, "brick", t, [[-0.4, 2, 0, 2.3]]); q.box(0, 3, 0, 6.3, 0.35, 5.3, "concrete", t);
    q.loot(-1.4, 0.2, 0.6); q.loot(1.2, 0.2, 0.8); q.loot(1.4, 0.2, -1);
    b.box(-1, -0.2, -8, 1.6, 0.8, 1, "brick", t, { yaw: 0.5 }); b.box(3, -0.2, 0.4, 2.2, 0.6, 0.8, "brick", t, { yaw: 1.2 }); b.tall(-9, -5, 3); b.tall(9, 0, 2.5); b.bush(-1, 9); b.bush(12, -10);
    b.park(0, -13.5, Math.PI / 2);
  } },
  cave: { r: 15, build: cave },
  graveyard: { r: 14, build(b, k) {
    const t = 0xb5b2a8;
    for (let i = 0; i < 20; i++) { const x = -8 + (i % 5) * 2.7, z = -7 + Math.floor(i / 5) * 3.4; if (b.rng.chance(0.86)) b.box(x, -0.3, z, 0.8, b.rng.range(1.1, 1.6), 0.2, "concrete", t, { yaw: b.rng.range(-0.18, 0.18) }); }
    cabin(b.at(7.5, 5.5, 0), "brick", 0xbab4a8, "roof", 5, 4.6);
    b.lowWall(-2, -10.5, 17, 0, "brick", 0xbab4a8); b.lowWall(-11, 0, 19, Math.PI / 2, "brick", 0xbab4a8); b.lowWall(-3, 9.5, 14, 0, "brick", 0xbab4a8); b.lowWall(11, -5, 9, Math.PI / 2, "brick", 0xbab4a8);
    wild(b, [[8, -7], [-9, 7]], k.tree); b.tall(-1, 7, 2.5);
  } },
  campsite: { r: 13, build(b, k) {
    B.tent(b.at(-6, 3, 0.7)); B.tent(b.at(5, 5, -0.5));
    B.circle(7, 0.9, (x, z) => b.box(x, -0.1, z - 2, 0.45, 0.4, 0.4, "concrete", 0x77756c)); B.logs(b, 0, -5.4, 0.1); B.logs(b, -4.4, -3, 1.4); B.crates(b.at(8, -3)); wild(b, [[-9, -7], [9, -9], [0, 10]], k.tree); b.park(4, -8, 1.2);
  } },
  range: { r: 20, build(b, k) {
    // firing line under a roof, targets down the field
    for (const x of [-8, -4, 0, 4, 8]) { b.box(x, -0.5, -11, 0.22, 3.5, 0.22, "planks", 0x9c8563); b.box(x, -0.5, -15, 0.22, 3.5, 0.22, "planks", 0x9c8563); }
    b.at(0, -13).gable(18, 3, 1, 5.4, "corrugated", 0x9c9a90, "planks", 0xb09a7c); for (const x of [-6, -2, 2, 6]) b.box(x, -0.2, -10.8, 2.6, 1.25, 0.5, "planks", 0xb09a7c);
    for (const [x, z] of [[-7, 2], [-3, 8], [1, 3], [4, 14], [7, 8], [-6, 15], [0, 17]]) { b.box(x, -0.4, z, 0.1, 1.2, 0.1, "planks", 0x8f7355, { solid: false }); b.box(x, 0.8, z, 0.9, 1, 0.1, "planks", 0xe9e2d0); b.box(x, 1.05, z - 0.06, 0.45, 0.5, 0.04, "plaster", 0xb5432f, { solid: false }); }
    cabin(b.at(13, -10, -Math.PI / 2), "concrete", k.dusty ? 0xe0c9a0 : 0xc9ccc6); B.sandbags(b, -11, 6, 1.5); B.sandbags(b, 11, 4, 1.6); B.barrier(b, -3, 1, 0.1); B.container(b.at(-13, -6, 1.5), 0x59724f); b.loot(-4, 0, -13); b.loot(4, 0, -13);
    b.park(6, -17.5, Math.PI / 2);
  } },
  quarry: { r: 18, build(b, k) {
    for (const [x, z, s, t] of [[-13, -8, 3.4, 1.4], [-15, -1, 3.2, 1.2], [-12, 7, 3.6, 1.5], [-5, 13, 3.3, 1.3], [3, 14, 3, 1.1], [-7, -13, 2.8, 1], [-4, 2, 1.3, 0.8], [2, -4, 1, 0.8], [7, 11, 1.6, 0.9]]) b.rock(x, z, s, t);
    cabin(b.at(10, -7, 0.3), "corrugated", 0x8fa0a6); B.truck(b, 1, 5, 0.5); B.container(b.at(12, 5, 1.4), 0xb08a3f); B.crates(b.at(-2, -8)); B.barrel(b, 6, -10); B.barrel(b, 6.7, -9.6); b.boulder(1, 1.1, -11, 2.4, 0.5, -0.5); B.barrier(b, 5, 0, 0.6);
    if (!k.dusty) b.bush(-9, 1); b.park(5, -14, 1.4);
  } },
  convoy: { r: 16, build(b, k) {
    B.truck(b, -9, 0, 0.1); B.truck(b, 0, 1.6, -0.25); B.tank(b, 10, -1, 0.3); B.car(b, -3, -5, 1.1, 0x4f5b46); B.sandbags(b, 0, 7, 0.1); B.sandbags(b, -6, 7.4, -0.15); B.hedgehog(b, 6, 6); B.hedgehog(b, 9, 7);
    B.tent(b.at(-7, 12, Math.PI)); B.bunker(b.at(6, 11.5)); B.crates(b.at(4, -6)); B.barrel(b, -12, -4); if (!k.dusty) b.tall(-11, -9, 3); b.park(-3, -11, Math.PI / 2);
  } },
  stones: { r: 15, build(b, k) {
    B.circle(9, 9, (x, z, a, i) => { b.box(x, -0.8, z, 1.5, 0.8 + [3.6, 3, 4, 2.4, 3.4, 1.2, 3.8, 3.1, 2.7][i], 0.8, "stone", k.stone, { yaw: -a + Math.PI / 2 + b.rng.range(-0.12, 0.12) }); });
    // the tomb in the middle
    for (const [x, z, w, d] of [[-2, 0, 0.8, 4.4], [2, 0, 0.8, 4.4], [0, 2, 3.2, 0.8]]) b.box(x, -0.6, z, w, 2.9, d, "stone", k.stone);
    b.box(0, 2.3, 0, 5.6, 0.7, 5.4, "stone", k.stone, { yaw: 0.06 }); b.loot(-0.7, 0, 0.8); b.loot(0.8, 0, 0.2); b.box(5.4, -0.2, -4, 2.8, 0.8, 1.2, "stone", k.stone, { yaw: 0.7 });
    b.tall(-5, 5, 2.5); b.bush(6, 5); b.park(0, -12.5, Math.PI / 2);
  } },
  woodyard: { r: 16, build(b, k) {
    B.shed(b.at(-5, 6, 0.05), 11, 6); cabin(b.at(9, 6, -0.4), "planks", 0x9c8563);
    for (const [x, z, y] of [[-8, -4, 0.1], [-8, -7, 0.15], [-2, -5, 1.5], [3, -9, 0.4], [11, -3, 1.4]]) B.logs(b, x, z, y);
    B.truck(b, 4, -2, 0.7); B.crates(b.at(2, 11)); wild(b, [[-13, 2], [13, 11], [-9, -12]], k.tree); b.park(-13, -9, 0);
  } },
  radio: { r: 14, build(b, k) {
    B.block(b.at(-3, 2, 0.05), k.dusty ? "concrete" : "plaster", k.dusty ? 0xe0c9a0 : 0xd2d6cf); b.prop("mast", 8.5, 0, 5); b.hid(8.5, 0, 5, 1.2, 18, 1.2);
    B.sandbags(b, -3, -7, 0); B.sandbags(b, 8, -3, 1.4); B.barrel(b, 5, 8); B.barrel(b, 5.7, 8.3); B.crates(b.at(8, -8)); b.fence(12, -6, 12, 8); b.park(1, -11, Math.PI / 2);
  } },
  dugout: { r: 17, build(b, k) {
    B.bunker(b.at(-8, 5, 0.3)); B.bunker(b.at(9, 6, -0.35)); B.tower(b.at(1, 13, Math.PI / 2));
    for (const [x, z, y] of [[-9, -5, 0.2], [-4.4, -6, 0.05], [0.6, -6, -0.05], [5.4, -5.4, -0.2], [9.8, -4, -0.4], [0, 3, 1.5]]) B.sandbags(b, x, z, y);
    for (const x of [-10, -4, 3, 9]) B.hedgehog(b, x, -11); B.container(b.at(13, -9, 1.2), 0x59724f); if (!k.dusty) b.tall(-13, -9, 2.5); b.park(-2, 8, 0);
  } },
  orchard: { r: 18, build(b, k) {
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) if (b.rng.chance(0.9)) b.tree(-14 + i * 4.6, -11 + j * 5.4, k.tree, b.rng.range(0.62, 0.8));
    cabin(b.at(12, -4, -Math.PI / 2), k.dusty ? "plaster" : "brick", k.dusty ? 0xe8cfa6 : 0xffffff); B.crates(b.at(9, 6)); B.crates(b.at(-4, 9.4, 1)); b.fence(-16, -14, 6, -14); b.fence(-16, 13, 6, 13); B.truck(b, 12, 11, 0.4); b.park(10, -13, 0);
  } },
  oasis: { r: 16, build(b, k) {
    B.well(b, 0, 0); wild(b, [[-4, 3], [3, 4], [5, -2], [-3, -5], [-8, -1], [9, 6], [-7, 8], [1, 9]], 2); for (const [x, z] of [[-2, 3], [4, 1], [-5, -2]]) { b.bush(x, z); b.tall(x * 1.5, z * 1.6, 2.4); }
    B.tent(b.at(-10, 5, 1.3)); B.mudhouse(b.at(9, -7, -0.4), 8.5, 7); void k; b.lowWall(-9, -8, 7, 0.4, "plaster", 0xdfc094); b.park(-1, -11, 1.4);
  } },
};

/** What is found where. A map works through its list from the start, so the first ones are on it for certain. */
const LISTS: Record<MapId, SiteKind[]> = {
  island: ["cave", "homes", "field", "ruins", "pair", "dugout", "homes", "graveyard", "campsite", "cave", "orchard", "pair", "stones", "range", "homes", "convoy", "radio", "field", "ruins", "quarry"],
  valley: ["field", "homes", "ruins", "cave", "pair", "orchard", "woodyard", "homes", "stones", "field", "graveyard", "pair", "campsite", "cave", "homes", "range", "convoy", "ruins", "field", "radio"],
  desert: ["cave", "homes", "ruins", "oasis", "pair", "field", "homes", "quarry", "convoy", "ruins", "cave", "pair", "range", "oasis", "homes", "dugout", "stones", "radio"],
  urban: ["homes", "field", "ruins", "pair", "woodyard", "homes", "cave", "graveyard", "convoy", "orchard", "homes", "quarry", "pair", "range", "campsite", "field", "radio", "dugout"],
  mountain: ["cave", "homes", "ruins", "woodyard", "campsite", "pair", "cave", "radio", "dugout", "homes", "quarry", "stones", "graveyard", "cave", "pair", "convoy", "field"],
};
const LOOKS: Record<MapId, Look> = {
  island: { dusty: false, stone: 0xc3c8c6, tree: 1 }, valley: { dusty: false, stone: 0xbcc3b4, tree: 1 }, desert: { dusty: true, stone: 0xe2b88c, tree: 2 },
  urban: { dusty: false, stone: 0xb9b9b4, tree: 1 }, mountain: { dusty: false, stone: 0xb9c4cf, tree: 0 },
};
export const siteAt = (map: MapId, i: number): SiteKind => LISTS[map][i % LISTS[map].length];
export const siteRadius = (k: SiteKind) => SITES[k].r;
export const buildSite = (b: Builder, map: MapId, kind: SiteKind) => SITES[kind].build(b, LOOKS[map]);
