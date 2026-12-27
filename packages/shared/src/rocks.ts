import type { Rock } from "./map";
import { noise2 } from "./rng";

/** How far the surface of rock `v` is from its middle in a direction of length one, before the rock is scaled. */
export function rockShape(v: number, x: number, y: number, z: number) {
  let s = 1 + noise2(x * 1.5 + v * 9, y * 1.5 + z * 1.7, 31 + v) * 0.24 + noise2(x * 4 + z * 3, y * 4 - z * 2, 61 + v) * 0.09;
  // a few flat cuts make it read as split stone instead of a ball
  for (let c = 0; c < 5; c++) {
    const a = c * 2.4 + v, cx = Math.cos(a) * 0.85, cy = 0.25 + (c % 3) * 0.3, cz = Math.sin(a) * 0.85, d = (x * cx + y * cy + z * cz) / Math.hypot(cx, cy, cz);
    if (d > 0) s = Math.min(s, 0.84 / d);
  }
  return s;
}

/** Layers from the middle up (or down) and directions around, of the table that stands in for the shape in collisions. */
const ROWS = 26, STEP = 0.05, TURNS = 40, TAU = Math.PI * 2;
interface Table { up: Float64Array; down: Float64Array; wide: number; top: number; low: number }
const tables: (Table | undefined)[] = [];
/** For every height and direction: how far out the rock reaches at that height or beyond it. */
function table(v: number): Table {
  const have = tables[v]; if (have) return have;
  const up = new Float64Array(ROWS * TURNS), down = new Float64Array(ROWS * TURNS);
  let wide = 0, top = 0, low = 0;
  for (let t = 0; t < TURNS; t++) {
    const a = (t / TURNS) * TAU, c = Math.cos(a), s = Math.sin(a);
    for (let i = -120; i <= 120; i++) {
      const e = (i / 120) * (Math.PI / 2), h = Math.cos(e), y = Math.sin(e), k = rockShape(v, h * c, y, h * s), out = k * h, at = k * y;
      wide = Math.max(wide, out); top = Math.max(top, at); low = Math.min(low, at);
      const set = at >= 0 ? up : down;
      for (let r = Math.min(ROWS - 1, Math.floor(Math.abs(at) / STEP)); r >= 0; r--) if (set[r * TURNS + t] < out) set[r * TURNS + t] = out; else break;
    }
  }
  return (tables[v] = { up, down, wide, top, low });
}
/** Value of a table at a height and an angle, between its rows and columns. */
function read(t: Float64Array, y: number, a: number) {
  const r = y / STEP, i = Math.floor(r); if (i >= ROWS - 1) return 0;
  const f = r - i, g = ((a / TAU) * TURNS + TURNS) % TURNS, j = Math.floor(g) % TURNS, k = (j + 1) % TURNS, u = g - Math.floor(g);
  return (t[i * TURNS + j] * (1 - u) + t[i * TURNS + k] * u) * (1 - f) + (t[(i + 1) * TURNS + j] * (1 - u) + t[(i + 1) * TURNS + k] * u) * f;
}

/** Room a rock takes up at most: radius on the map, and lowest and highest point. */
export function rockRoom(k: Rock) { const t = table(k.v); return { r: t.wide * Math.max(k.sx, k.sz), y0: k.y + t.low * k.sy, y1: k.y + t.top * k.sy }; }

/** Height of a rock's surface above a point, or -Infinity beside it. */
export function rockTop(k: Rock, x: number, z: number) {
  const dx = x - k.x, dz = z - k.z, c = Math.cos(k.yaw), s = Math.sin(k.yaw), u = (dx * c - dz * s) / k.sx, w = (dx * s + dz * c) / k.sz, d = Math.hypot(u, w), a = Math.atan2(w, u), { up } = table(k.v);
  let above = read(up, 0, a);
  if (d >= above) return -Infinity;
  for (let i = 1; i < ROWS; i++) {
    const r = read(up, i * STEP, a);
    if (r <= d) return k.y + k.sy * STEP * (i - 1 + (above - d) / (above - r || 1));
    above = r;
  }
  return k.y + k.sy * STEP * (ROWS - 1);
}

/** Whether a point is inside a rock. */
export function inRock(k: Rock, x: number, y: number, z: number) {
  const dx = x - k.x, dz = z - k.z, c = Math.cos(k.yaw), s = Math.sin(k.yaw), u = (dx * c - dz * s) / k.sx, w = (dx * s + dz * c) / k.sz, h = (y - k.y) / k.sy, t = table(k.v);
  return Math.hypot(u, w) < read(h >= 0 ? t.up : t.down, Math.abs(h), Math.atan2(w, u));
}

/** The way out of a rock for an upright cylinder of radius `r` between two heights: how far, and in which direction. */
export interface Push { d: number; x: number; z: number }
export function rockPush(k: Rock, x: number, z: number, r: number, lo: number, hi: number, out: Push): boolean {
  const t = table(k.v), l = (lo - k.y) / k.sy, h = (hi - k.y) / k.sy, set = h > 0 ? t.up : t.down, y = h > 0 ? Math.max(l, 0) : -h;
  const c = Math.cos(k.yaw), s = Math.sin(k.yaw), dx = x - k.x, dz = z - k.z, px = dx * c - dz * s, pz = dx * s + dz * c;
  // Distance to the outline at that height: how far out of it the point is, over how fast that changes.
  const f = (qx: number, qz: number) => { const u = qx / k.sx, w = qz / k.sz; return Math.hypot(u, w) - read(set, y, Math.atan2(w, u)); };
  if (read(set, y, Math.atan2(pz / k.sz, px / k.sx)) <= 0) return false;
  const e = 0.04, v = f(px, pz);
  let gx = (f(px + e, pz) - f(px - e, pz)) / (2 * e), gz = (f(px, pz + e) - f(px, pz - e)) / (2 * e), g = Math.hypot(gx, gz);
  if (g < 0.05) { gx = 1 / k.sx; gz = 0; g = gx; }
  const d = r - v / g;
  if (d <= 0) return false;
  gx /= g; gz /= g;
  out.d = d; out.x = gx * c + gz * s; out.z = -gx * s + gz * c;
  return true;
}

/** Distance along a unit ray to a rock, or Infinity. */
export function rayRock(k: Rock, r: number, y0: number, y1: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) {
  // Only the part of the ray inside the upright cylinder around the rock matters.
  let lo = 0, hi = max;
  const px = ox - k.x, pz = oz - k.z, a = dx * dx + dz * dz, b = px * dx + pz * dz, c = px * px + pz * pz - r * r;
  if (a > 1e-9) { const q = b * b - a * c; if (q < 0) return Infinity; const s = Math.sqrt(q); lo = Math.max(lo, (-b - s) / a); hi = Math.min(hi, (-b + s) / a); } else if (c > 0) return Infinity;
  if (Math.abs(dy) > 1e-9) { const p = (y0 - oy) / dy, q = (y1 - oy) / dy; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q)); } else if (oy < y0 || oy > y1) return Infinity;
  if (lo > hi) return Infinity;
  const step = Math.max(0.04, Math.min(k.sx, k.sy, k.sz) * 0.09), at = (t: number) => inRock(k, ox + dx * t, oy + dy * t, oz + dz * t);
  for (let t = lo, was = lo; ; t = Math.min(hi, t + step)) {
    if (at(t)) { let p = was, q = t; for (let i = 0; i < 7; i++) { const m = (p + q) / 2; if (at(m)) q = m; else p = m; } return q; }
    if (t >= hi) return Infinity;
    was = t;
  }
}
