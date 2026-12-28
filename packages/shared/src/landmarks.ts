import * as B from "./buildings";
import type { Builder, MatId } from "./map";

/** Places that stand only once on a whole map: large, far out, and worth the way. */
export type LandmarkId = "base" | "shipyard" | "containers" | "nuclear" | "school" | "prison" | "city" | "airport";
export interface Landmark { name: string; /** everything lies within this many metres of the middle; the gate faces local -z */ r: number; /** half its width and half its depth */ hx: number; hz: number; /** distance from the middle to the gate */ gate: number; build(b: Builder): void }

type Room = (b: Builder, x: number, z: number, y: number, i: number, floor: number) => void;
interface Plan { w: number; d: number; n: number; mat: MatId; tint: number; /** width of a room */ rw: number; /** what stands in each, seen from its middle, and what fills the wall above the floors */ room: Room; band?: number }

/** A long building with `n` floors: rooms along the front, a corridor behind them, and stairs at its ends up to the roof. */
function long(b: Builder, { w, d, n, mat, tint, rw, room, band }: Plan) {
  const y0 = 0.3, H = 3.4, t = 0.28, sz = d / 2 - t / 2 - 0.75, zEdge = sz - 0.85, zc = zEdge - 2.6, cols = Math.max(3, Math.round(w / rw)), cw = w / cols, mid = cols >> 1, at = (i: number) => -w / 2 + cw * (i + 0.5);
  b.box(0, -2, 0, w + 0.4, 2 + y0, d + 0.4, "concrete", 0xb9b5ab);
  for (let f = 0; f < n; f++) {
    const y = y0 + f * H, side = f % 2 ? 1 : -1, s0 = side * (w / 2 - 1.1), run = Math.ceil(H / 0.3) * 0.36, ww = Math.min(cw - 1.1, 3);
    const all = Array.from({ length: cols }, (_, i) => i), dark = (x: number) => Math.abs(x - (s0 - (side * run) / 2)) < run / 2 + ww / 2 + 0.6;
    b.wall("x", -d / 2, -w / 2, w / 2, y, H - 0.01, t, mat, tint, all.map((i) => (f === 0 && i === mid ? [at(i), 2.4, 0, 2.6] : [at(i), ww, 0.95, 2.45])));
    b.wall("x", d / 2, -w / 2, w / 2, y, H - 0.01, t, mat, tint, all.filter((i) => !dark(at(i)) && (i % 2 === mid % 2 || cols < 6)).map((i) => (f === 0 && i === mid ? [at(i), 1.5, 0, 2.3] : [at(i), ww, 0.95, 2.45])));
    for (const s of [-1, 1]) b.wall("z", (s * w) / 2, -d / 2 + t / 2, d / 2 - t / 2, y, H - 0.01, t, mat, tint, f === 0 && s === -side ? [[zc + 1.3, 1.5, 0, 2.3]] : [[zc + 1.3, 1.4, 0.95, 2.3]]);
    b.wall("x", zc, -w / 2 + t / 2, w / 2 - t / 2, y, H - 0.2, 0.16, "plaster", 0xcfcbbf, all.map((i) => (i === mid && f === 0 ? [at(i), 2.4, 0, 2.6] : [at(i) + cw * 0.2, 1.4, 0, 2.2])));
    for (let i = 1; i < cols; i++) b.box(-w / 2 + cw * i, y, (-d / 2 + zc) / 2, 0.16, H - 0.2, zc + d / 2 - 0.1, "plaster", 0xcfcbbf);
    b.slabStairs(s0, sz, side > 0 ? -1 : 1, y, H, 1.4, "concrete", 0xb8b4ab);
    const e0 = s0 + side * 0.4, e1 = s0 - side * (run + 0.05), lo = Math.min(e0, e1), hi = Math.max(e0, e1), top = y + H - 0.2;
    b.box(0, top, (-d / 2 + zEdge) / 2, w, 0.2, zEdge + d / 2, "concrete", 0xb0aca4);
    b.box((-w / 2 + lo) / 2, top, (zEdge + d / 2) / 2, lo + w / 2, 0.2, d / 2 - zEdge, "concrete", 0xb0aca4);
    b.box((hi + w / 2) / 2, top, (zEdge + d / 2) / 2, w / 2 - hi, 0.2, d / 2 - zEdge, "concrete", 0xb0aca4);
    b.box((lo + hi) / 2 + side * 0.3, top + 0.2, zEdge - 0.06, hi - lo - 0.7, 0.95, 0.08, "metal", 0x8a8f88);
    if (band) b.box(0, y + H - 0.62, -d / 2 - t / 2 - 0.02, w, 0.34, 0.06, mat, band, { solid: false });
    for (const i of all) if (f || i !== mid) { room(b, at(i), (-d / 2 + zc) / 2, y, i, f); b.loot(at(i) + 0.4, y, zc - 1.1); }
    b.loot(-side * (w / 2 - 2), y, zc + 1.2); if (f === 0) b.loot(at(mid) + 1, y, zc - 2);
  }
  const top = y0 + n * H;
  for (const s of [-1, 1]) { b.box(0, top - 0.2, s * (d / 2 + 0.16), w + 0.6, 1.1, 0.3, mat, tint); b.box(s * (w / 2 + 0.16), top - 0.2, 0, 0.3, 1.1, d, mat, tint); }
  b.box(w * 0.2, top, -1, 2.6, 1.2, 1.6, "metal", 0x9aa09b); b.box(-w * 0.24, top, -1.6, 1.8, 0.95, 1.8, "metal", 0x9aa09b);
}
const office: Room = (b, x, z, y, i) => { B.desk(b, x - 0.6, z - 1, y, i % 2 ? 0 : Math.PI / 2); B.chair(b, x - 0.6, z + 0.2, y, 0.3); if (i % 2) B.locker(b, x - 2, z - 1.6, y, Math.PI / 2); else { b.prop("shelf", x + 1.8, y, z - 1.8); b.hid(x + 1.8, y, z - 1.8, 1.6, 1.9, 0.5); } };
/** Black lines and white dashes on the ground. */
const strip = (b: Builder, x: number, z: number, w: number, d: number, tint: number, y = 0.03, yaw = 0) => b.box(x, y - 0.28, z, w, 0.28, d, "concrete", tint, { yaw, solid: false });
const paint = (b: Builder, x: number, z: number, w: number, d: number, tint = 0xe4e0d2, y = 0.05, yaw = 0) => b.box(x, y - 0.03, z, w, 0.03, d, "plaster", tint, { yaw, solid: false });
/** Mesh fence on posts: bullets pass, players climb over. */
function fenced(b: Builder, hx: number, hz: number, gate: number) {
  const run = (axis: "x" | "z", at: number, from: number, to: number) => {
    const l = to - from, n = Math.max(1, Math.round(l / 5)), put = (p: number, w: number, y: number, h: number, t: number, tint: number, o = {}) => (axis === "x" ? b.box(p, y, at, w, h, t, "metal", tint, o) : b.box(at, y, p, t, h, w, "metal", tint, o));
    for (let i = 0; i <= n; i++) put(from + (l * i) / n, 0.1, -0.6, 2.5, 0.1, 0x7c837d);
    for (const y of [0.25, 0.8, 1.35, 1.8]) put((from + to) / 2, l, y, 0.05, 0.04, 0x8b928c, { solid: false });
    put((from + to) / 2, l, 0, 1.85, 0.08, 0xffffff, { vis: false, soft: true });
  };
  run("x", -hz, -hx, -gate); run("x", -hz, gate, hx); run("x", hz, -hx, hx); run("z", -hx, -hz, hz); run("z", hx, -hz, hz);
}
/** An open container that can be walked into. */
function open(b: Builder, tint: number) {
  b.box(0, 0.02, 0, 6.06, 0.12, 2.44, "corrugated", tint); b.box(0, 2.5, 0, 6.06, 0.1, 2.44, "corrugated", tint);
  for (const s of [-1, 1]) b.box(0, 0.14, s * 1.18, 6.06, 2.36, 0.08, "corrugated", tint); b.box(-2.99, 0.14, 0, 0.08, 2.36, 2.28, "corrugated", tint);
  b.box(3.6, 0.14, 1.75, 0.07, 2.36, 1.2, "corrugated", tint, { yaw: 0.6 }); b.loot(-1.4, 0.14, 0);
}
const TINTS = [0x8b4d3b, 0x59724f, 0x3f6478, 0xb08a3f, 0x6d7a68, 0x7c4a57, 0x9a968a];

/** Headquarters over a parade ground, armour in rows, missile trucks and hangars behind a wall. */
function base(b: Builder) {
  B.perimeter(b, 50, 40, { n: 0, s: null, e: null, w: 6 });
  long(b.at(0, 24), { w: 42, d: 15, n: 3, mat: "concrete", tint: 0x8f977d, rw: 7, band: 0x4c5640, room: office });
  b.prop("radar", 12, 10.5, 24); b.hid(12, 10.5, 24, 3.6, 4, 3.6);
  B.hangar(b.at(-37, 6, Math.PI / 2), 0x7f8a70); B.hangar(b.at(-20, -23), 0x7f8a70, true); B.barracks(b.at(41, 8, -Math.PI / 2)); B.barracks(b.at(27, -28));
  B.tower(b.at(-40, -33, Math.PI)); B.tower(b.at(43, -33)); B.tower(b.at(38, 33)); B.bunker(b.at(-38, 29, Math.PI / 2));
  // Parade ground with its flag, and the landing pad beside it.
  strip(b, 0, 4, 26, 18, 0x85837a); for (const x of [-9, -3, 3, 9]) paint(b, x, 4, 0.18, 14);
  b.box(0, 0, 13.4, 0.14, 11, 0.14, "metal", 0xc9ccc6); b.box(1.3, 9.2, 13.4, 2.5, 1.5, 0.04, "plaster", 0x6b7650, { solid: false }); b.box(0, 0, 13.4, 1.8, 0.4, 1.8, "concrete", 0xb5b1a7);
  strip(b, 25, -10, 15, 15, 0x6f6f6a); paint(b, 22.6, -10, 0.9, 6.5); paint(b, 27.4, -10, 0.9, 6.5); paint(b, 25, -10, 4, 0.9);
  for (const x of [-11, -4]) B.tank(b, x, -4.5, Math.PI / 2 + 0.03 * x); B.tank(b, -11, 11, Math.PI / 2);
  for (const [x, z, a] of [[11, -26, 0.1], [30, 22, 1.5]]) { b.prop("missile", x, 0, z, a); const c = b.at(x, z, a); c.hid(0, 0.4, 0, 7.4, 1.1, 2.3); c.hid(1.1, 1.5, 0, 5, 1.6, 2.2); }
  B.sandbags(b, -6, -33, 0, 4); B.sandbags(b, 6, -33, 0, 4); for (const x of [-9, 9]) B.hedgehog(b, x, -36); B.truck(b, -26, -8, 0.1); B.crates(b.at(14, 14.4)); B.crates(b.at(-30, 17)); B.barrel(b, -24, 14); B.barrel(b, -23.2, 14.4);
  for (const [x, z] of [[-14, -11], [14, -11], [-22, 33], [22, 14]]) B.lamp(b, x, z, 0.8);
  b.park(-2, -20, 1.5); b.park(34, -4, 0); b.park(12, 33, 1.5);
}

/** A freighter on the slip, half finished. Its hold and its bridge can be entered, and two cranes stand over it. */
function shipyard(b: Builder) {
  const s = b.at(0, 20), rust = 0x9c4a36, grey = 0x64757e, deck = 0x6f6a5e, W = 6.5, D = 7.6;
  strip(s, 0, 0, 72, 22, 0x8d8a80);
  for (let x = -26; x <= 22; x += 6) for (const z of [-3, 3]) s.box(x, -0.4, z, 1.2, 1.5, 1.6, "planks", 0x7d6244);
  // Hull: a keel, two skins with gaps cut in them, and a bow that closes in steps.
  s.box(-3, 1.1, 0, 50, 0.4, W * 2 - 2, "plaster", rust);
  for (const q of [-1, 1]) {
    s.wall("x", q * W, -28, 22, 1.1, 3.4, 0.3, "plaster", rust, q < 0 ? [[-12, 4, 0.4, 3], [8, 3, 0.4, 2.8]] : [[2, 4, 0.4, 3]]); s.wall("x", q * W, -28, 22, 4.5, D - 4.5 + 0.95, 0.3, "plaster", grey, [[-2, 2.6, 0.6, 2.1], [14, 2.6, 0.6, 2.1]]);
    s.box(26.6, 1.1, q * 4.2, 10.4, 7.45, 0.3, "plaster", grey, { yaw: q * 0.47 }); s.box(26.6, 1.1, q * 4.24, 10.4, 2.8, 0.34, "plaster", rust, { yaw: q * 0.47, solid: false });
  }
  s.box(31.2, 1.1, 0, 0.5, 8.4, 3.9, "plaster", grey); s.box(-28, 1.1, 0, 0.3, D - 0.15, W * 2, "plaster", grey);
  for (let i = 0; i < 4; i++) { const w = [11, 8.4, 6, 4.2][i]; s.box(23.1 + i * 2.2, D - 0.35, 0, 2.2, 0.35, w, "metal", deck); s.box(23.1 + i * 2.2, 1.1, 0, 2.2, 0.4, w - 1.6, "plaster", rust); }
  // The deck, with one hatch open above the hold.
  s.box(-17.5, D - 0.35, -1.4, 21, 0.35, 10.2, "metal", deck); s.box(-24.8, D - 0.35, 5.1, 6.4, 0.35, 2.8, "metal", deck); s.box(-11.25, D - 0.35, 5.1, 8.5, 0.35, 2.8, "metal", deck); s.box(-19, D, 3.7, 5, 0.95, 0.08, "metal", 0x8a8f88); s.box(13, D - 0.35, 0, 18, 0.35, W * 2, "metal", deck); for (const q of [-1, 1]) s.box(-1.5, D - 0.35, q * 4.75, 11, 0.35, 3.5, "metal", deck);
  s.box(9, D, 0, 8, 1, 6, "corrugated", 0x8b4d3b); s.box(-8.5, D, 0, 3, 1, 6, "metal", 0x9a8f6a); for (const x of [-20, -10, 6, 16]) s.box(x, 1.5, 0, 0.3, 5.7, 0.3, "metal", 0x5d6864);
  s.wall("z", -15, -W + 0.2, W - 0.2, 1.5, 5.7, 0.2, "metal", 0x6d706a, [[2, 1.5, 0, 2.3]]); B.container(s.at(12, 3).up(1.45), 0x3f6478); B.crates(s.at(0, 3.6).up(1.5)); B.crates(s.at(-18, -3).up(1.5));
  // Up into the hold and on to the deck.
  s.slabStairs(-8.5, -W - 1, -1, -0.05, 1.5, 1.8, "planks", 0x9c8563); s.box(-12, -0.05, -W - 1, 3.4, 1.5, 1.9, "planks", 0x9c8563);
  s.slabStairs(-23.2, 4.6, 1, 1.5, D - 1.5, 1.5, "metal", 0x8a8f88);
  s.ladder(4, -W - 0.17, 0, D + 0.95, Math.PI); s.ladder(-12, W + 0.17, 0, D + 0.95, 0);
  // Bridge at the stern, two rooms high.
  const h = s.at(-22.5, 0).up(D); for (const f of [0, 1]) { const y = f * 3; h.wall("x", -3.6, -4, 4, y, 2.9, 0.2, "metal", 0xd8d6cb, [[0, 5, 1, 2.3]]); h.wall("x", 3.6, -4, 4, y, 2.9, 0.2, "metal", 0xd8d6cb, f ? [[0, 5, 1, 2.3]] : [[-2, 1.4, 0, 2.2]]); h.wall("z", 4, -3.5, 3.5, y, 2.9, 0.2, "metal", 0xd8d6cb, f ? [[0, 5.4, 1, 2.3]] : [[1.2, 1.4, 0, 2.2]]); h.wall("z", -4, -3.5, 3.5, y, 2.9, 0.2, "metal", 0xd8d6cb); }
  h.box(0, 2.9, 0.83, 7.8, 0.12, 5.5, "metal", deck); h.box(-2.1, 2.9, -2.7, 3.7, 0.12, 1.5, "metal", deck); h.slabStairs(3.4, -2.7, -1, 0, 3, 1.3, "metal", 0x8a8f88); h.box(0, 5.9, 0, 8.6, 0.2, 8, "metal", 0xc9c6ba); h.box(-1, 6.1, 0, 2, 3.4, 2, "metal", 0xa04a38); h.box(2.4, 6.1, 0, 0.16, 5, 0.16, "metal", 0xc9ccc6);
  B.locker(h, -3.4, 2.6, 0, Math.PI / 2); B.desk(h, -2.6, -1.6, 3.02, Math.PI / 2); h.loot(-1.6, 0, 1); h.loot(-1.5, 3.02, 1.6); h.loot(1.6, 3.02, 2);
  for (const [x, z] of [[-18, 0], [-6, -3], [4, 4], [9, -3.6], [18, 0], [-24, -4]]) s.loot(x, 1.5, z);
  // Two cranes that ride on rails along both sides.
  for (const z of [-10.4, 10.4]) s.box(0, -0.1, z, 72, 0.2, 0.3, "metal", 0x5d5a52, { solid: false });
  for (const [x, yellow] of [[-8, 0xd9a53a], [16, 0x5f8aa3]]) {
    for (const z of [-10.4, 10.4]) { for (const q of [-2.4, 2.4]) s.box(x + q, 0, z, 0.8, 18, 0.8, "plaster", yellow); s.box(x, 0.2, z, 6.4, 1.1, 1.2, "plaster", yellow); s.box(x, 9, z, 4.6, 0.5, 0.5, "plaster", yellow); }
    for (const q of [-2.4, 2.4]) s.box(x + q, 18, 0, 0.9, 1.6, 30, "plaster", yellow); s.box(x, 16.6, 2, 3, 1.5, 2.4, "metal", 0x2f383c); s.box(x, 12, 2, 0.12, 5, 0.12, "metal", 0x22282a, { solid: false }); s.box(x, 11.3, 2, 0.9, 0.8, 0.5, "metal", 0x22282a);
  }
  B.hangar(b.at(-34, -20), 0x7d929c, true); B.hangar(b.at(33, -21, Math.PI), 0x9c5a45); long(b.at(0, -10, Math.PI), { w: 24, d: 11, n: 2, mat: "brick", tint: 0xd2c4b6, rw: 6, room: office });
  for (const [x, z] of [[-50, 0], [47, 2]]) B.stack(b, x, z); B.container(b.at(-10, -30, 0.2), TINTS[3]); open(b.at(12, -32, 2.8), TINTS[1]); open(b.at(-54, 12, 1.4), TINTS[0]); B.truck(b, 16, -4, 0.3); B.crates(b.at(-16, -3)); B.crates(b.at(44, 16)); B.logs(b, -46, 24, 1.3); B.logs(b, -48.4, 24.5, 1.3);
  for (const [x, z] of [[-18, -32], [18, -32], [-40, 6], [42, 8]]) B.lamp(b, x, z, 1.2); b.park(2, -24, 1.5); b.park(-20, -34, 1.5); b.park(26, -6, 0.2);
}

/** Lanes between stacks up to four high, under one great gantry crane. */
function containers(b: Builder) {
  const r = b.rng; fenced(b, 47, 38, 5); strip(b, 0, 4, 90, 62, 0x7e7c74);
  for (let i = 0; i < 6; i++) for (let k = 0; k < 5; k++) {
    const x = -33 + i * 9.4 + (i > 2 ? 10 : 0), z = -10 + k * 9; if ((i + k * 2) % 7 === 3) { open(b.at(x, z, r.chance(0.5) ? 0 : Math.PI), r.pick(TINTS)); if (r.chance(0.6)) B.container(b.at(x, z).up(2.6), r.pick(TINTS)); continue; }
    const n = 1 + r.int(4); for (let h = 0; h < n; h++) for (const q of h < n - 1 || r.chance(0.6) ? [-1, 1] : [1]) B.container(b.at(x, z + q * 1.26).up(h * 2.6), r.pick(TINTS));
  }
  // The crane rolls along the whole yard and stands somewhere in the middle.
  for (const x of [-41.45, 41.45]) { for (const z of [3.4, 10.6]) b.box(x, 0, z, 1.1, 19, 1.1, "plaster", 0xbf4a33); b.box(x, 0.2, 7, 1.6, 1.3, 13, "plaster", 0xbf4a33); b.box(x, 10, 7, 0.6, 0.6, 9, "plaster", 0xbf4a33); b.box(x, -0.1, 4, 0.3, 0.2, 60, "metal", 0x5d5a52, { solid: false }); }
  for (const z of [3.4, 10.6]) b.box(0, 19, z, 84, 1.9, 1, "plaster", 0xbf4a33); for (let x = -40; x <= 40; x += 10) b.box(x, 19.5, 7, 0.5, 0.6, 7, "plaster", 0x8c3727);
  b.box(-4, 17.6, 7, 4, 1.4, 5, "metal", 0x2f383c); for (const q of [-1.2, 1.2]) b.box(-4 + q, 11.4, 7, 0.1, 6.4, 0.1, "metal", 0x22282a, { solid: false }); B.container(b.at(-4, 7).up(8.7), TINTS[3]);
  b.ladder(42.02, 3.4, 0, 20.9, Math.PI / 2);
  B.hangar(b.at(-28, -27), 0x8fa0a6, true); long(b.at(26, -27, Math.PI), { w: 26, d: 11, n: 2, mat: "corrugated", tint: 0xb9bdb4, rw: 6.5, room: office });
  B.truck(b, 0, -24, 1.5); B.truck(b, -4, 18, 1.6); for (const [x, z] of [[-10, -34], [10, -34], [1, 30]]) B.lamp(b, x, z, 1.5); B.crates(b.at(5, -14)); B.barrier(b, -7, -36, 0.2); B.barrier(b, 7, -36, -0.2); B.crates(b.at(-2, 33)); b.park(3, -31, 1.5); b.park(2, 4, 0); b.park(-13, -17, 1.5);
}

/** Two cooling towers, a reactor under its dome, and halls full of pipes. */
function nuclear(b: Builder) {
  fenced(b, 58, 44, 6);
  for (const x of [-38, -8]) { b.prop("cooling", x, 0, 24); b.cyl(x, -1, 24, 13, 8); b.cyl(x, 7, 24, 10.6, 10); b.cyl(x, 17, 24, 8.8, 19); }
  // Reactor: thick walls, a ring gallery inside and the core behind glass.
  const c = b.at(28, 18), wall = 0xd3d1c8; c.box(0, -2, 0, 26, 2.2, 26, "concrete", 0xb0ada3);
  c.wall("x", -12.5, -13, 13, 0.2, 11, 0.8, "concrete", wall, [[0, 4, 0, 3.6], [-8, 2, 5.6, 7]]); c.wall("x", 12.5, -13, 13, 0.2, 11, 0.8, "concrete", wall, [[7, 1.5, 0, 2.4]]); for (const s of [-1, 1]) c.wall("z", s * 12.6, -12.1, 12.1, 0.2, 11, 0.8, "concrete", wall, s < 0 ? [[-4, 1.5, 0, 2.4]] : [[4, 2, 5.6, 7]]);
  c.box(0, 11.2, 0, 26.4, 0.5, 26.4, "concrete", 0xb0ada3); b.prop("dome", 28, 11.7, 18); c.cyl(0, 11.7, 0, 10.4, 4.6); c.cyl(0, 16.3, 0, 7.4, 3.4);
  c.box(0, 0.2, 1, 7, 4, 7, "plaster", 0x7d8c90); c.box(0, 4.2, 1, 5.4, 0.3, 5.4, "metal", 0x93a86a); for (const [x, z] of [[-1.6, -0.6], [1.6, -0.6], [-1.6, 2.6], [1.6, 2.6]]) c.box(x, 4.5, z, 0.5, 6.6, 0.5, "metal", 0x8a8f88);
  c.slabStairs(-11.3, -7, 1, 0.2, 4, 1.6, "metal", 0x8a8f88); c.box(0.7, 4, -10.2, 15, 0.2, 4.2, "metal", 0x7a7f7a); c.box(10.2, 4, 0, 4.2, 0.2, 24, "metal", 0x7a7f7a); c.box(0, 4, 10.2, 16.4, 0.2, 4.2, "metal", 0x7a7f7a); c.box(8.2, 4.2, 0, 0.08, 1, 16, "plaster", 0xb98b2f); c.box(1.9, 4.2, -8.1, 12.6, 1, 0.08, "plaster", 0xb98b2f);
  c.box(-5.8, 4, -7, 2.4, 0.2, 2.2, "metal", 0x7a7f7a); B.desk(c, 10.6, -4, 4.2, -Math.PI / 2); B.desk(c, 10.6, -1.6, 4.2, -Math.PI / 2); B.locker(c, 11.6, 6, 4.2, -Math.PI / 2); B.crates(c.at(-9, 8).up(0.2)); for (const [x, y, z] of [[-9, 0.2, 2], [7, 0.2, -8], [6, 0.2, 9], [-6, 0.2, 10], [2, 4.2, -10], [10, 4.2, 9], [-4, 4.2, 10.4]]) c.loot(x, y, z);
  // Turbine halls in a row, their pipes, and the control block.
  B.hangar(b.at(-34, -18), 0x9fb0ae, true); B.hangar(b.at(-8, -18), 0x9fb0ae); long(b.at(30, -20), { w: 30, d: 13, n: 2, mat: "concrete", tint: 0xc4c8c2, rw: 6, band: 0xb98b2f, room: office });
  for (const z of [-7, -5.4]) { b.box(-14, 4.6, z, 68, 0.9, 0.9, "metal", 0xb9bdb6, { solid: false }); for (let x = -46; x <= 18; x += 8) b.box(x, 0, z, 0.3, 4.6, 0.3, "metal", 0x6b7f78); }
  for (const x of [-38, -8]) b.box(x, 4.6, 3, 0.9, 0.9, 16, "metal", 0xb9bdb6, { solid: false }); b.prop("chimney", 50, 0, -2); b.cyl(50, -1, -2, 1.7, 40);
  for (let i = 0; i < 4; i++) { const x = -52 + i * 6; b.box(x, 0, -34, 3, 2.6, 2.2, "metal", 0x75807a); for (const q of [-0.8, 0, 0.8]) b.box(x + q, 2.6, -34, 0.16, 1.1, 0.16, "metal", 0xa65a3c, { solid: false }); }
  for (const x of [44, 49]) { b.prop("silo", x, 0, 34); b.cyl(x, 0, 34, 2.4, 9.5); } B.truck(b, 8, -34, 0.2); B.crates(b.at(8, 2)); B.crates(b.at(-22, 6)); B.barrel(b, 6, 6); B.barrel(b, 6.8, 6.5); B.barrel(b, 6.2, 7.2);
  for (const [x, z] of [[-10, -39], [10, -39], [11, 0], [-23, 34], [50, 14]]) B.lamp(b, x, z, 1.5); b.park(2, -30, 0); b.park(12, 34, 1.5); b.park(-50, 4, 0);
}

/** Classrooms on both sides of a clock tower, a gym, and a field with a track. */
function school(b: Builder) {
  const classes: Room = (q, x, z, y, i, f) => { if ((i + f) % 4 === 3) { office(q, x, z, y, i, f); return; } q.box(x - 3.1, y + 1, z, 0.06, 1.2, 2.8, "plaster", 0x24382d, { solid: false }); for (const dx of [-1.4, 0.4, 2.2]) for (const dz of [-1.5, 0.6]) { q.box(x + dx, y + 0.7, z + dz, 0.6, 0.05, 1.1, "planks", 0xb48f62); q.box(x + dx, y, z + dz, 0.08, 0.7, 0.9, "metal", 0x59605a); } };
  long(b.at(-18, -6), { w: 30, d: 13, n: 3, mat: "brick", tint: 0xd9b9a2, rw: 7.5, band: 0xe6dfcd, room: classes }); long(b.at(18, -6), { w: 30, d: 13, n: 3, mat: "brick", tint: 0xd9b9a2, rw: 7.5, band: 0xe6dfcd, room: classes });
  // Clock tower over the main door between the two wings.
  const t = b.at(0, -6.5); t.box(0, -1.5, 0, 5.8, 1.8, 11.6, "concrete", 0xb9b5ab); for (const s of [-1, 1]) { t.box(s * 2.7, 0.3, -5.4, 0.5, 14, 0.6, "brick", 0xcaa48c); t.wall("x", s * 5.6, -2.9, 2.9, 0.3, 14, 0.3, "brick", 0xd9b9a2, [[0, 2.4, 0, 2.8]]); t.box(s * 2.9, 11, 0, 0.3, 3.3, 11, "brick", 0xd9b9a2); }
  t.box(0, 3.5, 0, 5.6, 0.2, 11, "concrete", 0xb0aca4); t.box(0, 14.3, 0, 6.8, 0.4, 12.2, "concrete", 0xe6dfcd); t.at(0, 0).gable(7, 14.7, 3, 12.4, "roof", 0x7d4a3c, "brick", 0xd9b9a2);
  t.box(0, 11, -5.82, 2.6, 2.6, 0.1, "plaster", 0xf1ecda, { solid: false }); t.box(0, 12.2, -5.9, 0.12, 1, 0.05, "metal", 0x20282a, { solid: false }); t.box(0.35, 12.2, -5.9, 0.8, 0.12, 0.05, "metal", 0x20282a, { solid: false }); t.loot(1.6, 0.3, 2);
  B.hangar(b.at(-26, 20), 0xb5654a); // the gym
  // Football field inside a running track.
  strip(b, 14, 23, 46, 26, 0x9a5a42); strip(b, 14, 23, 38, 19, 0x5d7440, 0.06); for (const x of [-4, 14, 32]) paint(b, x, 23, 0.16, 18, undefined, 0.08); for (const z of [14, 32]) paint(b, 14, z, 36, 0.16, undefined, 0.08);
  for (const s of [-1, 1]) { const x = 14 + s * 18; for (const z of [20, 26]) b.box(x, 0, z, 0.12, 2.4, 0.12, "metal", 0xe8e6dc); b.box(x, 2.4, 23, 0.12, 0.12, 6.1, "metal", 0xe8e6dc); }
  for (let i = 0; i < 4; i++) b.box(14, 0, 38.2 + i * 0.8, 24, 0.45 * (i + 1), 0.8, "planks", 0x9c8563);
  // The bus never left.
  const bus = b.at(-14, -24, 0.12); bus.box(0, 0.45, 0, 9.4, 2.5, 2.4, "plaster", 0xc9962c); bus.box(0, 1.75, 0, 8.6, 0.75, 2.46, "metal", 0x20282c, { solid: false }); bus.box(-5, 0.45, 0, 1.1, 1.3, 2.1, "plaster", 0xc9962c); for (const x of [-3.4, 3]) bus.box(x, 0, 0, 1, 0.9, 2.5, "metal", 0x1b1b19, { solid: false });
  for (const x of [9, 14, 19, 24]) paint(b, x, -26, 0.16, 5); B.car(b, 11.5, -26, 1.57, 0x6d7a83); B.car(b, 21.5, -26, 1.6, 0x8a4a3a); for (const x of [-7, 7]) { b.tree(x, -21, 1, 0.9); B.lamp(b, x, -30, 1.5); } B.crates(b.at(-40, 6)); B.lamp(b, -10, 34, 0); B.lamp(b, 38, 38, 0); b.park(2, -28, 1.5); b.park(16.5, -26, 0); b.park(-42, -4, 0);
}

/** Cell blocks round a yard, behind a high wall with a watchtower at every corner. */
function prison(b: Builder) {
  const X = 42, Z = 36, H = 5.6, c = 0xb3afa4, wall = (x: number, z: number, w: number, d: number) => { b.box(x, -1, z, w, H + 1, d, "concrete", c); b.box(x, H, z, w + 0.3, 0.25, d + 0.3, "concrete", 0x8f8c83); b.box(x, H + 0.55, z, w > d ? w : 0.05, 0.05, w > d ? 0.05 : d, "metal", 0x5d6864, { solid: false }); b.box(x, H + 0.85, z, w > d ? w : 0.05, 0.05, w > d ? 0.05 : d, "metal", 0x5d6864, { solid: false }); };
  wall(-(X + 4.5) / 2, -Z, X - 4.5, 0.6); wall((X + 4.5) / 2, -Z, X - 4.5, 0.6); wall(-7, Z, X * 2 - 14, 0.6); wall(X - 4, Z, 8, 0.6); wall(-X, 0, 0.6, Z * 2); wall(X, 0, 0.6, Z * 2); b.box(0, 4.6, -Z, 9.6, 1.3, 0.9, "concrete", 0x8f8c83);
  // Watchtowers higher than anything else here, with the ladder on the side of the yard.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const t = b.at(sx * (X - 2.4), sz * (Z - 2.4), sx > 0 ? 0 : Math.PI), steel = 0x59686e; t.box(0, -1, 0, 4.4, 9.5, 4.4, "concrete", c); t.box(0, 8.2, 0, 4.6, 0.3, 4.6, "concrete", 0x8f8c83, { solid: false });
    for (const [x, z, w, d] of [[0, -2.1, 4.4, 0.16], [0, 2.1, 4.4, 0.16], [2.1, 0, 0.16, 4.2], [-2.1, 1.4, 0.16, 1.4], [-2.1, -1.4, 0.16, 1.4]]) t.box(x, 8.5, z, w, 1, d, "metal", steel);
    for (const x of [-2.1, 2.1]) for (const z of [-2.1, 2.1]) t.box(x, 8.5, z, 0.16, 2.5, 0.16, "metal", steel); t.box(0, 11, 0, 5.4, 0.25, 5.4, "metal", 0x4d5a5a); t.ladder(-2.22, 0, 0, 8.5, -Math.PI / 2);
  }
  const cells: Room = (q, x, z, y) => { q.prop("bed", x - 0.4, y, z - 2, 0); q.hid(x - 0.4, y, z - 2, 2, 0.55, 1.05); q.box(x + 1.1, y, z + 0.4, 0.5, 0.5, 0.5, "metal", 0xa7ada8); for (let i = -4; i < 3; i++) if (Math.abs(i * 0.4 + 0.2 - 0.76) > 0.8) q.box(x + i * 0.4 + 0.2, y, z + 2.2, 0.05, 2.4, 0.05, "metal", 0x59605a, { solid: false }); };
  long(b.at(-12, 22), { w: 50, d: 12, n: 3, mat: "concrete", tint: 0xa9a598, rw: 3.9, room: cells }); long(b.at(-29, -6, -Math.PI / 2), { w: 34, d: 12, n: 2, mat: "concrete", tint: 0xa9a598, rw: 3.9, room: cells }); long(b.at(27, -22, Math.PI), { w: 22, d: 12, n: 2, mat: "brick", tint: 0xc9bbae, rw: 5.5, room: office });
  // The yard, with a court and a fence through the middle.
  strip(b, 6, 1, 28, 15, 0x7b7a73); paint(b, 6, 1, 0.14, 14); paint(b, 6, -6, 26, 0.14); paint(b, 6, 8, 26, 0.14); for (const s of [-1, 1]) { const x = 6 + s * 13; b.box(x, 0, 1, 0.18, 3.4, 0.18, "plaster", 0x7d8c90); b.box(x - s * 0.3, 2.9, 1, 0.08, 1.1, 1.8, "plaster", 0xe8e6dc); }
  for (const [x, z] of [[-14, -4], [-14, 4], [30, -6]]) { b.box(x, 0, z, 2.2, 0.78, 0.8, "planks", 0x8f7355); for (const s of [-0.9, 0.9]) b.box(x, 0, z + s, 2.2, 0.42, 0.35, "planks", 0x8f7355); }
  B.hangar(b.at(29, 15, Math.PI / 2), 0x8d9a92); B.truck(b, 4, -26, 1.4); B.crates(b.at(-6, -26)); B.barrier(b, -5, -31, 0.4); B.barrier(b, 6, -31, -0.3); B.sandbags(b, 0, -14, 0, 5); for (const [x, z] of [[-8, -32], [9, -13], [-14, 12], [18, 30]]) B.lamp(b, x, z, 1.5); b.park(0, -21, 0); b.park(-15, -28, 1.5); b.park(0, -44, 1.5);
}

/** Two crossing streets between blocks of flats and towers of glass, seen from half the map away. */
function city(b: Builder) {
  const roadway = 0x55554f; strip(b, 0, 0, 9, 116, roadway); strip(b, 0, 2, 112, 9, roadway, 0.035); for (let i = -13; i <= 13; i++) { if (Math.abs(i) > 1) { paint(b, 0, i * 4, 0.18, 1.8); paint(b, i * 4, 2, 1.8, 0.18); } }
  for (const s of [-1, 1]) for (const q of [-1, 1]) b.box(s * 27, -0.4, 2 + q * 23, 44, 0.52, 36, "concrete", 0xa29f95);
  const g = b.up(0.12); // pavements
  B.tenement(g.at(-14, -14, -Math.PI / 2), 6, "plaster", 0xd9cdb8); B.tenement(g.at(-33, -10, Math.PI), 5, "brick", 0xd9b9a2); B.tenement(g.at(15, 17, Math.PI / 2), 6, "brick", 0xc9a593); B.tenement(g.at(34, 14), 4, "plaster", 0xc9cfc6); B.tenement(g.at(-15, 19, -Math.PI / 2), 5, "plaster", 0xe0cfa8);
  B.sealed(g.at(16, -16), 15, 15, 34, "plaster", 0x7f97a3); B.sealed(g.at(-34, 34), 16, 14, 27, "concrete", 0xa7a498); B.sealed(g.at(40, -34), 14, 14, 23, "plaster", 0xa8937c);
  // The bank: a hall on columns with the strong room in it.
  const k = g.at(37, -12, Math.PI); k.box(0, -1, 0, 18.4, 1.3, 12.4, "concrete", 0xb9b5ab); k.wall("x", -5, -9, 9, 0.3, 5.4, 0.4, "stone", 0xe1dccb, [[0, 3, 0, 3.4], [-5.6, 2.4, 1, 3.6], [5.6, 2.4, 1, 3.6]]); k.wall("x", 6, -9, 9, 0.3, 5.4, 0.4, "stone", 0xe1dccb, [[6, 1.5, 0, 2.3]]); for (const s of [-1, 1]) k.wall("z", s * 8.8, -4.8, 5.8, 0.3, 5.4, 0.4, "stone", 0xe1dccb); for (const x of [-7.5, -2.8, 2.8, 7.5]) k.box(x, 0.3, -6, 0.8, 5.4, 0.8, "stone", 0xe8e3d4);
  k.box(0, 5.7, -0.3, 19, 0.8, 13.2, "concrete", 0xd2cdbd); k.wall("z", -2.6, 1.4, 5.8, 0.3, 3, 0.5, "concrete", 0x8f8c83); k.wall("x", 1.4, -8.6, -2.6, 0.3, 3, 0.5, "concrete", 0x8f8c83, [[-5.6, 1.6, 0, 2.3]]); k.box(-5.6, 3.3, 3.6, 6.2, 0.2, 4.6, "concrete", 0x8f8c83); B.counter(k, 3.6, 0.6, 0.3, 7); for (const [x, z] of [[-6.6, 3.6], [-4.4, 4.6], [3, 3], [6, -3], [-6, -3]]) k.loot(x, 0.3, z);
  B.shop(g.at(-32, 11.6), 0x8a4a3a); B.shop(g.at(-43.5, 11.6), 0x3f6478); B.shop(g.at(38, 30, Math.PI / 2), 0xb08a3f); B.shop(g.at(-16, -34, -Math.PI / 2), 0x59724f); B.block(g.at(-34, -28), "brick", 0xd9d0c4); B.block(g.at(17, 38, Math.PI / 2), "plaster", 0xd8cdb6);
  for (const [x, z, a, c] of [[3.2, -22, 1.5, 0x7d3b32], [-3, 24, 1.6, 0x3d5566], [-24, 4.8, 0.05, 0x8a8474], [22, -1, 3.2, 0x4f5b46], [30, 5, 0.1, 0x6d7a83]]) B.car(b, x, z, a, c);
  for (const [x, z, a] of [[-6, -6, 0.7], [6, 10, -2.4], [-6, -40, 0], [6, 44, 3.1], [-44, -3.6, 1.5], [46, 7.6, -1.5]]) B.lamp(g, x, z, a); B.sandbags(b, 0, -8, 0.1, 5); B.barrier(b, 14, 2.6, 1.4); B.crates(g.at(-26, 24)); b.park(-2.6, -48, 0); b.park(2.8, 50, 0); b.park(-50, 4.4, 1.57); b.park(48, -0.4, 1.57);
}

/** A runway with an airliner at the gate, the terminal, a control tower and hangars. */
function airport(b: Builder) {
  const tar = 0x55554f; strip(b, 0, 40, 126, 17, tar); for (let x = -48; x <= 48; x += 8) paint(b, x, 40, 4, 0.5); for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) paint(b, s * 58, 40 + i * 2.1, 6, 0.9); for (const z of [32, 48]) paint(b, 0, z, 122, 0.2);
  strip(b, -4, 12, 104, 26, 0x85837a, 0.02); strip(b, -40, 29, 9, 12, tar); strip(b, 40, 29, 9, 12, tar); for (const x of [-40, 40]) paint(b, x, 28, 0.3, 12, 0xc9962c); paint(b, -4, 21, 90, 0.3, 0xc9962c);
  // Terminal: one high hall, open to both sides, with a gallery and gates upstairs.
  const t = b.at(-2, -14), W = 50, D = 17, H = 8, wall = 0xd8d9d2; t.box(0, -2, 0, W + 0.6, 2.2, D + 0.6, "concrete", 0xb9b5ab);
  const panes = (xs: number[], doors: number[]): [number, number, number, number][] => [...xs.map((x): [number, number, number, number] => [x, 5, 1, 3.2]), ...doors.map((x): [number, number, number, number] => [x, 3.4, 0, 3])];
  t.wall("x", -D / 2, -W / 2, W / 2, 0.2, H, 0.3, "concrete", wall, panes([-20, -7, 7, 20], [-13.5, 0, 13.5])); t.wall("x", D / 2, -W / 2, W / 2, 0.2, H, 0.3, "concrete", wall, panes([-13, 0, 13], [-20, 6.5, 20])); for (const s of [-1, 1]) t.wall("z", (s * W) / 2, -D / 2 + 0.15, D / 2 - 0.15, 0.2, H, 0.3, "concrete", wall, [[0, 1.5, 0, 2.3]]);
  for (const q of [-1, 1]) for (let x = -21; x <= 21; x += 6) t.box(x, 4.4, q * (D / 2 + 0.17), 4.6, 2.9, 0.06, "metal", 0x2f4148, { solid: false, flat: false });
  t.box(0, H + 0.2, 0, W + 3, 0.5, D + 4, "concrete", 0xa9a79e); t.box(0, H + 0.7, -D / 2 - 1.4, 20, 1.7, 0.3, "plaster", 0x46647a); for (let i = 0; i < 7; i++) t.box(-7.5 + i * 2.5, H + 1.05, -D / 2 - 1.58, 1.4, 1, 0.06, "plaster", 0xe8e6dc, { solid: false });
  t.box(0, 3.7, 5.6, W - 0.6, 0.2, 5.4, "concrete", 0xb0aca4); t.box(0, 3.9, 2.95, W - 12, 1, 0.08, "metal", 0x8a8f88); for (const [x, dir] of [[-24, 1], [24, -1]] as const) t.slabStairs(x, 1.9, dir, 0.2, 3.7, 1.8, "concrete", 0xb8b4ab); for (let x = -18; x <= 18; x += 9) t.box(x, 0.2, 3.1, 0.5, 3.5, 0.5, "concrete", 0xc9c6ba);
  for (const x of [-9.6, -3.6, 9]) B.counter(t, x, -2, 0.2, 4); for (const x of [-17, -11, 12, 18]) for (const z of [-5.4, -3.6]) { t.box(x, 0.2, z, 3, 0.45, 0.6, "metal", 0x4b6478); t.box(x, 0.65, z + 0.27, 3, 0.45, 0.06, "metal", 0x4b6478, { solid: false }); } for (const x of [-15, -6, 6, 15]) { t.box(x, 3.9, 6, 3, 0.45, 0.6, "metal", 0x4b6478); }
  for (const [x, y, z] of [[-21, 0.2, -4], [-9, 0.2, 0], [0, 0.2, -5], [8, 0.2, 0.6], [21, 0.2, -4], [-14, 0.2, 6], [13, 0.2, 6], [-18, 3.9, 7], [-3, 3.9, 6.6], [10, 3.9, 7], [20, 3.9, 5]]) t.loot(x, y, z);
  // Control tower: a ladder up the shaft, and glass all round at the top.
  const c = b.at(42, -12); c.box(0, -1, 0, 6.6, 18, 6.6, "concrete", 0xc9c6ba); for (const y of [5, 10, 15]) c.box(0, y, 0, 6.7, 0.5, 6.7, "concrete", 0x9c4a38, { solid: false }); c.ladder(-3.32, 0, 0, 17.4, -Math.PI / 2); c.box(0, 17, 0, 6.9, 0.2, 6.9, "concrete", 0xa9a79e);
  for (const q of [-1, 1]) { c.wall("x", q * 2.4, -1.6, 2.8, 17.2, 2.9, 0.18, "metal", 0xd8d9d2, [[0.6, 3.4, 0.9, 2.4]]); c.box(0, 17.2, q * 3.4, 6.9, 0.9, 0.08, "metal", 0x8a8f88); } c.wall("z", 2.8, -2.3, 2.3, 17.2, 2.9, 0.18, "metal", 0xd8d9d2, [[0, 3.6, 0.9, 2.4]]); c.wall("z", -1.6, -2.3, 2.3, 17.2, 2.9, 0.18, "metal", 0xd8d9d2, [[0, 1.5, 0, 2.2]]); c.box(0.5, 20.1, 0, 6, 0.3, 6, "concrete", 0x9c4a38); c.box(1, 20.4, 0, 0.14, 4, 0.14, "metal", 0xc9ccc6); B.desk(c, 2, 0, 17.2, -Math.PI / 2); c.loot(0.4, 17.2, 1.2);
  B.hangar(b.at(-44, -20, Math.PI / 2), 0x8fa0a6); B.hangar(b.at(-44, 6, Math.PI / 2), 0x8fa0a6, true); b.prop("airliner", 6, 0, 13, -Math.PI / 2 + 0.04); const p = b.at(6, 13, -Math.PI / 2 + 0.04); p.hid(0, 1.5, 0, 30, 3.3, 3.4); p.hid(1.5, 1.9, 0, 5, 0.5, 27); p.hid(13.6, 4.6, 0, 3, 5.4, 0.4); p.hid(14, 4.2, 0, 2.4, 0.3, 10); for (const s of [-1, 1]) p.hid(0.4, 0.6, s * 5, 3.4, 1.5, 1.5);
  B.truck(b, 24, 6, 0.4); B.car(b, -20, 2, 0.3, 0xc9962c); B.crates(b.at(18, 20)); B.crates(b.at(-24, 18)); B.sandbags(b, 52, 30, 1.2, 5); for (const x of [-20, -8, 8, 20]) { paint(b, x, -32, 0.16, 5); } B.car(b, -14, -32, 1.57, 0x6d7a83); B.car(b, 13, -32, 1.6, 0x8a4a3a);
  for (const [x, z] of [[-24, -28], [24, -28], [-28, 24], [30, 22]]) B.lamp(b, x, z, 1.5); b.park(0, -34, 1.5); b.park(26, -34, 1.5); b.park(-26, 14, 0); b.park(50, 34, 1.57);
}

export const LANDMARKS: Record<LandmarkId, Landmark> = {
  base: { name: "Military Base", r: 65, hx: 52, hz: 42, gate: 41, build: base }, shipyard: { name: "Shipyard", r: 62, hx: 57, hz: 37, gate: 40, build: shipyard }, containers: { name: "Container Yard", r: 61, hx: 48, hz: 39, gate: 39, build: containers }, nuclear: { name: "Nuclear Plant", r: 73, hx: 59, hz: 45, gate: 45, build: nuclear },
  school: { name: "School", r: 53, hx: 43, hz: 42, gate: 33, build: school }, prison: { name: "Prison", r: 57, hx: 44, hz: 38, gate: 40, build: prison }, city: { name: "City", r: 66, hx: 58, hz: 59, gate: 58, build: city }, airport: { name: "Airport", r: 80, hx: 65, hz: 49, gate: 40, build: airport },
};
