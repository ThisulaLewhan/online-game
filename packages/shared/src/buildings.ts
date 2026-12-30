import type { Builder, MatId } from "./map";

type Hole = [number, number, number, number];
const TAU = Math.PI * 2;

/** Balcony on local -z: a slab to stand on and a railing that bullets pass. `x z` is the middle of the wall's outer face. */
export function balcony(b: Builder, x: number, z: number, y: number, w: number, tint = 0xb0aca4) {
  const d = 1.5;
  b.box(x, y - 0.2, z - d / 2, w, 0.2, d, "concrete", tint);
  const rail = (cx: number, cz: number, len: number, yaw: number) => {
    for (const h of [0.5, 0.98]) b.box(cx, y + h, cz, len, 0.06, 0.06, "metal", 0x59625d, { solid: false, yaw });
    b.box(cx, y, cz, len, 1.04, 0.08, "metal", 0xffffff, { vis: false, soft: true, yaw });
    for (let i = 0, n = Math.max(1, Math.round(len / 0.9)); i <= n; i++) { const t = (i / n - 0.5) * len; b.box(cx + Math.cos(yaw) * t, y, cz + Math.sin(yaw) * t, 0.05, 1, 0.05, "metal", 0x59625d, { solid: false }); }
  };
  rail(x, z - d + 0.05, w, 0);
  for (const s of [-1, 1]) rail(x + s * (w / 2 - 0.05), z - d / 2, d - 0.1, Math.PI / 2);
}
/** A cupboard just big enough to stand in, with a door that shuts. It opens toward local +z. */
export function closet(b: Builder, x: number, z: number, y: number, yaw: number) {
  const c = b.at(x, z, yaw), w = 1.15, d = 1.05, h = 2.25, m = 0x9a7a55;
  c.box(0, y, -d / 2 + 0.03, w, h, 0.06, "planks", m);
  for (const s of [-1, 1]) { c.box(s * (w / 2 - 0.03), y, 0, 0.06, h, d, "planks", m); }
  c.box(0, y + h, 0, w + 0.06, 0.08, d + 0.06, "planks", 0x85683f);
  c.door(0, y, d / 2 - 0.045, w - 0.12, h, 0, 1);
}
/** Raised timber hide with a ladder: room for two, a roof, and slits to shoot from. */
export function hide(b: Builder) {
  const p = 3.5, s = 2.8, t = 0x8d7a58;
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * (s / 2 - 0.1), -1, z * (s / 2 - 0.1), 0.2, p + 3.2, 0.2, "planks", t);
  b.box(0, p - 0.16, 0, s, 0.16, s, "planks", t);
  const side = (yaw: number, open: boolean) => {
    const f = b.at(0, 0, yaw);
    if (open) for (const q of [-1, 1]) f.box(q * (s / 2 - 0.42), p, s / 2 - 0.05, 0.84, 1.05, 0.08, "planks", t); else f.box(0, p, s / 2 - 0.05, s, 1.05, 0.08, "planks", t);
    f.box(0, p + 1.6, s / 2 - 0.05, s, 0.5, 0.08, "planks", t);
  };
  side(0, true); side(Math.PI / 2, false); side(Math.PI, false); side(-Math.PI / 2, false);
  b.gable(s + 0.7, p + 2.1, 0.6, s + 0.7, "corrugated", 0x6f7a64, "planks", t);
  b.ladder(0, s / 2, 0, p, 0); b.loot(-0.5, p, -0.6);
}

const PLASTERS = [0xffffff, 0xf0e2c8, 0xd9e0dc, 0xe6d2bd];

export function house(b: Builder, w: number, d: number) {
  const r = b.rng;
  const brick = r.chance(0.35);
  const mat: MatId = brick ? "brick" : "plaster";
  const tint = brick ? 0xffffff : r.pick(PLASTERS);
  const y = 0.3, h = 2.9, t = 0.24;
  b.box(0, -1.5, 0, w + 0.3, 1.5 + y, d + 0.3, "concrete", 0xc9c4ba);
  const win: [number, number, number] = [1.35, 0.95, 2.3];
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
  if (dx > 0) closet(b, -w / 2 + 0.68, -d / 2 + 0.75, y, Math.PI / 2); else locker(b, -w / 2 + 0.5, -d / 2 + 1, y, Math.PI / 2);
  if (r.chance(0.6)) sofa(b, w / 2 - 0.62, 0.9, y, -Math.PI / 2, r.pick([0x7a4c3c, 0x53685a, 0x5a6474])); else counter(b, w / 2 - 0.5, 0.9, y, 1.9, Math.PI / 2);
  chair(b, w / 2 - 2.3, -d / 2 + 1.4, y, 1.2); rug(b, w / 4, 0, y, 2.2, 1.5, r.pick([0x8a4b3e, 0x4e6270, 0x7d6b45]));
  b.loot(-w / 4 - 0.3, y, -0.4); b.loot(w / 4 + 0.3, y, 0.6); b.loot(w / 2 - 1.1, y, d / 2 - 1.1);
  if (r.chance(0.6)) b.loot(-w / 2 + 1.9, y, -d / 2 + 1.2);
}

/** Two storeys, inner stairs, a balcony over the door, and a ladder to a flat roof with a parapet. */
export function block(b: Builder, mat: MatId, tint: number) {
  const w = 11, d = 8.4, y = 0.3, h = 3, t = 0.26;
  b.box(0, -1.5, 0, w + 0.4, 1.5 + y, d + 0.4, "concrete", 0xc2beb5);
  const win = (at: number): [number, number, number, number] => [at, 1.4, 0.95, 2.3];
  // the walls reach up to the next storey, or daylight comes in where the stairs leave the floor open
  b.wall("x", -d / 2, -w / 2, w / 2, y, h + 0.19, t, mat, tint, [win(-3.4), [0, 1.5, 0, 2.3], win(3.4)]);
  b.wall("x", d / 2, -w / 2, w / 2, y, h + 0.19, t, mat, tint, [win(-3.4), win(0)]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h + 0.19, t, mat, tint, [win(0)]);
  b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h + 0.19, t, mat, tint, [[-1.8, 1.4, 0, 2.3]]);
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
  b.wall("x", -d / 2, -w / 2, w / 2, f2, h, t, mat, tint, [win(-3.4), [0, 1.2, 0, 2.25], win(3.4)]);
  balcony(b, 0, -d / 2 - t / 2, f2, 4.4);
  b.ladder(w / 2 + 0.26, 2.9, 0, f2 + h + 0.8, Math.PI / 2);
  b.wall("x", d / 2, -w / 2, w / 2, f2, h, t, mat, tint, [win(-3.4), win(3.4)]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, f2, h, t, mat, tint, [win(-1.5), win(1.8)]);
  b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, f2, h, t, mat, tint, [win(-0.4)]);
  b.wall("z", -1.6, -d / 2 + t / 2, zEdge - 0.2, f2, h, 0.16, "plaster", 0xdcd8cc, [[0, 1.3, 0, 2.2]]);
  const top = f2 + h;
  b.box(0, top, 0, w + 0.5, 0.25, d + 0.5, "concrete", 0xa9a59c);
  for (const s of [-1, 1]) {
    b.box(0, top + 0.25, s * (d / 2 + 0.12), w + 0.5, 0.55, 0.26, mat, tint);
    b.box(s * (w / 2 + 0.12), top + 0.25, 0, 0.26, 0.55, d, mat, tint);
  }
  b.prop("table", -3.6, y, 1.2); b.box(-3.6, y, 1.2, 1.4, 0.78, 0.8, "planks", 0xffffff, { vis: false });
  b.prop("shelf", 4.7, y, 1.4, Math.PI / 2); b.box(4.7, y, 1.4, 0.5, 1.9, 1.6, "planks", 0xffffff, { vis: false });
  sofa(b, -4.2, -2.2, f2, Math.PI / 2, 0x5a6474); closet(b, -2.35, -2.7, f2, -Math.PI / 2); desk(b, 3.4, -2.6, f2, 0); chair(b, 3.4, -1.7, f2, 0); locker(b, 4.9, 1.9, f2, -Math.PI / 2); chair(b, -2.5, 1.2, y, 1.6);
  b.loot(-3.4, y, -1.8); b.loot(2.4, y, -1.2); b.loot(4.2, y, 3);
  b.loot(-3.6, f2, 0); b.loot(2.6, f2, -1.6); b.loot(4.4, f2, 2.8); b.loot(0, top + 0.25, 0);
}

export function barracks(b: Builder) {
  const w = 17, d = 7, y = 0.3, h = 3, t = 0.26, tint = 0xd3d0c4;
  b.box(0, -1.5, 0, w + 0.4, 1.5 + y, d + 0.4, "concrete", 0xb6b2a8);
  const win = (at: number): [number, number, number, number] => [at, 1.5, 0.95, 2.3];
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
  locker(b, 4.5, 2.9, y, Math.PI); locker(b, 8, -2.2, y, -Math.PI / 2); desk(b, 5.4, -2.6, y, 0); chair(b, 5.4, -1.7, y, 0.2);
  b.prop("shelf", 7.6, y, 2.9); b.box(7.6, y, 2.9, 1.6, 1.9, 0.5, "planks", 0xffffff, { vis: false });
  b.loot(-6, y, -1.6); b.loot(-2.6, y, 0.4); b.loot(4.4, y, 1.6); b.loot(6.6, y, -1.8);
}

export function hangar(b: Builder, tint: number, depot = false) {
  const w = 24, d = 15, h = 6.2, y = 0.12, t = 0.2;
  b.box(0, -1.5, 0, w, 1.5 + y, d, "concrete", 0xaaa69c);
  b.wall("x", -d / 2, -w / 2, w / 2, y, h, t, "corrugated", tint, [[7, 1.5, 0, 2.4]]);
  b.wall("x", d / 2, -w / 2, w / 2, y, h, t, "corrugated", tint, [[-7, 1.5, 0, 2.4], [2, 3, 3.6, 4.8]]);
  b.wall("z", -w / 2, -d / 2, d / 2, y, h, t, "corrugated", tint, [[0, 7, 0, 4.6]]);
  b.wall("z", w / 2, -d / 2, d / 2, y, h, t, "corrugated", tint, [[0, 7, 0, 4.6]]);
  for (let x = -w / 2 + 0.3; x <= w / 2; x += (w - 0.6) / 4)
    for (const s of [-1, 1]) b.box(x, y, s * (d / 2 - 0.25), 0.28, h, 0.28, "metal", 0x9aa09a);
  b.gable(w + 0.8, y + h, 2.4, d + 0.8, "corrugated", 0x9aa39a, "corrugated", tint);
  if (depot) {
    for (const [x, z] of [[-6, -4.6], [0, -4.6], [-6, -0.2]]) rack(b, x, z, y);
    // office deck along one wall, reached by stairs
    b.box(5, y + 2.9, 5.4, 10, 0.2, 3.6, "planks", 0xb59a72);
    for (const x of [0.3, 4.9, 9.7]) b.box(x, y, 3.8, 0.2, 2.9, 0.2, "metal", 0x9aa09a);
    b.box(5.6, y + 3.1, 3.66, 8.8, 0.95, 0.08, "metal", 0x8a8f88);
    b.slabStairs(-4, 5.9, 1, y, 3.1, 1.3, "metal", 0x8a8f88);
    desk(b, 8, 6.6, y + 3.1, Math.PI); locker(b, 5.6, 6.9, y + 3.1, Math.PI); crates(b.at(4, -5)); b.loot(6.5, y + 3.1, 5);
  } else {
    container(b.at(-5.5, 4.4), 0x6f8f9c); container(b.at(5.5, -4.6), 0xb0683f);
    crates(b.at(1, 5.2)); crates(b.at(-8, -4.6, 0.4));
  }
  b.loot(-9.6, y, 4.8); b.loot(-1.2, y, 5); b.loot(0, y, -1); b.loot(9.6, y, -5); b.loot(9, y, 5); b.loot(-4, y, -5.4);
}

export function container(b: Builder, tint: number) {
  b.box(0, 0.05, 0, 6.06, 2.55, 2.44, "corrugated", tint);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * 2.96, 0, sz * 1.16, 0.18, 2.66, 0.18, "metal", tint, { solid: false });
  for (const sz of [-1, 1]) for (const y of [0, 2.5]) b.box(0, y, sz * 1.18, 6.1, 0.16, 0.14, "metal", tint, { solid: false });
}

export function crates(b: Builder) { b.weak(() => pile(b)); }
function pile(b: Builder) {
  const c = (x: number, y: number, z: number, s: number, yaw: number) => {
    b.box(x, y, z, s, s, s, "planks", 0xd8b98a, { yaw });
    for (const e of [-1, 1]) {
      b.box(x, y + (e > 0 ? s - 0.085 : 0), z, s + 0.05, 0.1, s + 0.05, "planks", 0xa98b62, { yaw, solid: false });
    }
  };
  c(0, 0, 0, 1.15, 0.1); c(1.3, 0, 0.15, 1.05, -0.2); c(0.55, 1.1, 0.05, 0.95, 0.35);
}

export function tower(b: Builder) {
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

export function bunker(b: Builder) {
  const w = 9, d = 6.5, h = 2.5, t = 0.6, y = 0.15, tint = 0xbab5a6;
  b.box(0, -1.5, 0, w, 1.5 + y, d, "concrete", tint);
  const slit = (at: number): [number, number, number, number] => [at, 1.7, 1.25, 1.75];
  b.wall("x", -d / 2, -w / 2, w / 2, y, h, t, "concrete", tint, [slit(-2.4), slit(2.4)]);
  b.wall("x", d / 2, -w / 2, w / 2, y, h, t, "concrete", tint, [[2.4, 1.5, 0, 2.1]]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, "concrete", tint, [slit(0)]);
  b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, "concrete", tint, [slit(0)]);
  b.box(0, y + h, 0, w + 1, 0.55, d + 1, "concrete", tint);
  b.ladder(-3.4, d / 2 + 0.5, 0, y + h + 0.55, 0);
  for (const s of [-1, 1]) b.box(s * 1.9, y + h + 0.55, -d / 2 + 0.2, 2.6, 0.75, 0.6, "concrete", 0x9f9b8c);
  b.loot(1.6, y + h + 0.55, 0.8); b.loot(-2.6, y, 0.6); b.loot(0.4, y, -1.4); b.loot(-3, y, -1.6);
}

export function ruin(b: Builder, w: number, d: number) {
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

export function sandbags(b: Builder, x: number, z: number, yaw: number, len = 4) {
  b.prop("sandbags", x, 0, z, yaw, len);
  b.box(x, -0.2, z, len, 1.25, 0.7, "concrete", 0xffffff, { vis: false, yaw });
}
export function barrier(b: Builder, x: number, z: number, yaw: number) {
  b.box(x, -0.2, z, 2.6, 0.55, 0.62, "concrete", 0xd8d5cc, { yaw });
  b.box(x, 0.35, z, 2.6, 0.6, 0.3, "concrete", 0xd8d5cc, { yaw });
}
export function barrel(b: Builder, x: number, z: number) {
  b.prop("barrel", x, 0, z, b.rng.range(0, 6)); b.cyl(x, 0, z, 0.32, 0.95);
}
export function truck(b: Builder, x: number, z: number, yaw: number) {
  b.prop("truck", x, 0, z, yaw);
  const t = b.at(x, z, yaw);
  t.box(0.9, 0.5, 0, 4.4, 1.9, 2.2, "metal", 0xffffff, { vis: false });
  t.box(-2.05, 0.4, 0, 1.6, 1.85, 2.15, "metal", 0xffffff, { vis: false });
  t.box(-3.25, 0.4, 0, 0.98, 1.15, 2.1, "metal", 0xffffff, { vis: false });
}
export function perimeter(b: Builder, hx: number, hz: number, gates: Record<"n" | "s" | "e" | "w", number | null>) {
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

export function fort(b: Builder) {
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
  for (const [x, z] of [[12, -44], [2, -44], [52, 6], [52, -6]]) { b.prop("hedgehog", x, 0, z, x); b.cyl(x, 0, z, 0.7, 1.05); }
  for (const [x, z] of [[-13, -8], [16, 12], [-16, 33]]) { b.prop("lamp", x, 0, z); b.cyl(x, 0, z, 0.12, 6); }
  tank(b, -14, 20, 1.9); tent(b.at(12, -20, 0.1)); tent(b.at(38, -14, 1.6)); logs(b, -44, 14, 1.57);
  b.loot(5, 0, -14); b.loot(-12, 0, 0); b.loot(12, 0, 29);
}
export function village(b: Builder) {
  const spots: [number, number, number, number, number][] = [
    [-22, -20, 0, 9.5, 7], [2, -26, 0.15, 8.5, 6.6], [25, -17, -0.4, 9, 7], [-28, 6, 1.5, 9.5, 7],
    [27, 10, 1.75, 8.5, 6.6], [-14, 27, 3.1, 9, 7], [14, 28, 3.3, 9.5, 7.2],
  ];
  for (const [x, z, yaw, w, d] of spots) house(b.at(x, z, yaw), w, d);
  block(b.at(-3, 2, 0.2), "plaster", 0xe9ddc6);
  truck(b, 12, -8, 2.4); crates(b.at(14, 7, 0.6)); barrier(b, 6, 14, 0.5); barrier(b, -14, -8, -0.4);
  for (const [x, z] of [[-13, 15], [18, -4], [-20, -8]]) barrel(b, x, z);
  for (const [x, z] of [[9, -13], [-13, 9]]) lamp(b, x, z);
  b.fence(-33, -27, -14, -28); b.fence(-34, -27, -34, -12); b.fence(18, 20, 24, 32); b.fence(33, 2, 34, 18); b.fence(-22, 33, -8, 34);
  b.lowWall(-8, -16, 6, 0.2, "brick"); b.lowWall(6, 21, 7, -0.3, "brick"); b.lowWall(17, 1, 5, 1.7, "brick");
  car(b, -7, 13.5, 0.4, 0x7d3b32); well(b, 9, 3);
  for (const [x, z] of [[-28, -14], [-12, -20], [32, -10], [21, 17], [-20, 20], [6, 32]]) b.bush(x, z, 1.1);
  b.tree(-17, -13, 1, 0.9); b.tree(8, 12, 1, 1); b.tall(-32, 20, 4); b.tall(33, 27, 4); b.tall(-10, -33, 3.5);
}
export function hamlet(b: Builder) {
  house(b.at(-20, -16, 0.5), 9, 7); house(b.at(8, -23, -0.1), 9.5, 7); house(b.at(23, 2, 1.4), 9, 6.8);
  house(b.at(-23, 10, 1.7), 8.6, 6.8); house(b.at(5, 22, 3), 9.5, 7);
  container(b.at(-3, -4, 0.7), 0x3f6478); sandbags(b, 8, 6, 0.6); sandbags(b, -8, 14, -0.5); crates(b.at(12, -8));
  barrel(b, -9, -12); barrel(b, 14, 13); car(b, 13, -14, 1.2, 0x3d5566); logs(b, -13, 21, 0.4);
  b.fence(-30, -22, -27, -8); b.fence(14, 27, 28, 20); b.fence(28, -8, 30, 10); b.lowWall(-12, 0, 6, 1.5); b.lowWall(0, 13, 5, 0.1);
  b.tall(-28, -1, 4); b.tall(17, 18, 3.5); b.tall(-5, -30, 4); b.bush(3, -13, 1.1); b.bush(-15, 4, 1); b.tree(0, 4, 1, 1.1);
}
export function farm(b: Builder) {
  house(b.at(-17, -13, 0.3), 10, 7.4);
  hangar(b.at(9, 9, 0.25), 0x9c5a45);
  for (const [x, z, y] of [[-14, 9, 0], [-12.2, 9.6, 0], [-17, 15, 0], [-6, -6, 0], [12, -14, 0], [14, -14.4, 0]]) {
    b.prop("hay", x, y, z, b.rng.range(0, 3)); b.cyl(x, 0, z, 0.85, 1.35);
  }
  b.prop("silo", 22, 0, -9); b.cyl(22, 0, -9, 2.4, 9.5);
  truck(b, -4, -18, 1); barrel(b, -20, -4);
  b.fence(-30, 0, -8, 1); b.fence(-30, 0, -28, 24); b.fence(-28, 24, -6, 26); b.tall(-20, 18, 6.5); b.tall(-24, 7, 4);
  b.lowWall(0, -8, 7, 0.3); b.fence(18, -20, 30, -8); b.tall(25, -17, 4.5); car(b, -8, -10, 2.2, 0x6f6a48); logs(b, 25, 0, 1.4); well(b, -9, -18);
  b.loot(-13, 0, 11); b.loot(11, 0, -12);
}
export function garrison(b: Builder) {
  ruin(b.at(-15, -11, 0.2), 11, 8); ruin(b.at(9, -15, -0.3), 9, 9); ruin(b.at(15, 8, 1.2), 12, 7);
  bunker(b.at(-12, 13, 2.8)); block(b.at(0, 0, 0.8), "brick", 0xd9d0c4);
  sandbags(b, 0, 12, 0); sandbags(b, -20, 2, 1.5); barrier(b, 8, 19, 0.8);
  for (const [x, z] of [[4, -8], [-4, 20]]) hedgehog(b, x, z);
  tank(b, 3, -22, 0.6); b.tall(-22, -20, 4); b.tall(22, 18, 4); b.tall(-24, 10, 3.5); b.bush(-4, -14, 1.1); b.bush(9, 0, 1);
}
export function radar(b: Builder) {
  bunker(b.at(-7, 6, 0));
  b.prop("radar", 6, 0, -5); b.cyl(6, 0, -5, 2.1, 5);
  b.prop("mast", -9, 0, -8); b.box(-9, 0, -8, 1.2, 18, 1.2, "metal", 0xffffff, { vis: false });
  container(b.at(6, 9, 0.5), 0x6d7a68); sandbags(b, -1, -14, 0); sandbags(b, 14, 2, 1.4); crates(b.at(-14, 0));
  tent(b.at(-13, -9, 0.6)); b.loot(6, 0, 5.8); b.loot(-6, 0, -8);
}
export function landing(b: Builder) {
  hangar(b.at(-6, -8, 0), 0x8fa0a6);
  const cols = [0x3f6478, 0x8b4d3b, 0x6d7a68, 0xb08a3f, 0x3f6478];
  for (let i = 0; i < 5; i++) container(b.at(-16 + i * 8, 7 + (i % 2) * 3, (i % 3) * 0.12), cols[i]);
  b.at(-16, 7).box(0.3, 2.62, 0, 6.06, 2.55, 2.44, "corrugated", 0x8b4d3b);
  crates(b.at(12, -4)); barrel(b, 14, 1); barrel(b, 14.8, 1.6); truck(b, 17, -13, 0.8);
  b.loot(-12, 0, 13); b.loot(4, 0, 13); b.loot(13, 0, 4);
}

export function hedgehog(b: Builder, x: number, z: number) { b.prop("hedgehog", x, 0, z, x); b.cyl(x, 0, z, 0.7, 1.05); }
export function lamp(b: Builder, x: number, z: number, yaw = 0) { b.prop("lamp", x, 0, z, yaw); b.cyl(x, 0, z, 0.12, 6); }
export function car(b: Builder, x: number, z: number, yaw: number, tint: number) {
  b.prop("car", x, 0, z, yaw, tint);
  const c = b.at(x, z, yaw);
  c.hid(0, 0.25, 0, 4.2, 0.65, 1.8); c.hid(0.2, 0.9, 0, 2.2, 0.55, 1.55);
}
export function tank(b: Builder, x: number, z: number, yaw: number) {
  b.prop("tank", x, 0, z, yaw);
  const c = b.at(x, z, yaw);
  c.hid(0, 0.1, 0, 6.2, 1.35, 3.2); c.hid(0.4, 1.45, 0, 2.9, 0.85, 2.3); c.hid(-3, 1.7, 0, 4, 0.26, 0.26);
}
export function logs(b: Builder, x: number, z: number, yaw: number) { b.prop("logs", x, 0, z, yaw); b.at(x, z, yaw).hid(0, -0.2, 0, 4.4, 1.35, 1.7); }
export function well(b: Builder, x: number, z: number) {
  const c = b.at(x, z, 0.4);
  for (const s of [-1, 1]) { c.box(s * 0.65, -0.3, 0, 0.28, 1.25, 1.58, "brick", 0xc9c0b4); c.box(0, -0.3, s * 0.65, 1.1, 1.25, 0.28, "brick", 0xc9c0b4); c.box(s * 0.7, 0.9, 0, 0.12, 1.5, 0.12, "planks", 0x9a8262); }
  c.box(0, 0.6, 0, 1.1, 0.04, 1.1, "metal", 0x20282a); c.box(0, 2.35, 0, 1.9, 0.1, 1.5, "roof", 0xa89a94);
}
export function sofa(b: Builder, x: number, z: number, y: number, yaw: number, tint: number) { b.prop("sofa", x, y, z, yaw, tint); b.hid(x, y, z, 1.95, 0.74, 0.86, yaw); }
export function chair(b: Builder, x: number, z: number, y: number, yaw: number) {
  const c = b.at(x, z, yaw), o = { solid: false };
  c.box(0, y + 0.42, 0, 0.42, 0.05, 0.42, "planks", 0xa07c54, o); c.box(0, y + 0.47, 0.19, 0.42, 0.46, 0.04, "planks", 0xa07c54, o);
  for (const sx of [-1, 1]) c.box(sx * 0.18, y, 0, 0.04, 0.42, 0.4, "planks", 0x7e6040, o);
  c.hid(0, y, 0.02, 0.44, 0.92, 0.44);
}
export function rug(b: Builder, x: number, z: number, y: number, w: number, d: number, tint: number) { b.box(x, y - 0.01, z, w, 0.025, d, "plaster", tint, { solid: false }); }
export function desk(b: Builder, x: number, z: number, y: number, yaw: number) {
  const c = b.at(x, z, yaw), o = { solid: false };
  c.box(0, y + 0.72, 0, 1.5, 0.05, 0.75, "planks", 0xb48f62, o);
  for (const s of [-1, 1]) c.box(s * 0.55, y, 0, 0.36, 0.72, 0.68, "metal", 0x8b918a, o);
  c.box(0.1, y + 0.77, 0.12, 0.5, 0.34, 0.06, "metal", 0x2a2f31, o);
  c.hid(0, y, 0, 1.5, 0.78, 0.75);
}
export function locker(b: Builder, x: number, z: number, y: number, yaw: number) {
  const c = b.at(x, z, yaw);
  c.box(0, y, 0, 0.95, 1.85, 0.48, "metal", 0x7d8a82); c.box(0, y + 0.1, 0.25, 0.02, 1.65, 0.02, "metal", 0x3a403c, { solid: false });
  for (const s of [-1, 1]) c.box(s * 0.24, y + 1.45, 0.245, 0.28, 0.16, 0.02, "metal", 0x4b524d, { solid: false });
}
export function counter(b: Builder, x: number, z: number, y: number, len: number, yaw = 0) {
  b.box(x, y, z, len, 0.92, 0.6, "planks", 0xc2a47a, { yaw }); b.box(x, y + 0.92, z, len + 0.08, 0.06, 0.68, "concrete", 0xdad6cc, { yaw });
}
/** Warehouse racking: open enough to shoot through, solid enough to hide behind. */
export function rack(b: Builder, x: number, z: number, y: number) {
  const c = b.at(x, z);
  for (const sx of [-2.4, 0, 2.4]) for (const sz of [-0.5, 0.5]) c.box(sx, y, sz, 0.1, 3.6, 0.1, "metal", 0x4b6478);
  for (const h of [0.12, 1.45, 2.8]) c.box(0, y + h, 0, 5, 0.1, 1.1, "planks", 0xc8a777);
  const r = b.rng;
  for (const h of [0.22, 1.55, 2.9]) for (const sx of [-1.7, -0.55, 0.6, 1.75]) if (r.chance(0.62)) { const s = r.range(0.7, 1); c.box(sx, y + h, 0, s, r.range(0.55, 0.95), 0.9, r.chance(0.5) ? "planks" : "corrugated", r.pick([0xd8b98a, 0x9c8a66, 0x5f7a5a, 0xa85f3e])); }
}
export function tent(b: Builder) {
  const tint = 0x7b8262, o = { solid: false };
  for (const x of [-2.9, 2.9]) for (const z of [-1.9, 1.9]) b.box(x, -0.4, z, 0.1, 2.5, 0.1, "planks", 0xa28d6b);
  b.gable(6.4, 2.05, 1.1, 4.6, "plaster", tint, "plaster", tint);
  b.box(0, 0, 1.95, 5.8, 2.05, 0.05, "plaster", tint, o); b.hid(0, 0, 1.95, 5.8, 2.05, 0.12);
  b.box(-1.9, 1.35, -1.95, 2, 0.7, 0.04, "plaster", tint, o); b.box(1.9, 1.35, -1.95, 2, 0.7, 0.04, "plaster", tint, o);
  // canvas stops people but not bullets
  for (const s of [-1.9, 1.9]) b.box(s, 1.35, -1.95, 2, 0.7, 0.06, "plaster", tint, { vis: false, soft: true });
  b.prop("bed", -1.8, 0, 1.2, 0); b.hid(-1.8, 0, 1.2, 2, 0.55, 1.05); desk(b, 1.7, 1.4, 0, Math.PI);
  b.loot(0, 0, 0);
}
/** Open-sided timber shed. */
export function shed(b: Builder, w = 10, d = 6) {
  for (const x of [-w / 2 + 0.2, 0, w / 2 - 0.2]) for (const z of [-d / 2 + 0.2, d / 2 - 0.2]) b.box(x, -0.5, z, 0.24, 3.7, 0.24, "planks", 0x9c8563);
  b.gable(w + 0.8, 3.2, 1.3, d + 1, "corrugated", 0x9c9a90, "planks", 0xb09a7c);
  b.weak(() => b.box(0, 0, d / 2 - 0.1, w - 0.4, 1.3, 0.1, "planks", 0xb09a7c));
  logs(b, -w / 4, 0.6, 0); crates(b.at(w / 4, 0.4)); b.loot(0, 0, -0.6); b.loot(w / 2 - 1.2, 0, -1.4);
}

const deskRoom = (b: Builder, x: number, z: number, y: number) => {
  const r = b.rng, k = r.int(4);
  if (k === 0) { b.prop("bed", x, y, z + 0.9, 0); b.hid(x, y, z + 0.9, 2, 0.55, 1.05); locker(b, x + 1.9, z + 1.1, y, Math.PI); }
  else if (k === 1) { sofa(b, x, z + 1, y, Math.PI, r.pick([0x7a4c3c, 0x53685a, 0x5a6474, 0x8a7a4e])); rug(b, x, z - 0.2, y, 2.4, 1.6, 0x7d6b45); }
  else if (k === 2) { desk(b, x, z + 0.9, y, Math.PI); chair(b, x, z + 0.1, y, Math.PI + 0.3); locker(b, x + 1.7, z + 1.1, y, Math.PI); }
  else { b.prop("table", x, y, z, 0); b.hid(x, y, z, 1.4, 0.78, 0.8); chair(b, x - 1, z, y, -1.5); chair(b, x + 1, z + 0.1, y, 1.6); }
};

/** Flats with `n` floors. Stairs run up the back, swapping side on every floor, and end on the roof. */
export function tenement(b: Builder, n: number, mat: MatId, tint: number) {
  const w = 14, d = 10, y0 = 0.3, H = 3.2, t = 0.26, sz = d / 2 - t / 2 - 0.75, zEdge = sz - 0.85, r = b.rng;
  b.box(0, -2, 0, w + 0.4, 2 + y0, d + 0.4, "concrete", 0xc2beb5);
  const win = (at: number): Hole => [at, 1.4, 0.95, 2.3];
  for (let f = 0; f < n; f++) {
    const y = y0 + f * H, side = f % 2 ? 1 : -1;
    b.wall("x", -d / 2, -w / 2, w / 2, y, 3.19, t, mat, tint, f === 0 ? [win(-5), win(-2.4), [0, 1.5, 0, 2.3], win(2.4), win(5)] : [win(-5), win(-2.4), f % 2 ? [0, 1.2, 0, 2.25] : win(0), win(2.4), win(5)]);
    if (f % 2) balcony(b, 0, -d / 2 - t / 2, y, 4.2);
    b.wall("x", d / 2, -w / 2, w / 2, y, 3.19, t, mat, tint, f === 0 ? [[3.6, 1.4, 0, 2.3]] : [win(-side * 4), win(-side * 1.4)]);
    for (const s of [-1, 1]) b.wall("z", (s * w) / 2, -d / 2 + t / 2, d / 2 - t / 2, y, 3.19, t, mat, tint, [win(-2.2)]);
    b.wall("z", 0.8 * side, -d / 2 + t / 2, 0.9, y, 3, 0.16, "plaster", 0xdcd8cc, [[-0.6, 1.3, 0, 2.2]]);
    b.wall("x", 1.4, -w / 2 + t / 2, w / 2 - t / 2, y, 3, 0.16, "plaster", 0xdcd8cc, [[-3.4, 1.4, 0, 2.2], [3.4, 1.4, 0, 2.2]]);
    // stairs to the next level
    const s0 = side * 6, run = b.slabStairs(s0, sz, side > 0 ? -1 : 1, y, H, 1.4, "concrete", 0xb8b4ab);
    const e0 = s0 + side * 0.4, e1 = s0 - side * (run + 0.05), lo = Math.min(e0, e1), hi = Math.max(e0, e1), top = y + 3;
    b.box(0, top, (-d / 2 + zEdge) / 2, w, 0.2, zEdge + d / 2, "concrete", 0xb0aca4);
    b.box((-w / 2 + lo) / 2, top, (zEdge + d / 2) / 2, lo + w / 2, 0.2, d / 2 - zEdge, "concrete", 0xb0aca4);
    b.box((hi + w / 2) / 2, top, (zEdge + d / 2) / 2, w / 2 - hi, 0.2, d / 2 - zEdge, "concrete", 0xb0aca4);
    b.box((lo + hi) / 2 + side * 0.3, top + 0.2, zEdge - 0.06, hi - lo - 0.7, 0.95, 0.08, "metal", 0x8a8f88);
    deskRoom(b, -4.2, -2.6, y); deskRoom(b, 4.4, -2.6, y);
    b.loot(-3, y, 0.4); b.loot(3.2, y, 0.2);
    if (r.chance(0.5)) b.loot(-side * 5.4, y, 2.4);
  }
  const top = y0 + n * H;
  for (const s of [-1, 1]) { b.box(0, top - 0.2, s * (d / 2 + 0.16), w + 0.6, 1.1, 0.3, mat, tint); b.box(s * (w / 2 + 0.16), top - 0.2, 0, 0.3, 1.1, d, mat, tint); }
  b.box(-3, top, -2, 1.6, 1.1, 1.1, "metal", 0xa7ada8); b.box(4, top, 0, 1.2, 0.95, 1.2, "metal", 0xa7ada8); b.loot(0, top, -1.5);
}

/** A building nobody can enter: long sightlines get broken without the cost of its rooms. */
export function sealed(b: Builder, w: number, d: number, h: number, mat: MatId, tint: number) {
  b.box(0, -2, 0, w, h + 2, d, mat, tint); b.box(0, h, 0, w + 0.5, 0.7, d + 0.5, "concrete", 0xb5b1a7);
  b.box(w * 0.2, h + 0.7, 0, 3, 2.2, 3, "concrete", 0xa5a197);
  for (const [len, off, yaw] of [[w, d / 2, 0], [w, d / 2, Math.PI], [d, w / 2, Math.PI / 2], [d, w / 2, -Math.PI / 2]] as const) {
    const f = b.at(0, 0, yaw), n = Math.floor(len / 3);
    for (let y = 1.2; y < h - 2; y += 3.3) for (let i = 0; i < n; i++) f.box((i - (n - 1) / 2) * 3, y, off + 0.015, 1.5, 1.5, 0.02, "metal", b.rng.chance(0.25) ? 0x6b5d48 : 0x2b353b, { solid: false, flat: true });
  }
}

export function shop(b: Builder, sign: number) {
  const w = 10, d = 8, y = 0.2, h = 3.2, t = 0.24, mat: MatId = b.rng.chance(0.5) ? "brick" : "plaster", tint = mat === "brick" ? 0xe0d4c8 : b.rng.pick(PLASTERS);
  b.box(0, -1.5, 0, w + 0.3, 1.5 + y, d + 0.3, "concrete", 0xc2beb5);
  b.wall("x", -d / 2, -w / 2, w / 2, y, h, t, mat, tint, [[-2.8, 3, 0.95, 2.4], [0.6, 1.5, 0, 2.3], [3.4, 2, 0.95, 2.4]]);
  b.wall("x", d / 2, -w / 2, w / 2, y, h, t, mat, tint, [[3.2, 1.3, 0, 2.25]]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, mat, tint); b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, mat, tint, [[0.8, 1.4, 0.95, 2.3]]);
  b.box(0, y + h, 0, w + 0.4, 0.25, d + 0.4, "concrete", 0xa9a59c);
  for (const s of [-1, 1]) { b.box(0, y + h + 0.25, s * (d / 2 + 0.05), w + 0.4, 0.5, 0.25, mat, tint); b.box(s * (w / 2 + 0.05), y + h + 0.25, 0, 0.25, 0.5, d, mat, tint); }
  b.box(0, y + 2.65, -d / 2 - 0.2, w - 1, 0.6, 0.12, "metal", sign, { solid: false }); b.box(0, y + 2.55, -d / 2 - 0.65, w - 0.6, 0.06, 1, "corrugated", sign, { solid: false });
  counter(b, -1.6, 1.3, y, 3.6);
  for (const x of [-3.6, -1.6, 0.4]) { b.prop("shelf", x, y, d / 2 - 0.45); b.hid(x, y, d / 2 - 0.45, 1.6, 1.9, 0.5); }
  b.prop("shelf", -4.4, y, -0.6, Math.PI / 2); b.hid(-4.4, y, -0.6, 0.5, 1.9, 1.6); crates(b.at(3.9, 2.6, 0.2));
  b.loot(-1.6, y, 2.4); b.loot(2, y, 0); b.loot(-2.6, y, -2);
}

/** Desert house: thick mud walls and a roof reached by outside steps. */
export function mudhouse(b: Builder, w: number, d: number) {
  const r = b.rng, y = 0.25, h = 2.95, t = 0.4, tint = r.pick([0xe8cfa6, 0xdfc094, 0xf0dcb8]), win = (at: number): Hole => [at, 1.35, 0.95, 2.3];
  b.box(0, -1.5, 0, w + 0.2, 1.5 + y, d + 0.2, "concrete", 0xc9ab7e);
  b.wall("x", -d / 2, -w / 2, w / 2, y, h, t, "concrete", tint, [win(-w / 4), [w / 5, 1.35, 0, 2.25]]);
  b.wall("x", d / 2, -w / 2, w / 2, y, h, t, "concrete", tint, [[-w / 5, 1.35, 0, 2.25]]);
  b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, "concrete", tint, [win(0)]); b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, "concrete", tint, [win(0.4)]);
  b.wall("z", 0, -d / 2 + t / 2, d / 2 - t / 2, y, h, 0.2, "concrete", 0xead9b8, [[-0.4, 1.3, 0, 2.2]]);
  const top = y + h + 0.2;
  b.box(0, y + h, 0, w + 0.4, 0.2, d + 0.4, "concrete", 0xcfb184);
  for (let x = -w / 2 + 0.8; x < w / 2; x += 1.4) b.box(x, y + h - 0.25, -d / 2 - 0.3, 0.14, 0.14, 0.6, "planks", 0x7d6244, { solid: false });
  const run = Math.ceil(top / 0.3) * 0.36, s0 = w / 2 - run - 0.4;
  b.slabStairs(s0, d / 2 + 0.75, 1, -0.4, top + 0.4, 1.1, "concrete", tint);
  b.box(0, top, -d / 2, w + 0.4, 0.9, 0.3, "concrete", tint);
  for (const s of [-1, 1]) b.box((s * w) / 2, top, 0, 0.3, 0.9, d, "concrete", tint);
  b.box(-0.9, top, d / 2, w - 1.8, 0.9, 0.3, "concrete", tint);
  rug(b, -w / 4, 0, y, 2.2, 1.6, r.pick([0x8f3f34, 0x355f6b, 0x8a6a2e])); b.prop("table", w / 4 + 0.4, y, -d / 2 + 1.1, 0); b.hid(w / 4 + 0.4, y, -d / 2 + 1.1, 1.4, 0.78, 0.8);
  b.prop("bed", -w / 2 + 1.4, y, d / 2 - 1, 0); b.hid(-w / 2 + 1.4, y, d / 2 - 1, 2, 0.55, 1.05); b.prop("shelf", w / 2 - 0.55, y, d / 2 - 1.3, Math.PI / 2); b.hid(w / 2 - 0.55, y, d / 2 - 1.3, 0.5, 1.9, 1.6);
  b.loot(-w / 4, y, 0.4); b.loot(w / 4, y, 0.6); b.loot(w / 4, top, 0); if (r.chance(0.5)) b.loot(-w / 4, top, 0.5);
}

export function chapel(b: Builder) {
  const w = 16, d = 8.4, y = 0.3, h = 4.6, t = 0.4, tint = 0xe9e4d8, tall = (at: number): Hole => [at, 1.2, 0.95, 3.4];
  b.box(0, -1.5, 0, w + 0.3, 1.5 + y, d + 0.3, "concrete", 0xb6b2a8);
  for (const s of [-1, 1]) b.wall("x", (s * d) / 2, -w / 2, w / 2, y, h, t, "plaster", tint, [tall(-5.4), tall(-1.8), tall(1.8), s > 0 ? [5.4, 1.4, 0, 2.4] : tall(5.4)]);
  b.wall("z", w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, "plaster", tint, [[0, 1.8, 0.95, 3.6]]); b.wall("z", -w / 2, -d / 2 + t / 2, d / 2 - t / 2, y, h, t, "plaster", tint, [[0, 1.7, 0, 2.7]]);
  b.gable(w + 0.6, y + h, 3.2, d + 1.1, "roof", 0x9a8f8c, "plaster", tint);
  // bell tower over the door
  const g = b.at(-w / 2 - 2.2, 0);
  for (const s of [-1, 1]) g.box(0, 0, s * 1.9, 4.4, 11, 0.6, "plaster", tint);
  g.wall("z", -1.95, -1.6, 1.6, 0, 11, 0.5, "plaster", tint, [[0, 1.7, 0, 2.7]]); g.box(1.95, 3, 0, 0.5, 8, 3.2, "plaster", tint);
  g.box(0, 5.5, 0, 3.4, 0.2, 3.2, "planks", 0xa28d6b); g.box(0, 11, 0, 5, 0.3, 5, "concrete", 0xc9c4ba); g.gable(4.6, 11.3, 2.8, 4.6, "roof", 0x9a8f8c, "plaster", tint);
  g.box(0, -1, 0, 4, 1.3, 3.2, "concrete", 0xb6b2a8);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { b.box(-4.6 + i * 2.2, y, s * 2, 0.45, 0.48, 2.4, "planks", 0x8f7355); b.box(-4.85 + i * 2.2, y + 0.48, s * 2, 0.08, 0.45, 2.4, "planks", 0x8f7355); }
  b.box(6, y, 0, 1, 1, 2.2, "concrete", 0xdad6cc); b.loot(4.6, y, 0); b.loot(-6.4, y, 2.6); b.loot(6.6, y, -2.8); b.loot(0, y, 0);
}

/** Long vaulted hall with side rooms, open at both ends. */
export function vault(b: Builder) {
  const w = 30, d = 10, h = 4.2, y = 0.15, tint = 0xb3b0a5;
  b.box(0, -2, 0, w, 2 + y, d, "concrete", tint);
  for (const s of [-1, 1]) b.wall("x", (s * d) / 2, -w / 2, w / 2, y, h, 0.8, "concrete", tint, s > 0 ? [[-8, 1.6, 0, 2.3], [6, 1.8, 0.95, 2.3]] : [[8, 1.6, 0, 2.3], [-5, 1.8, 0.95, 2.3]]);
  for (const s of [-1, 1]) b.wall("z", (s * w) / 2, -d / 2 + 0.4, d / 2 - 0.4, y, h, 0.8, "concrete", tint, [[0, 4.4, 0, 3.4]]);
  b.box(0, y + h, 0, w + 1.4, 0.8, d + 1.4, "concrete", tint); b.box(0, y + h + 0.8, 0, w - 2, 0.6, d - 2, "concrete", 0xa19e93);
  b.wall("z", -4, -d / 2 + 0.4, -1.2, y, h, 0.3, "concrete", tint); b.wall("z", 5, 1.2, d / 2 - 0.4, y, h, 0.3, "concrete", tint);
  b.wall("x", 1.4, 5, w / 2 - 0.4, y, h, 0.3, "concrete", tint, [[9.5, 1.5, 0, 2.3]]); b.wall("x", -1.4, -w / 2 + 0.4, -4, y, h, 0.3, "concrete", tint, [[-9, 1.5, 0, 2.3]]);
  desk(b, 12.4, 3.8, y, Math.PI); locker(b, 7, 4.2, y, Math.PI); locker(b, 8.1, 4.2, y, Math.PI); desk(b, -12, -3.8, y, 0); rack(b.at(-1, 3.3), 0, 0, y); crates(b.at(1, -3.4)); crates(b.at(-11, 3, 0.4));
  b.loot(11, y, 3); b.loot(-11, y, -3); b.loot(0, y, 0); b.loot(-7, y, 3.4); b.loot(4, y, -3); b.loot(-6, y, -3);
}

/** Cars and barricades at the edge of the city, where the streets are closed. */
export function roadblock(b: Builder) {
  for (const x of [-3.6, 0, 3.6]) barrier(b, x, 0, 0); container(b.at(0, 3.4), b.rng.pick([0x59724f, 0x8b4d3b, 0x3f6478])); hedgehog(b, -5, -1.6); hedgehog(b, 5, -1.6);
}
/** Small town: flats with balconies round a square, shops and a house or two. */
export function town(b: Builder, mats: [MatId, number][] = [["plaster", 0xe9ddc6], ["brick", 0xe2d6c8]]) {
  block(b.at(-17, -13, 0.08), ...mats[0]); block(b.at(15, 15, Math.PI + 0.1), ...mats[1 % mats.length]);
  shop(b.at(2, -20, -0.05), 0x3f6478); shop(b.at(-20, 9, 1.62), 0xa8483a); house(b.at(20, -9, 1.5), 9, 7); house(b.at(-3, 22, 3.1), 9.5, 7);
  well(b, 1, 1); lamp(b, -6, -5); lamp(b, 8, 5); car(b, 9, -13, 1.2, 0x8a8474); barrier(b, -8, 14, 0.4); sandbags(b, 6, 9, 0.5); crates(b.at(-9, 2)); barrel(b, 11, -3);
  b.lowWall(-4, -9, 6, 0.1); b.lowWall(10, 1, 5, 1.6); b.tree(-2, -4, 1, 1.05); b.tree(5, 14, 1, 0.95); b.bush(-12, -2); b.bush(13, 5); b.tall(-27, 0, 3.5); b.tall(27, 4, 3.5);
  b.park(-5, 7, 0.4); b.park(12, -20, 1.7); b.loot(3, 0, -4); b.loot(-10, 0, 8);
}
/** Half the width of a small village, fences and all. */
export const CLUSTER = 31;
/** A few homes close together: around a green with a well, or in two rows along a lane. The way in comes from local -z. */
export function cluster(b: Builder, kind: number) {
  const r = b.rng, at: [number, number, number][] = [];
  if (kind % 2) { for (const s of [-1, 1]) for (const z of [-19, -4, 11]) at.push([s * (11.5 + r.range(0, 1.5)), z + r.range(-0.8, 0.8) + (s > 0 ? 3 : 0), (s * Math.PI) / 2 + r.range(-0.06, 0.06)]); }
  else for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 7 + 1 / 14) * TAU, d = 19 + r.range(-0.6, 1); at.push([-Math.sin(a) * d, -Math.cos(a) * d, a + Math.PI + r.range(-0.1, 0.1)]); }
  const shopAt = r.int(at.length), tallAt = (shopAt + 1 + r.int(at.length - 1)) % at.length;
  at.forEach(([x, z, yaw], i) => { const q = b.at(x, z, yaw); if (i === shopAt && kind % 3 === 0) shop(q, r.pick([0xa8483a, 0x3f6478, 0x6b7f52])); else if (i === tallAt) block(q, "plaster", r.pick(PLASTERS)); else house(q, r.range(8.6, 9.5), r.range(6.6, 7.1)); });
  if (kind % 2) { well(b, 0, 23); lamp(b, 4.6, -12); lamp(b, -4.6, 5); crates(b.at(-5, 20)); car(b, 4.4, -4.5, 0.1, r.pick([0x7d3b32, 0x3d5566, 0x8a8474])); b.tree(-11, 26, 1, 1); b.tree(9, 26, 1, 0.9); b.park(-3.6, -14, 0); }
  else { well(b, 0, 3); lamp(b, 5, -6); lamp(b, -6, 6); car(b, 6.5, 2, r.range(0, 3), r.pick([0x7d3b32, 0x3d5566, 0x8a8474])); crates(b.at(-6.5, -2, 0.4)); b.tree(3, 9, 1, 1.05); b.lowWall(-4, 9, 4, 0.3, "brick"); b.park(3.6, -9, 0); }
  barrel(b, kind % 2 ? 5 : -3, kind % 2 ? 17 : -6);
}
/** Tents, a hide and stores around a fire pit. */
export function camp(b: Builder) {
  tent(b.at(-12, -9, 0.4)); tent(b.at(2, -15, -0.1)); tent(b.at(14, -5, -1.2)); hide(b.at(-16, 9, 2.4)); hide(b.at(15, 13, -2.4)); bunker(b.at(0, 16, Math.PI));
  container(b.at(-3, 4, 0.9), 0x59724f); crates(b.at(6, -4)); crates(b.at(-7, -2, 0.8)); logs(b, 3, 2, 0.3); logs(b, 6, 5, 1.9); sandbags(b, -19, -1, 1.6); sandbags(b, 19, 4, 1.5); truck(b, 8, -18, 0.3); barrel(b, 0, -8);
  b.park(-8, 12, 1.2); b.park(20, -14, 0.2); b.loot(-2, 0, -4); b.loot(9, 0, 1); b.loot(-10, 0, 3);
}
/** One stop beside a road. Local -z faces the road. */
export function wayside(b: Builder, kind: number, dusty: boolean) {
  const r = b.rng;
  if (kind === 0) { if (dusty) mudhouse(b.at(0, 0), 9, 7); else house(b.at(0, 0), 9, 7); car(b, -8.5, -3, 1.4, 0x6f6a48); b.lowWall(7.5, -3, 5, 1.5); }
  else if (kind === 1) { block(b.at(0, 1), dusty ? "concrete" : "plaster", dusty ? 0xe0c9a0 : r.pick(PLASTERS)); crates(b.at(-8, -3)); }
  else if (kind === 2) { shed(b.at(-2, 2, 0.05)); hide(b.at(8, 4, 0.3)); b.prop("hay", 5, 0, -3, 1); b.cyl(5, 0, -3, 0.85, 1.35); }
  else if (kind === 3) { ruin(b.at(0, 1), 10, 7); barrier(b, -7, -5, 0.3); hedgehog(b, 7, -4); }
  else if (kind === 4) { shop(b.at(0, 1), r.pick([0xa8483a, 0x3f6478, 0x6b7f52])); barrel(b, 6.4, -2); }
  else { tent(b.at(-3, 2, 0.1)); hide(b.at(6, 3, Math.PI)); logs(b, 0, -4, 0.2); }
  b.park(-6, -8.5, Math.PI / 2); b.loot(4.5, 0, -5.5);
}
export const circle = (n: number, r: number, f: (x: number, z: number, a: number, i: number) => void) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU; f(Math.cos(a) * r, Math.sin(a) * r, a, i); } };
/** Two crossed containers, one on top of the other. */
export function stack(b: Builder, x: number, z: number) { container(b.at(x, z), 0x8b4d3b); container(b.at(x, z, 0.35).up(2.62), 0x6d7a68); }
/** Container port or river docks: stacks, two sheds and room to drive between them. */
export function port(b: Builder) {
  hangar(b.at(-14, -14), 0x8fa0a6, true); hangar(b.at(14, 15, Math.PI), 0x9c5a45); block(b.at(16, -16, Math.PI), "brick", 0xd9d0c4);
  stack(b, -16, 8); stack(b, -8, 17); stack(b, 1, 3); container(b.at(-20, 20, 1.5), 0xb08a3f); container(b.at(4, -6, 0.1), 0x3f6478); container(b.at(-4, 9, 1.57), 0x59724f);
  truck(b, 9, 0, 0.2); crates(b.at(-6, -3)); crates(b.at(22, 2)); barrel(b, 0, -14); barrel(b, 0.8, -14.4); lamp(b, 6, -11); lamp(b, -11, 1); sandbags(b, 20, -5, 0.2);
  b.park(8, 6, 1.5); b.park(-2, -20, 0);
}
/** Turbine hall, tanks and an office. */
export function plant(b: Builder) {
  hangar(b.at(-7, -9), 0x9a8f7a, true); block(b.at(13, 9, -Math.PI / 2), "concrete", 0xc9ccc6);
  for (const [x, z] of [[-14, 11], [-8, 13], [12, -13]]) { b.prop("silo", x, 0, z); b.cyl(x, 0, z, 2.4, 9.5); }
  for (const z of [6, 7.2]) b.box(0, 2.6, z, 16, 0.4, 0.4, "metal", 0x8a8f88, { solid: false }); for (const x of [-6, 0, 6]) b.box(x, 0, 6.6, 0.25, 2.8, 1.8, "metal", 0x6b7f78);
  container(b.at(1, 14, 0.1), 0x59724f); crates(b.at(3, -1)); barrier(b, -1, 2, 0.6); truck(b, 14, -4, 1.4); b.prop("mast", -17, 0, 4); b.hid(-17, 0, 4, 1.2, 18, 1.2);
}
/** A lone building or two at the edge of the map, for whoever goes that far. */
export function outpost(b: Builder, kind: number, dusty: boolean) {
  if (kind === 0) { bunker(b.at(-5, 2)); tower(b.at(9, -4, 0.4)); sandbags(b, -3, -7, 0.1); container(b.at(7, 8, 0.4), 0x6d7a68); }
  else if (kind === 1) { shed(b.at(-3, 4, 0.05)); stack(b, 9, 4); crates(b.at(2, -5)); car(b, -9, -5, 0.4, 0x6f6a48); }
  else if (kind === 2) { if (dusty) mudhouse(b.at(-4, 2, 0.1), 10, 7.5); else house(b.at(-4, 2, 0.1), 10, 7.4); hide(b.at(8, 6, -2)); logs(b, 7, -4, 0.4); well(b, -9, -8); }
  else { block(b.at(-4, 2, 0.05), dusty ? "concrete" : "brick", dusty ? 0xe0c9a0 : 0xd9d0c4); ruin(b.at(9, 3, 1.5), 9, 6); barrier(b, 5, -7, 0.4); }
  b.park(1, -11, Math.PI / 2);
}
/**
 * A long road bridge along local x from 0 to `len`, its deck at height 0. Walls along both sides give cover, wrecks and
 * sandbags break up the view, and a lane always stays open for vehicles.
 */
export const BRIDGE_W = 10;
export function bridge(b: Builder, len: number, deep: number, truss: boolean) {
  const r = b.rng, W = BRIDGE_W, n = Math.max(2, Math.round(len / 9)), s = len / n, edge = W / 2 - 0.15, dark = 0x74746f, pale = 0xc2beb2, steel = 0x5f7a72;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * s;
    b.box(x, -0.9, 0, s, 0.94, W, "concrete", dark);
    b.box(x, 0.03, 0, s * 0.42, 0.03, 0.16, "plaster", 0xe8e2cf, { solid: false });
    for (const q of [-1, 1]) {
      b.box(x, -1.05, q * edge, s, 2.05, 0.3, "concrete", pale); b.box(x, 1, q * edge, s, 0.1, 0.46, "concrete", 0xd2cec2, { solid: false });
      if (truss) {
        b.box(i * s + 0.15, 0.9, q * (edge + 0.02), 0.32, 5.1, 0.32, "metal", steel); b.box(x, 5.9, q * (edge + 0.02), s, 0.36, 0.36, "metal", steel);
        b.box(x, 3.3, q * (edge + 0.02), s, 0.16, 0.16, "metal", steel);
      }
    }
    if (truss) b.box(i * s + 0.15, 5.9, 0, 0.28, 0.32, W, "metal", steel);
    // Lamps on both sides in turn, close enough that their light meets.
    if (i % 2) lamp(b, x, (i % 4 === 1 ? 1 : -1) * (edge - 0.45), (i % 4 === 1 ? 1 : -1) * Math.PI / 2);
    // piers stand in the river bed
    if (i && i % 2 === 0) { b.box(i * s, -deep, 0, 1.7, deep - 0.9, W - 2.4, "concrete", 0xaaa69a); b.box(i * s, -1.9, 0, 2.3, 1, W - 0.8, "concrete", pale); }
  }
  for (let x = 16, side = r.pick([-1, 1]); x < len - 14; x += r.range(17, 26), side = -side) {
    const k = r.int(4), z = side * 3.4;
    if (k === 0) car(b, x, z, r.range(-0.25, 0.25), r.pick([0x7d3b32, 0x3d5566, 0x8a8474, 0x4f5b46])); else if (k === 1) sandbags(b, x, z, Math.PI / 2, 3); else if (k === 2) barrier(b, x, z, Math.PI / 2 + r.range(-0.2, 0.2)); else crates(b.at(x, side * 3.6, side > 0 ? 0 : Math.PI));
  }
}
