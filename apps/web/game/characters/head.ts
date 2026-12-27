import * as THREE from "three";
import { B, Skin, along, gauss, mix, shade, step } from "./skin";

/** Middle of the head, level with the eyes. */
export const HEAD_Y = 1.655, HEAD_Z = -0.004;
export type Hairdo = "part" | "crop" | "fade" | "knot" | "swept" | "curls" | "tail" | "bob" | "bun" | "pixie" | "braid" | "puff";
/** What the head needs to know about a person. */
export interface Person { woman: boolean; skin: string; hair: string; beard: number; eye: string; hairdo: Hairdo; wrap: string }

// The head as cross-sections, in metres from the eye line: half its width, and how far it reaches ahead and behind.
const WIDE = [[-0.114, 0], [-0.1115, 0.018], [-0.106, 0.031], [-0.097, 0.041], [-0.084, 0.0495], [-0.068, 0.0565], [-0.048, 0.0625], [-0.025, 0.0675], [0, 0.0715], [0.02, 0.0745], [0.042, 0.0762]] as const;
const FRONT = [[-0.114, 0.056], [-0.1115, 0.072], [-0.106, 0.0785], [-0.097, 0.0815], [-0.084, 0.083], [-0.068, 0.085], [-0.048, 0.0868], [-0.025, 0.0878], [0, 0.0888], [0.02, 0.0922], [0.042, 0.091]] as const;
const REAR = [[-0.114, -0.05], [-0.1115, -0.034], [-0.106, -0.016], [-0.097, 0.0], [-0.084, 0.02], [-0.068, 0.044], [-0.048, 0.068], [-0.025, 0.084], [0, 0.0935], [0.02, 0.0985], [0.042, 0.1005]] as const;
const TOP = 0.115, DOME = 0.042;

/** A point of the skull: `a` turns from the face (0) round to the back (pi), `y` is the height. */
function skull(a: number, y: number, woman: boolean, out: THREE.Vector3) {
  const c = Math.cos(a), s = Math.sin(a), k = y > DOME ? Math.sqrt(Math.max(0, 1 - ((y - DOME) / (TOP - DOME)) ** 2)) : 1, h = Math.min(y, DOME);
  const w = along(WIDE, h) * k * (woman ? 0.95 - 0.15 * step(-0.015, -0.085, y) : 1), f = along(FRONT, h) * k * (woman ? 0.975 : 1), b = along(REAR, h) * (y > DOME ? k : 1);
  // The face is flatter than a circle, the back is not.
  const e = c > 0 ? (woman ? 0.93 : 0.88) : 1, mid = (b - f) / 2, half = (b + f) / 2;
  return out.set(Math.sign(s) * Math.abs(s) ** (c > 0 ? 0.96 : 1) * w, woman && y < 0 ? y * 0.955 : y, mid - Math.sign(c) * Math.abs(c) ** e * half);
}

/** How far the face stands out from the skull at a point seen from the front. */
function relief(x: number, y: number, woman: boolean, masked: boolean) {
  const ax = Math.abs(x), g = (cx: number, cy: number, sx: number, sy: number) => Math.exp(-(((ax - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
  let d = 0;
  d -= 0.0105 * g(0.031, 0.0005, 0.0165, 0.0105);
  d += (woman ? 0.0014 : 0.0042) * g(0.027, 0.0215, 0.021, 0.0075);
  d += (woman ? 0.0055 : 0.0048) * g(woman ? 0.045 : 0.048, -0.021, 0.018, 0.013);
  d -= (woman ? 0.0018 : 0.0034) * g(0.044, -0.052, 0.014, 0.014);
  d += (woman ? 0.004 : 0.0065) * g(0, -0.1, woman ? 0.014 : 0.019, 0.0095);
  // nose: narrow at the top, widest just above its end
  const n = (0.026 - y) / 0.064, len = n > 0 && n < 1 ? 1 : 0;
  if (len) {
    const out = (woman ? 0.0178 : 0.0235) * (0.16 + 0.84 * n ** 1.25) * (1 - step(0.86, 1, n)), wide = mix(0.0062, woman ? 0.0084 : 0.0098, n * n);
    d += out * Math.exp(-((ax / wide) ** 2)) * step(0, 0.1, n);
  }
  d += 0.0078 * g(0.0118, -0.0335, 0.0052, 0.0052) * (woman ? 0.7 : 1);
  if (masked) return d * 0.6 + 0.004 * g(0, -0.06, 0.03, 0.03);
  const full = woman ? 1.45 : 1;
  d += 0.0036 * full * g(0, -0.0605, 0.0185, 0.0042) + 0.0046 * full * g(0, -0.0712, 0.0165, 0.0046) + 0.003 * g(0, -0.066, 0.026, 0.012);
  d -= 0.0034 * g(0, -0.0658, 0.022, 0.0015);
  d -= 0.003 * g(0, -0.083, 0.016, 0.0042);
  return d;
}

/** Where hair starts, from the forehead (0) round past temple, sideburn and ear to the nape (pi), as a height in metres. */
const HAIRLINE = [[0, 0.069], [0.5, 0.071], [0.85, 0.056], [1.1, 0.028], [1.3, 0.0], [1.42, -0.018], [1.5, -0.006], [1.62, 0.017], [1.85, 0.012], [2.05, -0.022], [2.4, -0.05], [3.15, -0.062]] as const;
const FULLER = [[0, 0.062], [0.55, 0.062], [0.95, 0.042], [1.2, 0.014], [1.36, -0.012], [1.5, -0.004], [1.62, 0.016], [1.85, 0.01], [2.05, -0.026], [2.4, -0.056], [3.15, -0.066]] as const;
const lineAt = (a: number, woman: boolean) => along(woman ? FULLER : HAIRLINE, a);

/** Rows of the head from chin to crown, closest together where the features are. */
function rows(lite: boolean) {
  const r = [-0.114, -0.1125, -0.109, -0.104, -0.0985], d = lite ? 0.0062 : 0.0041;
  for (let y = -0.094; y < 0.034; y += d) r.push(y);
  const n = lite ? 6 : 8; for (let i = 0; i <= n; i++) r.push(DOME + (TOP - DOME) * Math.sin((i / n) * Math.PI * 0.5));
  return r;
}
/** A closed surface over the head, from a function that places and colours each of its points. */
function sheet(s: Skin, ys: number[], cols: number, dense: number, at: (a: number, y: number, p: THREE.Vector3, c: THREE.Color) => void, camo: number, gloss: number, smooth = true) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], w = cols + 1, p = new THREE.Vector3(), c = new THREE.Color();
  for (const y of ys) for (let i = 0; i <= cols; i++) { const t = ((i % cols) / cols) * Math.PI * 2 - Math.PI, a = t - dense * Math.sin(t); at(a, y, p, c); pos.push(p.x, p.y + HEAD_Y, p.z + HEAD_Z); col.push(c.r, c.g, c.b); }
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < cols; i++) { const q = j * w + i; idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  if (smooth) { const n = g.attributes.normal, v = new THREE.Vector3(); for (let j = 0; j < ys.length; j++) { const q = j * w, r = q + cols; v.set(n.getX(q) + n.getX(r), n.getY(q) + n.getY(r), n.getZ(q) + n.getZ(r)).normalize(); n.setXYZ(q, v.x, v.y, v.z); n.setXYZ(r, v.x, v.y, v.z); } }
  s.add(g, new THREE.Matrix4(), "#fff", () => [B.head, B.head, 0], camo, gloss);
}

/** The head with its features. `masked` covers all but the eyes; `cropped` colours the scalp, for under a helmet. */
export function face(s: Skin, o: Person, masked: boolean, cropped: boolean) {
  const lite = s.lite, w = o.woman, C = (h: string) => new THREE.Color(h), skin = C(o.skin), hairC = C(o.hair), wrap = C(o.wrap);
  const lip = C(shade(o.skin, w ? "#a8353a" : "#7d2b28", w ? 0.52 : 0.24)), red = C(shade(o.skin, "#c0452e", 0.3)), deep = C(shade(o.skin, "#2a120c", 0.55)), dark = C(shade(o.skin, "#2a120c", 0.85)), jaw = C(shade(o.skin, o.hair, 0.45));
  sheet(s, rows(lite || masked), lite || masked ? 36 : 54, 0.6, (a, y, p, c) => {
    skull(a, y, w, p);
    const front = step(-0.02, -0.055, p.z), x = p.x, ax = Math.abs(x), g = (cx: number, cy: number, sx: number, sy: number) => Math.exp(-(((ax - cx) / sx) ** 2) - ((y - cy) / sy) ** 2) * front, turn = Math.abs(a);
    p.z -= relief(x, y, w, masked) * front;
    if (masked) { c.copy(y > -0.014 && y < 0.026 && turn < 1.05 ? skin : wrap); return; }
    c.copy(skin);
    c.lerp(red, (w ? 0.6 : 0.45) * g(0.045, -0.028, 0.017, 0.014) + 0.4 * g(0, -0.03, 0.011, 0.01));
    c.lerp(deep, 0.42 * g(0.031, 0.004, 0.018, 0.0085) + 0.22 * g(0.02, -0.0085, 0.01, 0.0045) + 0.28 * g(0, -0.047, 0.012, 0.004));
    // stubble or the shade of a shave
    if (!w) { const edge = turn < 0.32 ? -0.046 : turn < 0.8 ? -0.05 : mix(-0.05, -0.005, step(0.8, 1.35, turn)), on = step(edge, edge - 0.008, y) * (1 - step(1.42, 1.55, turn)) * (1 - g(0, -0.066, 0.022, 0.0075)); c.lerp(jaw, on * (0.12 + 0.55 * Math.min(1, o.beard))); }
    // lips: a bow above, fuller below, a dark line between
    const m = ax / (w ? 0.0225 : 0.0245), up = -0.0655 + 0.0085 * (1 - m * m) - 0.0016 * Math.exp(-((ax / 0.004) ** 2)), low = -0.0655 - 0.0105 * Math.sqrt(Math.max(0, 1 - m * m));
    if (m < 1) c.lerp(lip, front * step(up + 0.0015, up - 0.0015, y) * step(low - 0.0015, low + 0.0015, y));
    c.lerp(dark, 0.75 * (m < 1.02 ? Math.exp(-(((y + 0.0655) / 0.0017) ** 2)) : 0) * front + 0.8 * g(0.0065, -0.0405, 0.0036, 0.0026));
    if (cropped) c.lerp(hairC, step(0, 0.008, y - lineAt(turn, w)));
  }, masked ? 0.25 : 0, masked ? 0 : 0.26);
  eyes(s, o);
  if (!masked) ears(s, o);
}

function eyes(s: Skin, o: Person) {
  const w = o.woman, lite = s.lite, r = w ? 0.0129 : 0.0122, seg = lite ? 9 : 14, lid = shade(o.skin, "#3a1a10", 0.3), lash = shade(o.hair, "#100b09", 0.75), brow = shade(o.hair, "#1a1310", 0.25);
  for (const x of [-1, 1]) {
    const ex = x * 0.031, ey = HEAD_Y, ez = HEAD_Z - (w ? 0.0672 : 0.0683);
    // caps of a ball, turned so their middle looks ahead: white, iris, pupil and the light in it
    const cap = (rad: number, open: number, color: string, gloss: number, tx = 0, ty = 0) => s.part(new THREE.SphereGeometry(rad, seg, open > 1.5 ? 7 : 2, 0, Math.PI * 2, 0, open).rotateX(-Math.PI / 2), color, B.head, ex, ey, ez, tx, ty + x * -0.05, 0, 0, gloss);
    cap(r, 1.6, "#d9d2c6", 0.75); cap(r + 0.0002, 0.47, shade(o.eye, "#000", 0.45), 0.9); cap(r + 0.0004, 0.4, o.eye, 0.9); cap(r + 0.0006, 0.19, "#070505", 1); cap(r + 0.0008, 0.06, "#ffffff", 1, 0.17, 0.17);
    // lids as shells around it, the upper one ending in the lashes
    const shell = (rad: number, from: number, to: number, color: string, flip: number, tilt: number) => s.part(new THREE.SphereGeometry(rad, seg, to - from < 0.2 ? 1 : 4, 0, Math.PI * 2, from, to - from).rotateX(flip), color, B.head, ex, ey, ez, 0, 0, x * tilt, 0, 0.2);
    const open = w ? 1.27 : 1.35;
    shell(r + 0.0013, 0, open, lid, 0, 0.09); shell(r + (w ? 0.0019 : 0.0014), open - 0.06, open + 0.05, lash, 0, 0.09); shell(r + 0.0011, 0, 1.2, lid, Math.PI, 0.05);
    // brow: thick by the nose, thin and falling at the end
    const z = (px: number) => HEAD_Z - 0.0905 + px * px * 5.2 - (w ? 0 : 0.0018), b = w ? 0.0019 : 0.0033, up = w ? 0.0255 : 0.0205;
    s.rod([x * 0.014, ey + up - 0.0025, z(0.014)], [x * 0.032, ey + up + 0.002, z(0.032)], b, brow, B.head, 0.1, 6); s.rod([x * 0.032, ey + up + 0.002, z(0.032)], [x * 0.047, ey + up - 0.003, z(0.047)], b * 0.72, brow, B.head, 0.1, 6);
  }
}
export function ears(s: Skin, o: Person) {
  const k = o.woman ? 0.9 : 1, inner = shade(o.skin, "#5a2018", 0.35);
  for (const x of [-1, 1]) {
    const X = x * (o.woman ? 0.0675 : 0.0708), Y = HEAD_Y - 0.0135, Z = HEAD_Z + 0.012, turn = x * 0.42;
    s.part(new THREE.SphereGeometry(1, s.lite ? 9 : 14, 10).scale(0.0075 * k, 0.0295 * k, 0.0175 * k), o.skin, B.head, X, Y, Z, 0.16, turn, 0, 0, 0.25);
    s.part(new THREE.SphereGeometry(1, 8, 7).scale(0.0045 * k, 0.0165 * k, 0.0092 * k), inner, B.head, X + x * 0.0038, Y + 0.004, Z - 0.0035, 0.16, turn, 0, 0, 0.15);
  }
}

/** How far each haircut stands off the head, in metres, and how its edge differs from the hairline. `x y z` run from -1 to 1 over the head. */
interface Cut { line?: (a: number) => number; lift: (x: number, y: number, z: number) => number; strand?: number }
const back = (x: number, y: number, z: number) => 0.0035 + 0.005 * Math.max(0, y) + 0.0035 * Math.max(0, z) * (1 - x * x);
const CUTS: Record<Hairdo, Cut> = {
  part: { lift: (x, y, z) => 0.006 + 0.015 * Math.max(0, y) + 0.012 * gauss((x + 0.15) ** 2 + (y - 0.75) ** 2 + (z + 0.45) ** 2, 0.45) - 0.008 * gauss((x - 0.42) ** 2, 0.07) * (y > 0.5 ? 1 : 0) },
  crop: { line: (a) => (a < 0.8 ? -0.008 : 0), lift: (_x, y, z) => 0.0045 + 0.013 * Math.max(0, y) + 0.006 * Math.max(0, -z) * Math.max(0, y) },
  fade: { lift: (_x, y) => 0.0012 + 0.0075 * step(0.12, 0.55, y), strand: 0 },
  knot: { lift: (x, y, z) => 0.002 + 0.013 * step(0.36, 0.6, y) + 0.006 * Math.max(0, z) * Math.max(0, y) * (1 - Math.abs(x)) },
  swept: { line: (a) => (a > 1.1 && a < 2 ? -0.02 : a >= 2 ? -0.014 : a < 0.7 ? -0.004 : 0), lift: (x, y, z) => 0.01 + 0.013 * Math.max(0, y) + 0.01 * gauss((x - 0.3) ** 2 + (z + 0.7) ** 2 + (y - 0.6) ** 2, 0.5) + 0.006 * Math.max(0, z) },
  curls: { lift: (x, y, z) => (0.003 + 0.022 * step(0.15, 0.6, y)) * (1 + 0.2 * Math.sin(x * 19 + y * 7) * Math.sin(z * 17 + y * 11)), strand: 0 },
  tail: { lift: back }, bun: { lift: back }, braid: { lift: back }, puff: { lift: (x, y, z) => back(x, y, z) * 0.8 },
  bob: { line: (a) => (a > 1 ? -0.078 - lineAt(a, true) : a < 0.7 ? -0.01 : -0.004 - 0.02 * step(0.7, 1, a)), lift: (x, y, z) => 0.009 + 0.012 * Math.max(0, y) + 0.004 * Math.abs(x) + 0.004 * Math.max(0, z) },
  pixie: { line: (a) => (a > 1.05 && a < 1.5 ? -0.012 : a < 0.75 ? -0.014 : 0), lift: (x, y, z) => 0.0065 + 0.014 * Math.max(0, y) + 0.009 * gauss((x + 0.35) ** 2 + (z + 0.7) ** 2 + (y - 0.5) ** 2, 0.45) },
};
const tones = (o: Person): [THREE.Color, THREE.Color, THREE.Color] => [new THREE.Color(o.hair), new THREE.Color(shade(o.hair, "#d8b48a", new THREE.Color(o.hair).getHSL({ h: 0, s: 0, l: 0 }).l > 0.12 ? 0.13 : 0.05)), new THREE.Color(shade(o.hair, "#000", 0.28))];
export function hair(s: Skin, o: Person) {
  const cut = CUTS[o.hairdo], [base, light, deep] = tones(o), lite = s.lite, u = new THREE.Vector3(), ring = new THREE.Vector3(), long = o.hairdo === "bob", strand = cut.strand ?? 0.13;
  // Its rows start right at the hairline, diving under the skin there, so the edge is a clean curve.
  const ys: number[] = [], n = lite ? 12 : 17; for (let i = 0; i <= n; i++) ys.push(Math.sin((i / n) * Math.PI * 0.5) ** 1.15);
  sheet(s, ys, lite ? 28 : 48, 0, (a, v, p, c) => {
    const edge = lineAt(Math.abs(a), o.woman) + (cut.line?.(Math.abs(a)) ?? 0), y = mix(edge - 0.004, TOP, v);
    skull(a, y, o.woman, p); const t = Math.abs(a);
    // long hair falls straight from the widest part of the head
    if (long && y < 0 && t > 1) { skull(a, 0, o.woman, ring); const k = step(1, 1.25, t), tuck = 1 - 0.1 * step(-0.05, -0.09, y); p.x = mix(p.x, ring.x * tuck, k); p.z = mix(p.z, ring.z * tuck, k); }
    u.set(p.x / 0.077, p.y / 0.115, p.z / 0.1);
    const on = Math.max(-1, Math.min(1, (y - edge) / 0.005)), wave = Math.sin(u.x * 34 + Math.sin(u.z * 5) * 2);
    const lift = on <= 0 ? -0.005 + 0.005 * on : (0.35 + 0.65 * step(0, t < 0.9 ? 0.03 : 0.014, y - edge)) * on * cut.lift(u.x, u.y, u.z) * (1 + strand * wave);
    p.addScaledVector(u.set(p.x, p.y * 0.8, p.z - 0.005).normalize(), lift);
    c.copy(base).lerp(wave > 0 ? light : deep, Math.min(1, Math.abs(wave)) * 0.8);
  }, 0, 0.22);
  tied(s, o, false);
}
/** A run of round cross-sections along a line, for tied hair. Its end may hang on the shoulders and lag behind the head. */
function rope(s: Skin, at: [number, number, number][], r: number[], color: string, hang: number) {
  const n = at.length, seg = s.lite ? 6 : 8, up = new THREE.Vector3(0, 0, 1), d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), pos: number[] = [], idx: number[] = [];
  at.forEach((p, i) => {
    d.set(...at[Math.min(n - 1, i + 1)]).sub(a.set(...at[Math.max(0, i - 1)])).normalize(); a.crossVectors(d, up).normalize(); if (a.lengthSq() < 0.1) a.set(1, 0, 0); b.crossVectors(d, a);
    for (let k = 0; k <= seg; k++) { const t = ((k % seg) / seg) * Math.PI * 2, c = Math.cos(t) * r[i], q = Math.sin(t) * r[i] * 0.8; pos.push(p[0] + a.x * c + b.x * q, p[1] + a.y * c + b.y * q, p[2] + a.z * c + b.z * q); }
  });
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const q = i * (seg + 1) + k; idx.push(q, q + 1, q + seg + 1, q + 1, q + seg + 2, q + seg + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  s.add(g, new THREE.Matrix4(), color, (i) => { const w = (Math.floor(idx[i] / (seg + 1)) / (n - 1)) ** 2 * hang; return [B.head, B.chest, w]; }, 0, 0.22);
}
/** Hair that is tied together. Under a helmet it is worn low, at the nape. */
export function tied(s: Skin, o: Person, low: boolean) {
  const band = "#1c1b1a", Y = HEAD_Y, ball = (r: number, x: number, y: number, z: number) => s.part(new THREE.SphereGeometry(r, s.lite ? 10 : 16, s.lite ? 7 : 11).scale(1, 0.92, 0.86), o.hair, B.head, x, y, z, 0, 0, 0, 0, 0.22), loop = (r: number, y: number, z: number, tilt: number) => s.part(new THREE.TorusGeometry(r, 0.0045, 6, 14), band, B.head, 0, y, z, tilt, 0, 0);
  const h = o.hairdo;
  if (h === "knot" && !low) { ball(0.03, 0, Y + 0.075, 0.106); loop(0.018, Y + 0.068, 0.092, 0.35); }
  if (!o.woman || h === "bob" || h === "pixie") return;
  if (low) { ball(0.026, 0, Y - 0.052, 0.098); loop(0.017, Y - 0.049, 0.082, 0); return; }
  // a few strands that never stay tied
  for (const x of [-1, 1]) rope(s, [[x * 0.052, Y + 0.05, -0.066], [x * 0.066, Y + 0.022, -0.058], [x * 0.0705, Y - 0.015, -0.05], [x * 0.067, Y - 0.05, -0.052], [x * 0.061, Y - 0.075, -0.056]], [0.003, 0.0045, 0.0042, 0.003, 0.0006], o.hair, 0);
  if (h === "bun") { ball(0.035, 0, Y + 0.048, 0.118); loop(0.022, Y + 0.044, 0.1, 0.25); }
  if (h === "puff") { const g = new THREE.SphereGeometry(0.056, s.lite ? 14 : 26, s.lite ? 10 : 18), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 160, y = p.getY(i) * 160, z = p.getZ(i) * 160, k = 1 + 0.07 * Math.sin(x + y * 0.7) * Math.sin(z * 1.1 - y); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.95, p.getZ(i) * k * 0.9); } g.computeVertexNormals(); s.part(g, o.hair, B.head, 0, Y + 0.08, 0.108, 0, 0, 0, 0, 0.05); loop(0.03, Y + 0.056, 0.082, 0.6); }
  if (h === "tail") { rope(s, [[0, Y + 0.045, 0.092], [0, Y + 0.05, 0.118], [0, Y + 0.03, 0.143], [0.003, Y - 0.01, 0.152], [0.006, Y - 0.06, 0.148], [0.008, Y - 0.105, 0.14], [0.008, Y - 0.14, 0.133]], [0.014, 0.018, 0.024, 0.0265, 0.024, 0.016, 0.002], o.hair, 0.55); loop(0.0165, Y + 0.05, 0.108, 0.1); }
  if (h === "braid") { const at: [number, number, number][] = [[0, Y - 0.03, 0.09]], r = [0.016]; for (let i = 0; i <= 14; i++) { at.push([Math.sin(i * 2.1) * 0.003, Y - 0.04 - i * 0.0125, 0.104 + Math.min(0.018, i * 0.004)]); r.push((0.0165 - i * 0.00045) * (1 + 0.17 * Math.cos(i * Math.PI))); } at.push([0, Y - 0.24, 0.12]); r.push(0.002); rope(s, at, r, o.hair, 0.8); loop(0.0125, Y - 0.2, 0.121, Math.PI / 2); }
}
export function beard(s: Skin, o: Person) {
  if (o.beard < 0.7) return;
  const c1 = new THREE.Color(shade(o.hair, o.skin, 0.1)), c2 = new THREE.Color(shade(o.hair, o.skin, 0.24)), u = new THREE.Vector3(), ys = rows(s.lite).filter((y) => y < 0.02);
  sheet(s, ys, s.lite ? 32 : 46, 0.6, (a, y, p, c) => {
    skull(a, y, false, p); const t = Math.abs(a), front = step(-0.02, -0.055, p.z), lips = Math.exp(-((p.x / 0.021) ** 2) - ((y + 0.067) / 0.0085) ** 2) * front;
    p.z -= relief(p.x, y, false, false) * front * (1 - 0.6 * lips);
    const top = t < 0.36 ? -0.0475 : t < 0.8 ? -0.046 : mix(-0.046, -0.004, step(0.8, 1.35, t)), on = Math.min((top - y) / 0.008, (1.48 - t) / 0.12) - lips * 2.6, wave = Math.sin(p.x * 520 + y * 180);
    p.addScaledVector(u.set(p.x, p.y * 0.6, p.z).normalize(), on <= 0 ? -0.004 : Math.min(1, on) * (0.0014 + 0.0075 * o.beard * step(-0.04, -0.105, y)) * (1 + 0.16 * wave));
    c.copy(wave > 0 ? c1 : c2);
  }, 0, 0.04);
}
