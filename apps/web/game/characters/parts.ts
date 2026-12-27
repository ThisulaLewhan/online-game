import * as THREE from "three";
import { isTouch } from "@/lib/device";
import { roundedBox } from "../world/geo";

/** Bone numbers. Every bone is posed directly in model space, facing -z. */
export const B = { hips: 0, spine: 1, chest: 2, head: 3, uaR: 4, faR: 5, hR: 6, uaL: 7, faL: 8, hL: 9, thR: 10, shR: 11, fR: 12, thL: 13, shL: 14, fL: 15 } as const;
export const REST: [number, number, number][] = [
  [0, 0.96, 0], [0, 1.1, 0], [0, 1.28, 0], [0, 1.55, 0],
  [0.2, 1.44, 0], [0.2, 1.155, 0], [0.2, 0.895, 0], [-0.2, 1.44, 0], [-0.2, 1.155, 0], [-0.2, 0.895, 0],
  [0.1, 0.92, 0], [0.1, 0.5, 0], [0.1, 0.095, 0], [-0.1, 0.92, 0], [-0.1, 0.5, 0], [-0.1, 0.095, 0],
];

const V = THREE.Vector3, Q = THREE.Quaternion;
type Pattern = "blotch" | "pixel" | "plain";
type Head = "highcut" | "covered" | "boonie" | "breacher" | "hood" | "cap";
type Hairdo = "part" | "crop" | "fade" | "knot" | "swept" | "curls";
type Pack = "assault" | "radio" | "ruck" | "tools" | "mat" | "slim";
interface Outfit { cloth: string; legs?: string; vest: string; strap: string; glove: string; boot: string; skin: string; hair: string; beard: number; eye: string; hairdo: Hairdo; pattern: Pattern; head: Head; pack: Pack; sleeves?: boolean }

/** One complete look per seat in the room, so nobody shares a silhouette with anyone else. */
export const OUTFITS: Outfit[] = [
  { cloth: "#827d58", vest: "#8a7650", strap: "#4a4231", glove: "#5a4d37", boot: "#6d5638", skin: "#c99673", hair: "#3d2a1c", beard: 0.55, pattern: "blotch", eye: "#5b6b3f", hairdo: "part", head: "highcut", pack: "assault" },
  { cloth: "#6b7c8c", vest: "#3c434b", strap: "#25292e", glove: "#24272b", boot: "#25262a", skin: "#d8aa88", hair: "#22252a", beard: 0, pattern: "pixel", eye: "#5f86a3", hairdo: "crop", head: "covered", pack: "radio" },
  { cloth: "#b19a6b", vest: "#6d7350", strap: "#454a33", glove: "#8b7146", boot: "#8a6a42", skin: "#8d5b3d", hair: "#17110d", beard: 1, pattern: "blotch", eye: "#3d2414", hairdo: "fade", head: "boonie", pack: "ruck", sleeves: true },
  { cloth: "#5c4a3d", legs: "#484239", vest: "#2f2c29", strap: "#8b7a58", glove: "#1f1e1d", boot: "#2b2622", skin: "#c08a66", hair: "#1c1613", beard: 0, pattern: "plain", eye: "#4a3220", hairdo: "knot", head: "breacher", pack: "tools" },
  { cloth: "#a3a79d", vest: "#767c74", strap: "#4d524d", glove: "#3a3e3c", boot: "#4b4a45", skin: "#e0b899", hair: "#8a6a45", beard: 0, pattern: "blotch", eye: "#6d8fa0", hairdo: "swept", head: "hood", pack: "mat" },
  { cloth: "#4f6340", legs: "#7c7256", vest: "#4a4b3a", strap: "#2f3026", glove: "#3a3227", boot: "#5b4a34", skin: "#6f452e", hair: "#120d0a", beard: 0.8, pattern: "pixel", eye: "#2f1c10", hairdo: "curls", head: "cap", pack: "slim", sleeves: true },
];
export const BANDS = ["#e07f2e", "#5d9fd0", "#a9c850", "#d2493a", "#e0c04c", "#a585d0"];

/** One cross-section of a limb or torso. `n` above 2 squares the ellipse off, `f` is how much the cloth folds. */
interface Ring { y: number; rx: number; rz: number; x?: number; z?: number; b: number; b2?: number; w?: number; n?: number; f?: number }
type Paint = string | ((v: THREE.Vector3) => string);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Curve through four values, so a limb does not look like stacked cones. */
const cat = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function refine(r: Ring[], k: number) {
  if (k < 2) return r;
  const out: Ring[] = [], g = (i: number) => r[Math.max(0, Math.min(r.length - 1, i))];
  for (let i = 0; i < r.length - 1; i++) for (let j = 0; j < k; j++) {
    const t = j / k, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)], near = t < 0.5 ? b : c, same = b.b === c.b && (b.b2 ?? b.b) === (c.b2 ?? c.b);
    out.push({
      ...near, y: mix(b.y, c.y, t), rx: Math.max(0.002, cat(a.rx, b.rx, c.rx, d.rx, t)), rz: Math.max(0.002, cat(a.rz, b.rz, c.rz, d.rz, t)),
      x: cat(a.x ?? 0, b.x ?? 0, c.x ?? 0, d.x ?? 0, t), z: cat(a.z ?? 0, b.z ?? 0, c.z ?? 0, d.z ?? 0, t),
      w: same ? mix(b.w ?? 0, c.w ?? 0, t) : near.w, n: mix(b.n ?? 2, c.n ?? 2, t), f: mix(b.f ?? 0, c.f ?? 0, t),
    });
  }
  return [...out, r[r.length - 1]];
}

/** Collects skinned, coloured parts into one mesh, so a whole character is one draw call. */
class Skin {
  p: number[] = []; n: number[] = []; c: number[] = []; look: number[] = []; uv: number[] = []; si: number[] = []; sw: number[] = [];
  private lite = isTouch();
  /** `camo` 0..1 is how much the cloth pattern shows, `gloss` 0..1 how shiny the part is. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color: Paint, bone: (i: number) => [number, number, number], camo: number, gloss = 0) {
    const s = g.index ? g.toNonIndexed() : g, v = new V(), nm = new THREE.Matrix3().getNormalMatrix(m), c = new THREE.Color(typeof color === "string" ? color : "#fff");
    for (let i = 0; i < s.attributes.position.count; i++) {
      v.fromBufferAttribute(s.attributes.position, i);
      if (typeof color !== "string") c.set(color(v));
      v.applyMatrix4(m);
      const [a, b, w] = bone(i);
      // Whole pattern tiles go around each part, about half a metre each. A triangle across the seam is moved to one side of it.
      const tiles = a < B.head ? 2 : 1;
      let u = (Math.atan2(v.x - REST[a][0], v.z) * tiles) / (Math.PI * 2) + a * 0.3;
      if (i % 3) { const d = u - this.uv[this.uv.length - (i % 3) * 2]; if (Math.abs(d) > tiles / 2) u -= Math.sign(d) * tiles; }
      this.p.push(v.x, v.y, v.z); this.uv.push(u, v.y * 1.9);
      this.si.push(a, b, 0, 0); this.sw.push(1 - w, w, 0, 0);
      v.fromBufferAttribute(s.attributes.normal, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.c.push(c.r, c.g, c.b); this.look.push(camo, gloss);
    }
  }
  loft(rough: Ring[], seg: number, color: Paint, camo: number, gloss = 0, smooth = 2) {
    if (this.lite) { seg = Math.max(8, Math.round(seg * 0.65)); smooth = 1; }
    const rings = refine(rough, smooth), pos: number[] = [], idx: number[] = [], w = seg + 1;
    for (const r of rings) for (let i = 0; i <= seg; i++) {
      const a = ((i % seg) / seg) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), e = 2 / (r.n ?? 2);
      const k = 1 + (r.f ?? 0) * 0.6 * (Math.sin(a * 2 + r.y * 95 + Math.sin(a * 3 + r.y * 20)) * 0.6 + Math.sin(r.y * 160 - a * 3) * 0.4);
      pos.push((r.x ?? 0) + Math.sign(s) * Math.abs(s) ** e * r.rx * k, r.y, (r.z ?? 0) + Math.sign(c) * Math.abs(c) ** e * r.rz * k);
    }
    const up = rings[1].y > rings[0].y;
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(...(up ? [a, b, c, b, d, c] : [a, c, b, b, c, d])); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const n = g.attributes.normal, v = new V();
    for (let j = 0; j < rings.length; j++) { const a = j * w, b = a + seg; v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
    this.add(g, new THREE.Matrix4(), color, (i) => { const r = rings[Math.floor(idx[i] / w)]; return [r.b, r.b2 ?? r.b, r.w ?? 0]; }, camo, gloss);
  }
  part(g: THREE.BufferGeometry, color: Paint, bone: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, camo = 0, gloss = 0) {
    this.add(g, new THREE.Matrix4().compose(new V(x, y, z), new Q().setFromEuler(new THREE.Euler(rx, ry, rz)), new V(1, 1, 1)), color, () => [bone, bone, 0], camo, gloss);
  }
  soft(w: number, h: number, d: number, color: string, bone: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, r = 0.35, camo = 0, gloss = 0) {
    // small parts do not need a dense surface
    const big = Math.max(w, h, d);
    this.part(roundedBox(w, h, d, r, this.lite || big < 0.06 ? 2 : big < 0.2 ? 3 : 4), color, bone, x, y, z, rx, ry, rz, camo, gloss);
  }
  /** A round bar from one point to another, for fingers, straps and cables. */
  rod(a: [number, number, number], b: [number, number, number], r: number, color: string, bone: number, gloss = 0, seg = 7) {
    const p = new V(...a), q = new V(...b), l = p.distanceTo(q), g = new THREE.CapsuleGeometry(r, l, this.lite ? 1 : 2, this.lite ? 5 : seg);
    this.add(g, new THREE.Matrix4().compose(p.clone().add(q).multiplyScalar(0.5), new Q().setFromUnitVectors(new V(0, 1, 0), q.sub(p).normalize()), new V(1, 1, 1)), color, () => [bone, bone, 0], 0, gloss);
  }
  get count() { return this.p.length / 3; }
}

const gauss = (d2: number, r: number) => Math.exp(-d2 / (r * r));

/** Puts a point of a unit sphere on the head: brow, sockets, cheekbones, jaw and chin. Relative to the middle of the head. */
function skull(v: THREE.Vector3, masked = false) {
  const { x, y, z } = v, front = Math.max(0, -z), ax = Math.abs(x);
  let k = 1;
  k += 0.045 * gauss((y - 0.3) ** 2 * 2 + (ax - 0.25) ** 2 * 0.6, 0.3) * front;
  k -= 0.1 * gauss((ax - 0.38) ** 2 + (y - 0.1) ** 2, 0.2) * front;
  k += 0.055 * gauss((ax - 0.55) ** 2 + (y + 0.12) ** 2, 0.25) * front;
  k += masked ? 0.1 * gauss(x * x + (y + 0.1) ** 2, 0.25) * front : 0;
  k -= 0.05 * gauss(x * x * 0.4 + (y + 0.3) ** 2, 0.09) * front;
  k += 0.09 * gauss(x * x + (y + 0.76) ** 2, 0.27) * front;
  // The jaw keeps its width down to its corners and then turns in to the chin; the crown is rounder than an egg.
  const jaw = (y < -0.1 ? 1 - 0.2 * Math.min(1, (-y - 0.1) / 0.8) : 1) * (1 + 0.15 * gauss((y + 0.62) ** 2, 0.24)) * (1 + 0.05 * gauss((y - 0.62) ** 2, 0.3));
  return v.set(x * k * jaw * 0.077, y > 0 ? y * 0.11 : y * 0.112, z * k * (z > 0 ? 1.08 : 1) * (1 + 0.04 * gauss((y - 0.6) ** 2, 0.3)) * 0.096 - (y < -0.4 ? (-y - 0.4) * 0.018 : 0));
}

/** Where hair starts, from the forehead (0) round past temple, sideburn and ear to the nape (pi), as a height on the head. */
const HAIRLINE: [number, number][] = [[0, 0.6], [0.55, 0.62], [0.95, 0.42], [1.25, 0.12], [1.4, -0.12], [1.52, 0.02], [1.75, 0.12], [2.05, -0.2], [2.4, -0.44], [3.15, -0.52]];
function hairline(a: number) { let i = 1; while (i < HAIRLINE.length - 1 && HAIRLINE[i][0] < a) i++; const [p, q] = [HAIRLINE[i - 1], HAIRLINE[i]]; return mix(p[1], q[1], Math.max(0, Math.min(1, (a - p[0]) / (q[0] - p[0])))); }
/** How far each haircut stands off the head, in metres. Pushed up at the front or lying flat, close at the sides or not. */
const CUTS: Record<Hairdo, { low: number; line: (a: number) => number; lift: (x: number, y: number, z: number) => number }> = {
  part: { low: 0, line: () => 0, lift: (x, y, z) => 0.006 + 0.015 * Math.max(0, y) + 0.013 * gauss((x + 0.15) ** 2 + (y - 0.75) ** 2 + (z + 0.45) ** 2, 0.45) - 0.009 * gauss((x - 0.42) ** 2, 0.07) * (y > 0.5 ? 1 : 0) },
  crop: { low: 0, line: (a) => (a < 0.8 ? -0.1 : 0), lift: (_x, y, z) => 0.005 + 0.014 * Math.max(0, y) + 0.006 * Math.max(0, -z) * Math.max(0, y) },
  fade: { low: 0, line: () => 0, lift: (_x, y) => 0.0015 + 0.0075 * Math.max(0, Math.min(1, (y - 0.15) / 0.4)) },
  knot: { low: 0, line: () => 0.02, lift: (x, y, z) => 0.002 + 0.014 * Math.max(0, Math.min(1, (y - 0.42) / 0.2)) + 0.006 * Math.max(0, z) * Math.max(0, y) * (1 - Math.abs(x)) },
  swept: { low: -0.16, line: (a) => (a > 1.1 && a < 2 ? -0.22 : a < 0.7 ? -0.05 : 0), lift: (x, y, z) => 0.011 + 0.013 * Math.max(0, y) + 0.01 * gauss((x - 0.3) ** 2 + (z + 0.7) ** 2 + (y - 0.6) ** 2, 0.5) + 0.006 * Math.max(0, z) },
  curls: { low: 0, line: () => 0, lift: (x, y, z) => (0.003 + 0.022 * Math.max(0, Math.min(1, (y - 0.2) / 0.35))) * (1 + 0.2 * Math.sin(x * 19 + y * 7) * Math.sin(z * 17 + y * 11)) },
};
/** A shell over the head that dives under the skin at the hairline, so the edge is a clean curve and not a row of triangles. */
function shellOver(s: Skin, off: (x: number, y: number, z: number) => number, color: Paint, gloss: number) {
  const lite = isTouch(), g = new THREE.SphereGeometry(1, lite ? 26 : 44, lite ? 18 : 32), p = g.attributes.position, v = new V(), u = new V();
  for (let i = 0; i < p.count; i++) { u.fromBufferAttribute(p, i); const t = off(u.x, u.y, u.z); skull(v.copy(u)); v.addScaledVector(u, t); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  s.part(g, color, B.head, 0, HEAD_Y, HEAD_Z, 0, 0, 0, 0, gloss);
}
const HEAD_Y = 1.655, HEAD_Z = -0.006;
function hair(s: Skin, o: Outfit) {
  const cut = CUTS[o.hairdo], light = shade(o.hair, "#d8b48a", new THREE.Color(o.hair).getHSL({ h: 0, s: 0, l: 0 }).l > 0.12 ? 0.12 : 0.045), deep = shade(o.hair, "#000", 0.25);
  shellOver(s, (x, y, z) => {
    const a = Math.atan2(Math.abs(x), -z), edge = hairline(a) + cut.line(a) + (a > 2 ? cut.low : 0), on = Math.max(-1, Math.min(1, (y - edge) / 0.09));
    if (on <= 0) return -0.004 + 0.004 * on;
    // strands run back from the forehead
    return Math.min(1, on * 1.4) * cut.lift(x, y, z) * (1 + (o.hairdo === "curls" ? 0 : 0.13 * Math.sin(x * 34 + Math.sin(z * 5) * 2)));
  }, (q) => { const n = Math.sin(q.x * 420 + Math.sin(q.z * 60) * 2); return n > 0.55 ? light : n < -0.6 ? deep : o.hair; }, 0.25);
  if (o.hairdo === "knot") { s.part(new THREE.SphereGeometry(0.031, 14, 10).scale(1, 0.9, 0.95), o.hair, B.head, 0, 1.725, 0.108, 0.4, 0, 0, 0, 0.25); s.part(new THREE.TorusGeometry(0.018, 0.0055, 6, 14), "#1a1a1a", B.head, 0, 1.718, 0.092, 0.35, 0, 0); }
}
function beard(s: Skin, o: Outfit) {
  if (o.beard < 0.7) return;
  shellOver(s, (x, y, z) => {
    const a = Math.atan2(Math.abs(x), -z), top = a < 0.42 ? -0.3 : a < 0.62 ? -0.22 : mix(-0.2, 0.1, Math.min(1, (a - 0.62) / 0.75)), lip = gauss(x * x * 3 + (y + 0.44) ** 2 * 9, 0.24);
    const on = Math.min((top - y) / 0.08, (1.5 - a) / 0.12, (y + 1.02) / 0.05) - lip * 2.2;
    return on <= 0 ? -0.003 : Math.min(1, on) * (0.0015 + 0.0045 * o.beard * Math.max(0, -y)) * (1 + 0.2 * Math.sin(x * 38 + y * 12));
  }, shade(o.hair, o.skin, 0.13), 0.05);
}

/** Head, features and stubble. Without a helmet the hair is a shape of its own; under one, colour is enough. */
function face(s: Skin, o: Outfit, masked: boolean, bald: boolean) {
  const lite = isTouch(), g = new THREE.SphereGeometry(1, lite ? 20 : 34, lite ? 16 : 28), p = g.attributes.position, v = new V();
  for (let i = 0; i < p.count; i++) { skull(v.fromBufferAttribute(p, i), masked); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  const wrap = o.head === "hood" ? "#6b7069" : "#2c2f33";
  const paint = (q: THREE.Vector3) => {
    const x = Math.abs(q.x / 0.077), y = q.y / 0.113, z = q.z / 0.096;
    if (masked) return y > -0.05 && y < 0.3 && z < -0.45 ? o.skin : wrap;
    if (bald) { const a = Math.atan2(x, -z); if (y > hairline(a) + 0.12) return o.hair; }
    else if (y > 0.52 - (z > -0.2 ? 0.62 + z * 0.25 : 0) && !(x > 0.7 && z < 0.1 && y < 0.2)) return o.hair;
    const lipstick = x < 0.36 && y < -0.33 && y > -0.52 && z < -0.6; if (o.beard && !lipstick && y < -0.16 - (x < 0.5 ? 0.12 : 0) && z < 0.25 && !(x < 0.2 && y > -0.47 && y < -0.4)) return shade(o.skin, o.hair, 0.12 + o.beard * 0.5);
    // a little colour in the cheeks and around the eyes
    if (z < -0.5 && y > -0.35 && y < -0.02 && x > 0.35 && x < 0.75) return shade(o.skin, "#b4442c", 0.1);
    return o.skin;
  };
  const Y = HEAD_Y, Z = HEAD_Z;
  s.part(g, paint, B.head, 0, Y, Z, 0, 0, 0, masked ? 0.25 : 0, masked ? 0 : 0.3);
  const dark = shade(o.skin, "#5a2a1e", 0.35);
  if (!masked) {
    // nose: bridge, tip and wings
    s.soft(0.014, 0.046, 0.02, o.skin, B.head, 0, Y - 0.002, Z - 0.0925, -0.3, 0, 0, 0.7, 0, 0.25); s.soft(0.0175, 0.014, 0.017, o.skin, B.head, 0, Y - 0.0225, Z - 0.0965, 0, 0, 0, 0.9, 0, 0.3);
    for (const x of [-1, 1]) s.soft(0.012, 0.011, 0.014, o.skin, B.head, x * 0.0105, Y - 0.0255, Z - 0.092, 0, 0, 0, 0.9, 0, 0.2);
    // lips, the lower one fuller
    s.soft(0.032, 0.0055, 0.009, dark, B.head, 0, Y - 0.0458, Z - 0.0885, 0.2, 0, 0, 0.8, 0, 0.3); s.soft(0.028, 0.0065, 0.009, shade(dark, o.skin, 0.35), B.head, 0, Y - 0.0515, Z - 0.0882, -0.2, 0, 0, 0.9, 0, 0.4);
    for (const x of [-1, 1]) { s.soft(0.011, 0.036, 0.023, o.skin, B.head, x * 0.0795, Y + 0.0, Z + 0.008, 0.12, x * 0.4, 0, 0.7, 0, 0.25); s.soft(0.005, 0.02, 0.012, dark, B.head, x * 0.0845, Y + 0.002, Z + 0.006, 0.12, x * 0.4, 0, 0.7); }
  }
  for (const x of [-1, 1]) {
    // eyeball set into the socket, iris and pupil on its surface, a lid above and below
    const at = (r: number, z: number, color: string, gloss: number) => s.part(new THREE.CylinderGeometry(r, r, 0.0016, 12).rotateX(Math.PI / 2), color, B.head, x * 0.0285, Y + 0.0115, z, 0, x * -0.08, 0, 0, gloss);
    s.part(new THREE.SphereGeometry(0.0108, 12, 9).scale(1.12, 0.82, 1), "#ded8cd", B.head, x * 0.029, Y + 0.012, Z - 0.0765, 0, 0, 0, 0, 0.7);
    at(0.0052, Z - 0.0869, o.eye, 0.9); at(0.0026, Z - 0.0874, "#0d0a08", 1);
    s.soft(0.0275, 0.0085, 0.013, shade(o.skin, "#3a2015", 0.22), B.head, x * 0.029, Y + 0.0198, Z - 0.0815, 0.25, x * -0.25, x * -0.08, 0.7, 0, 0.2);
    s.soft(0.024, 0.0055, 0.01, shade(o.skin, "#3a2015", 0.1), B.head, x * 0.029, Y + 0.0035, Z - 0.0815, 0, x * -0.25, 0, 0.7, 0, 0.2);
    s.soft(0.03, 0.0058, 0.0085, shade(o.hair, "#000", 0.1), B.head, x * 0.0305, Y + 0.0305, Z - 0.0888, 0, x * -0.3, x * -0.12, 0.7);
  }
}
const shade = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

function goggles(s: Skin, y: number, z: number, tilt: number, lens: string, strap: string) {
  s.soft(0.148, 0.062, 0.042, "#1d1e1d", B.head, 0, y, z, tilt, 0, 0, 0.45); s.soft(0.132, 0.045, 0.03, lens, B.head, 0, y + 0.001, z - 0.012, tilt, 0, 0, 0.5, 0, 1);
  if (tilt > -0.2) s.loft([{ y: y - 0.012, rx: 0.09, rz: 0.108, z: 0, b: B.head }, { y: y + 0.014, rx: 0.09, rz: 0.108, z: 0, b: B.head }], 18, strap, 0);
}
/** Ear cups, headband and a boom microphone. */
function headset(s: Skin, r: number) {
  for (const x of [-1, 1]) { s.soft(0.03, 0.07, 0.058, "#2a2c29", B.head, x * r, 1.652, 0.008, 0, 0, 0, 0.5, 0, 0.3); s.soft(0.012, 0.05, 0.04, "#4b4e44", B.head, x * (r + 0.014), 1.652, 0.008, 0, 0, 0, 0.5, 0, 0.2); }
  s.rod([-r - 0.004, 1.632, -0.015], [-0.062, 1.606, -0.088], 0.0028, "#1b1c1a", B.head); s.rod([-0.062, 1.606, -0.088], [-0.034, 1.605, -0.108], 0.0055, "#1b1c1a", B.head);
}
function shell(s: Skin, color: string, drop: number, camo: number) {
  // a dome with a rolled rim; `drop` is how far the sides reach down
  const lite = isTouch(), g = new THREE.SphereGeometry(1, lite ? 18 : 28, lite ? 9 : 14, 0, Math.PI * 2, 0, Math.PI * 0.62), p = g.attributes.position, v = new V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const side = Math.abs(v.x), low = Math.max(0, 0.25 - v.y), back = Math.max(0, v.z);
    const cut = v.y < 0.12 ? (v.z < -0.35 ? 0.13 : side > 0.5 && v.z < 0.55 ? 0.18 - drop : 0.0) : 0;
    p.setXYZ(i, v.x * (0.108 + low * 0.01), Math.max(v.y, -0.36) * 0.117 + cut * 0.3 * Math.min(1, (0.12 - v.y) * 4), v.z * (0.128 + back * low * 0.03));
  }
  g.computeVertexNormals();
  s.part(g, color, B.head, 0, 1.692, 0.006, 0.05, 0, 0, camo, 0.25);
  s.soft(0.05, 0.05, 0.02, "#23241f", B.head, 0, 1.75, -0.117, -0.42, 0, 0, 0.25, 0, 0.3);
  for (const x of [-1, 1]) { s.soft(0.012, 0.022, 0.1, "#2a2b26", B.head, x * 0.109, 1.708, 0.012, 0, 0, 0, 0.3, 0, 0.2); s.rod([x * 0.098, 1.67, -0.02], [x * 0.05, 1.555, -0.062], 0.0045, "#2b2c26", B.head); s.rod([x * 0.098, 1.67, 0.04], [x * 0.062, 1.575, -0.03], 0.0045, "#2b2c26", B.head); }
  s.rod([-0.05, 1.555, -0.062], [0.05, 1.555, -0.062], 0.0065, "#2b2c26", B.head);
}

/** Worn helmets look the same on everybody, so what someone wears can be told at a glance: 1 open and tan, 2 dark, closed and with a visor. */
function helmet(s: Skin, lid: number) {
  if (lid === 1) { shell(s, "#857c55", 0, 0); for (const x of [-0.045, 0.045]) s.soft(0.014, 0.012, 0.15, "#5d573b", B.head, x, 1.802, 0.0, 0.05, 0, 0, 0.3); return; }
  const elite = lid === 4;
  shell(s, elite ? "#1f2427" : "#323a35", 0.16, 0);
  // the elite one closes over the face, with a slit to look through
  if (elite) { s.soft(0.168, 0.135, 0.05, "#2a3034", B.head, 0, 1.622, -0.112, 0.08, 0, 0, 0.45, 0, 0.35); s.soft(0.15, 0.04, 0.03, "#0c0f11", B.head, 0, 1.682, -0.131, 0, 0, 0, 0.35, 0, 0.6); s.soft(0.012, 0.012, 0.2, "#b98a3c", B.head, 0, 1.806, -0.02, 0.05, 0, 0, 0.3, 0, 0.4); }
  // brow plate, raised visor, side plates and a neck guard
  s.soft(0.15, 0.036, 0.03, "#262c28", B.head, 0, 1.735, -0.122, -0.25, 0, 0, 0.3, 0, 0.3);
  for (const [x, r] of [[-0.062, 0.42], [0, 0], [0.062, -0.42]] as const) s.soft(0.07, 0.062, 0.016, "#15191a", B.head, x, 1.792, -0.128 + Math.abs(x) * 0.42, -0.42, r, 0, 0.25);
  for (const x of [-1, 1]) { s.soft(0.022, 0.1, 0.105, "#2a312c", B.head, x * 0.108, 1.655, 0.02, 0, 0, x * 0.06, 0.35, 0, 0.2); s.soft(0.012, 0.05, 0.05, "#46504a", B.head, x * 0.12, 1.66, 0.02, 0, 0, 0, 0.4); }
  s.soft(0.17, 0.07, 0.03, "#2a312c", B.head, 0, 1.615, 0.118, -0.25, 0, 0, 0.35, 0, 0.2); s.soft(0.05, 0.03, 0.05, "#1b1e1c", B.head, 0, 1.79, 0.12, 0.5, 0, 0, 0.3);
}
/** `lid`: 0 none, 1, 2 and 4 the helmets found in a match, 3 the outfit as shown in the lobby. */
function headgear(s: Skin, o: Outfit, band: string, lid: number) {
  if (lid === 0) return;
  const full = lid === 3;
  if (!full) helmet(s, lid);
  const ribbon = (y: number, rx: number, rz: number, z = 0.004) => s.loft([{ y: y - 0.012, rx: rx * 1.015, rz: rz * 1.015, z, b: B.head }, { y: y + 0.012, rx: rx * 0.985, rz: rz * 0.985, z, b: B.head }], 24, band, 0, 0, 1);
  if (!full) ribbon(1.72, 0.1115, 0.1325, 0.006);
  if (!full && (o.head === "highcut" || o.head === "cap") && lid === 1) headset(s, 0.094);
  if (full && o.head === "highcut") { shell(s, o.vest, 0, 0.25); headset(s, 0.098); goggles(s, 1.752, -0.128, -0.55, "#c07a2c", o.strap); ribbon(1.718, 0.111, 0.132, 0.006); }
  if (full && o.head === "covered") { shell(s, o.cloth, 0.16, 1); goggles(s, 1.672, -0.082, 0.02, "#3d5566", "#25292e"); for (const x of [-0.05, 0.04]) s.soft(0.035, 0.012, 0.1, o.strap, B.head, x, 1.79, 0.03, 0.25, 0, x * -2.6, 0.4); ribbon(1.728, 0.1105, 0.131, 0.006); }
  if (full && o.head === "breacher") {
    shell(s, "#34322e", 0.12, 0);
    // lower face guard
    s.loft([{ y: 1.575, rx: 0.058, rz: 0.075, z: -0.02, b: B.head }, { y: 1.6, rx: 0.075, rz: 0.098, z: -0.014, b: B.head }, { y: 1.645, rx: 0.084, rz: 0.106, z: -0.01, b: B.head }, { y: 1.655, rx: 0.08, rz: 0.1, z: -0.01, b: B.head }], 20, "#3c3a35", 0, 0.35);
    for (const x of [-0.026, 0, 0.026]) s.soft(0.012, 0.026, 0.01, "#171614", B.head, x, 1.615, -0.114, 0.1, 0, 0, 0.4);
    // night vision, folded up
    s.soft(0.05, 0.03, 0.05, "#23221f", B.head, 0, 1.775, -0.13, 0.4, 0, 0, 0.3, 0, 0.3); for (const x of [-0.03, 0.03]) { s.part(new THREE.CylinderGeometry(0.02, 0.017, 0.075, 12), "#23221f", B.head, x, 1.8, -0.15, 0.5, 0, 0, 0, 0.4); s.part(new THREE.CylinderGeometry(0.0165, 0.0165, 0.004, 12), "#3f7a55", B.head, x, 1.833, -0.132, 0.5, 0, 0, 0, 1); }
    ribbon(1.722, 0.1105, 0.1315, 0.006);
  }
  if (o.head === "boonie") {
    if (full) { s.loft([{ y: 1.712, rx: 0.095, rz: 0.115, b: B.head, f: 0.02 }, { y: 1.75, rx: 0.095, rz: 0.114, b: B.head, f: 0.02 }, { y: 1.785, rx: 0.088, rz: 0.106, b: B.head, f: 0.02 }, { y: 1.803, rx: 0.06, rz: 0.075, b: B.head }, { y: 1.807, rx: 0.002, rz: 0.002, b: B.head }], 22, o.cloth, 1);
    const g = new THREE.RingGeometry(0.085, 0.176, isTouch() ? 18 : 30, 3).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), t = (r - 0.085) / 0.09, a = Math.atan2(x, z); p.setXYZ(i, x, t * (Math.abs(Math.sin(a)) * 0.05 - 0.03) + Math.sin(a * 5) * 0.004 * t, z * 1.08); }
    g.computeVertexNormals(); const under = g.clone(); under.setIndex([...(g.index!.array as Uint16Array)].reverse()); under.computeVertexNormals();
    s.part(g, o.cloth, B.head, 0, 1.72, 0, 0.04, 0, 0, 1); s.part(under, shade(o.cloth, "#000", 0.25), B.head, 0, 1.717, 0, 0.04, 0, 0, 1);
    ribbon(1.732, 0.0965, 0.1165, 0); }
    // wrapped scarf
    s.loft([{ y: 1.475, rx: 0.1, rz: 0.1, b: B.chest, f: 0.05 }, { y: 1.51, rx: 0.108, rz: 0.108, z: -0.008, b: B.chest, f: 0.07 }, { y: 1.55, rx: 0.093, rz: 0.096, z: -0.01, b: B.chest, b2: B.head, w: 0.4, f: 0.07 }, { y: 1.565, rx: 0.075, rz: 0.08, z: -0.008, b: B.head, f: 0.04 }], 20, "#9a8a63", 0.5);
    // sunglasses
    for (const x of [-1, 1]) { s.soft(0.05, 0.03, 0.012, "#141414", B.head, x * 0.031, 1.667, -0.097, 0, x * -0.28, 0, 0.6, 0, 1); s.rod([x * 0.057, 1.672, -0.088], [x * 0.078, 1.668, 0.005], 0.0025, "#1b1b1a", B.head); } s.soft(0.02, 0.006, 0.008, "#141414", B.head, 0, 1.674, -0.103, 0, 0, 0, 0.5);
  }
  if (o.head === "hood") {
    const g = new THREE.SphereGeometry(1, isTouch() ? 18 : 28, isTouch() ? 12 : 18), p = g.attributes.position, v = new V();
    // drawn in toward a face opening
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const f = -v.z, open = f > 0.62 ? 0.42 : 1, fold = 1 + 0.02 * Math.sin(v.y * 14 + v.x * 6); p.setXYZ(i, v.x * 0.106 * fold, v.y * (v.y < 0 ? 0.16 : 0.13) * fold, (f > 0.62 ? v.z * open - 0.33 : v.z) * 0.128 * fold); }
    g.computeVertexNormals(); s.part(g, o.cloth, B.head, 0, 1.672, 0.014, 0.06, 0, 0, 1);
    s.loft([{ y: 1.45, rx: 0.13, rz: 0.115, z: 0.02, b: B.chest, f: 0.03 }, { y: 1.5, rx: 0.115, rz: 0.115, z: 0.012, b: B.chest, f: 0.05 }, { y: 1.55, rx: 0.095, rz: 0.105, z: 0.01, b: B.chest, b2: B.head, w: 0.5, f: 0.04 }, { y: 1.6, rx: 0.08, rz: 0.09, z: 0.01, b: B.head }], 20, o.cloth, 1);
    goggles(s, 1.674, -0.088, 0.02, "#a9792f", band); 
  }
  if (o.head === "cap") {
    if (full) { s.loft([{ y: 1.7, rx: 0.088, rz: 0.108, z: 0.004, b: B.head }, { y: 1.74, rx: 0.087, rz: 0.107, z: 0.004, b: B.head }, { y: 1.775, rx: 0.074, rz: 0.092, z: 0.004, b: B.head }, { y: 1.79, rx: 0.045, rz: 0.055, z: 0.004, b: B.head }, { y: 1.794, rx: 0.002, rz: 0.002, z: 0.004, b: B.head }], 22, "#6d6449", 0.4);
    const g = new THREE.CylinderGeometry(1, 1, 1, 24, 1, false, Math.PI / 2, Math.PI), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x * 0.076, p.getY(i) * 0.006 - x * x * 0.018, z * 0.085); }
    g.computeVertexNormals(); s.part(g, "#5b533c", B.head, 0, 1.712, -0.088, 0.14, 0, 0, 0.4);
    s.soft(0.05, 0.028, 0.008, band, B.head, 0, 1.746, -0.1, 0.12, 0, 0, 0.3); headset(s, 0.09);
    s.loft([{ y: 1.735, rx: 0.016, rz: 0.016, b: B.head }, { y: 1.736, rx: 0.017, rz: 0.017, b: B.head }], 6, band, 0); ribbon(1.709, 0.093, 0.113, 0.004); }
    if (full) { s.rod([-0.088, 1.68, 0.008], [-0.06, 1.795, 0.008], 0.006, "#2a2c29", B.head); s.rod([0.088, 1.68, 0.008], [0.06, 1.795, 0.008], 0.006, "#2a2c29", B.head); s.rod([-0.06, 1.795, 0.008], [0.06, 1.795, 0.008], 0.006, "#2a2c29", B.head); }
    for (const x of [-1, 1]) s.soft(0.05, 0.026, 0.01, "#6d5a2a", B.head, x * 0.031, 1.667, -0.096, 0, x * -0.28, 0, 0.6, 0, 1);
  }
}

/** What is worn without a vest: a field jacket with a zip, chest pockets and something at the neck that differs from soldier to soldier. */
function jacket(s: Skin, o: Outfit, band: string) {
  const c = B.chest, seam = shade(o.cloth, "#000", 0.28), flap = shade(o.cloth, "#000", 0.1);
  // zip under a placket, from the belt to the collar
  s.soft(0.034, 0.2, 0.012, flap, B.spine, 0, 1.13, -0.108, 0.03, 0, 0, 0.3, 1); s.soft(0.034, 0.27, 0.012, flap, c, 0, 1.34, -0.113, -0.03, 0, 0, 0.3, 1); s.soft(0.005, 0.44, 0.006, "#6b6a62", c, 0, 1.27, -0.1205, 0, 0, 0, 0.3, 0, 0.6);
  for (const x of [-1, 1]) {
    s.soft(0.092, 0.105, 0.016, o.cloth, c, x * 0.088, 1.335, -0.109, -0.02, x * -0.16, 0, 0.22, 1); s.soft(0.098, 0.034, 0.02, flap, c, x * 0.088, 1.381, -0.11, -0.02, x * -0.16, x * -0.05, 0.3, 1); s.soft(0.01, 0.01, 0.005, seam, c, x * 0.09, 1.372, -0.1215, 0, 0, 0, 0.6, 0, 0.3);
    // pocket at the waist, tab on the shoulder
    s.soft(0.085, 0.07, 0.014, flap, B.spine, x * 0.098, 1.085, -0.097, 0, x * -0.3, 0, 0.25, 1); s.soft(0.075, 0.01, 0.034, flap, c, x * 0.128, 1.484, 0.002, 0, 0, x * -0.42, 0.4, 1);
  }
  s.soft(0.05, 0.018, 0.008, band, c, -0.075, 1.411, -0.1035, 0.16, 0.14, 0, 0.2);
  // yoke across the back with the colour of the player or team
  s.soft(0.3, 0.012, 0.012, seam, c, 0, 1.385, 0.112, 0, 0, 0, 0.4); s.soft(0.13, 0.05, 0.01, band, c, 0, 1.425, 0.1, -0.22, 0, 0, 0.15);
  if (o.hairdo === "crop" || o.hairdo === "knot") // face mask pulled down around the neck
    s.loft([{ y: 1.492, rx: 0.083, rz: 0.082, z: -0.004, b: c, f: 0.03 }, { y: 1.525, rx: 0.088, rz: 0.09, z: -0.01, b: c, f: 0.05 }, { y: 1.556, rx: 0.076, rz: 0.083, z: -0.008, b: c, b2: B.head, w: 0.4, f: 0.05 }, { y: 1.562, rx: 0.066, rz: 0.072, z: -0.006, b: c, b2: B.head, w: 0.5 }], 20, o.hairdo === "crop" ? "#2c2f33" : band, 0);
  if (o.hairdo === "swept") // hood lying on the back
    s.loft([{ y: 1.47, rx: 0.125, rz: 0.05, z: 0.095, b: c, f: 0.03 }, { y: 1.5, rx: 0.13, rz: 0.062, z: 0.098, b: c, f: 0.05 }, { y: 1.535, rx: 0.108, rz: 0.05, z: 0.09, b: c, f: 0.05 }, { y: 1.55, rx: 0.06, rz: 0.022, z: 0.08, b: c }], 18, o.cloth, 1);
}
function pack(s: Skin, o: Outfit, band: string) {
  const c = B.chest, v = o.vest, k = o.strap;
  const straps = (w: number, y: number, z: number, h: number, d: number) => { for (const x of [-w, w]) { s.soft(0.022, h, d, k, c, x, y, z, 0.05, 0, 0, 0.2); s.soft(0.032, 0.024, 0.012, "#1d1e1b", c, x, y + 0.02, z + d / 2 + 0.004, 0.05, 0, 0, 0.2, 0, 0.4); } };
  // a coloured panel, so friends can be told apart from behind
  const patch = (y: number, z: number, w = 0.1) => s.soft(w, 0.045, 0.01, band, c, 0, y, z, 0.05, 0, 0, 0.15);
  if (o.pack === "assault") { s.soft(0.3, 0.38, 0.15, v, c, 0, 1.27, 0.235, 0.05, 0, 0, 0.3, 0.35); s.soft(0.24, 0.17, 0.06, v, c, 0, 1.18, 0.325, 0.05, 0, 0, 0.3, 0.35); straps(0.09, 1.27, 0.24, 0.388, 0.158); patch(1.37, 0.315); s.rod([-0.04, 1.47, 0.22], [0.04, 1.47, 0.22], 0.008, k, c); }
  if (o.pack === "radio") {
    s.soft(0.26, 0.34, 0.11, v, c, 0, 1.26, 0.215, 0.05, 0, 0, 0.2); s.soft(0.1, 0.22, 0.07, "#4a5158", c, 0.07, 1.27, 0.295, 0.05, 0, 0, 0.15, 0, 0.3); s.soft(0.09, 0.14, 0.05, v, c, -0.06, 1.2, 0.285, 0.05, 0, 0, 0.3);
    s.rod([0.1, 1.38, 0.295], [0.115, 1.78, 0.33], 0.0035, "#17181a", c); for (const x of [0.05, 0.085]) s.part(new THREE.CylinderGeometry(0.01, 0.01, 0.016, 8), "#17181a", c, x, 1.388, 0.29, 0, 0, 0, 0, 0.4); patch(1.35, 0.278, 0.08);
  }
  if (o.pack === "ruck") {
    s.soft(0.34, 0.46, 0.2, v, c, 0, 1.27, 0.255, 0.05, 0, 0, 0.3, 0.4); s.soft(0.36, 0.1, 0.22, v, c, 0, 1.49, 0.25, 0.08, 0, 0, 0.45, 0.4); for (const x of [-0.17, 0.17]) s.soft(0.07, 0.24, 0.12, v, c, x, 1.2, 0.26, 0.05, 0, 0, 0.35, 0.4);
    straps(0.085, 1.27, 0.26, 0.47, 0.215); s.part(new THREE.CapsuleGeometry(0.052, 0.3, 4, 12), "#8d7c55", c, 0, 1.045, 0.27, 0, 0, Math.PI / 2, 0.5); patch(1.38, 0.375);
  }
  if (o.pack === "tools") {
    s.soft(0.27, 0.33, 0.12, v, c, 0, 1.27, 0.22, 0.05, 0, 0, 0.25); straps(0.075, 1.27, 0.225, 0.338, 0.128); patch(1.35, 0.288);
    // bolt cutters and a pry bar across the back
    for (const x of [-0.012, 0.012]) s.rod([0.12 + x, 1.05, 0.29], [-0.06 + x * 0.3, 1.5, 0.29], 0.008, "#a33a2b", c, 0.4); s.soft(0.05, 0.08, 0.02, "#6d7073", c, -0.076, 1.54, 0.29, 0, 0, 0.38, 0.3, 0, 0.6); s.rod([-0.13, 1.08, 0.285], [-0.1, 1.46, 0.285], 0.009, "#2b2c2e", c, 0.5);
  }
  if (o.pack === "mat") { s.soft(0.31, 0.4, 0.17, v, c, 0, 1.26, 0.24, 0.05, 0, 0, 0.35, 0.4); s.part(new THREE.CapsuleGeometry(0.062, 0.32, 4, 12), "#5c6462", c, 0, 1.51, 0.24, 0, 0, Math.PI / 2); for (const x of [-0.1, 0.1]) s.part(new THREE.CylinderGeometry(0.066, 0.066, 0.018, 12), k, c, x, 1.51, 0.24, 0, 0, Math.PI / 2); straps(0.1, 1.26, 0.245, 0.41, 0.18); patch(1.33, 0.33); s.soft(0.22, 0.16, 0.05, v, c, 0, 1.16, 0.335, 0.05, 0, 0, 0.35, 0.4); }
  if (o.pack === "slim") { s.soft(0.21, 0.36, 0.085, v, c, 0, 1.27, 0.2, 0.05, 0, 0, 0.35, 0.3); s.soft(0.15, 0.2, 0.04, v, c, 0, 1.22, 0.255, 0.05, 0, 0, 0.35, 0.3); patch(1.38, 0.248, 0.08); s.rod([0.07, 1.44, 0.2], [0.115, 1.38, -0.13], 0.006, "#1c1d1b", c); }
}

/** A gloved hand closed around a grip. The arm hangs, the thumb points forward, the palm faces the body. */
function hand(s: Skin, side: number, bone: number, glove: string, skin: string | null) {
  const x0 = side * 0.2, y0 = 0.895, tip = skin ?? glove, at = (x: number, y: number, z: number): [number, number, number] => [x0 + x * -side, y0 - y, z];
  s.loft([{ y: 0.935, rx: 0.031, rz: 0.035, x: x0, b: bone }, { y: 0.9, rx: 0.028, rz: 0.034, x: x0, b: bone }, { y: 0.87, rx: 0.026, rz: 0.04, x: x0, b: bone }], 12, glove, 0, 0.15);
  s.soft(0.034, 0.092, 0.08, glove, bone, x0, y0 - 0.055, 0, 0, 0, 0, 0.4, 0, 0.15);
  s.soft(0.012, 0.045, 0.066, shade(glove, "#000", 0.3), bone, x0 + side * 0.017, y0 - 0.075, 0, 0, 0, 0, 0.4, 0, 0.3);
  for (let i = 0; i < 4; i++) {
    const z = -0.03 + i * 0.02, l = [1, 1.08, 1, 0.82][i], trigger = side > 0 && i === 0;
    const a = at(0.0, 0.098, z), b = trigger ? at(0.016, 0.142, z - 0.004) : at(0.02, 0.098 + 0.034 * l, z), c = trigger ? at(0.04, 0.162, z - 0.004) : at(0.05, 0.098 + 0.032 * l, z), d = at(0.055, 0.098 + 0.004 * l, z);
    s.rod(a, b, 0.0098, glove, bone, 0.15); s.rod(b, c, 0.0092, tip, bone, 0.2); if (!trigger) s.rod(c, d, 0.0088, tip, bone, 0.2);
  }
  s.rod(at(0.004, 0.028, -0.038), at(0.022, 0.066, -0.054), 0.0125, glove, bone, 0.15); s.rod(at(0.022, 0.066, -0.054), at(0.046, 0.092, -0.05), 0.0102, tip, bone, 0.2);
}

const cache = new Map<string, { geo: THREE.BufferGeometry; arms: number; pattern: Pattern }>();
/** `arms` is how many vertices, from the start, belong to the arms: the part shown in first person. */
export function bodyGeo(look: number, bandOf: number, armor = 3, lid = 3) {
  const key = `${look % 6}:${bandOf % 6}:${armor}:${lid}`, hit = cache.get(key);
  if (hit) return hit;
  const s = new Skin(), o = OUTFITS[look % 6], band = BANDS[bandOf % 6], cloth = o.cloth, legs = o.legs ?? cloth, { vest, strap, glove, boot } = o, dark = "#1f201d";
  for (const [side, ua, fa, h] of [[1, B.uaR, B.faR, B.hR], [-1, B.uaL, B.faL, B.hL]] as const) {
    const x = side * 0.2, bare = !!o.sleeves;
    s.loft([
      { y: 1.482, rx: 0.002, rz: 0.002, x: x - side * 0.034, b: ua }, { y: 1.479, rx: 0.034, rz: 0.04, x: x - side * 0.032, b: ua }, { y: 1.462, rx: 0.058, rz: 0.062, x: x - side * 0.018, b: ua }, { y: 1.42, rx: 0.069, rz: 0.074, x: x - side * 0.004, b: ua, f: 0.02 }, { y: 1.36, rx: 0.068, rz: 0.074, x, b: ua, f: 0.03 }, { y: 1.27, rx: 0.061, rz: 0.066, x, b: ua, f: 0.05 },
      { y: 1.2, rx: 0.056, rz: 0.061, x, b: ua, b2: fa, w: 0.22, f: 0.08 }, { y: 1.155, rx: 0.055, rz: 0.06, x, b: ua, b2: fa, w: 0.5, f: 0.09 }, { y: 1.11, rx: 0.054, rz: 0.059, x, b: ua, b2: fa, w: 0.8, f: 0.07 },
      ...(bare ? [{ y: 1.085, rx: 0.057, rz: 0.061, x, b: fa, f: 0.05 }, { y: 1.07, rx: 0.045, rz: 0.049, x, b: fa }]
        : [{ y: 1.04, rx: 0.051, rz: 0.055, x, b: fa, f: 0.05 }, { y: 0.96, rx: 0.042, rz: 0.046, x, b: fa, f: 0.05 }, { y: 0.92, rx: 0.039, rz: 0.043, x, b: fa, f: 0.02 }, { y: 0.908, rx: 0.03, rz: 0.034, x, b: fa }]),
    ], 16, cloth, 1);
    if (bare) s.loft([{ y: 1.11, rx: 0.043, rz: 0.047, x, b: fa }, { y: 1.05, rx: 0.044, rz: 0.05, x, b: fa }, { y: 0.97, rx: 0.034, rz: 0.039, x, b: fa }, { y: 0.9, rx: 0.026, rz: 0.032, x, b: fa }], 14, o.skin, 0, 0.3);
    // cuff tab, or a watch on the bare arm
    if (!bare) s.loft([{ y: 0.94, rx: 0.044, rz: 0.048, x, b: fa }, { y: 0.92, rx: 0.043, rz: 0.047, x, b: fa }], 14, shade(cloth, "#000", 0.3), 0.6); else if (side < 0) { s.loft([{ y: 0.95, rx: 0.034, rz: 0.038, x, b: fa }, { y: 0.93, rx: 0.033, rz: 0.037, x, b: fa }], 12, dark, 0, 0.2); s.soft(0.014, 0.032, 0.032, dark, fa, x - 0.034, 0.94, 0, 0, 0, 0, 0.4, 0, 0.8); }
    s.loft([{ y: 1.39, rx: 0.0762, rz: 0.081, x, b: ua }, { y: 1.35, rx: 0.0735, rz: 0.0795, x, b: ua }, { y: 1.315, rx: 0.07, rz: 0.076, x, b: ua }], 16, band, 0);
    // elbow pad and shoulder pocket
    s.soft(0.08, 0.095, 0.03, shade(vest, "#000", 0.15), fa, x, 1.15, 0.05, 0, 0, 0, 0.5, 0, 0.15); s.soft(0.018, 0.062, 0.062, cloth, ua, x + side * 0.074, 1.435, -0.005, 0, 0, side * 0.06, 0.3, 1);
    hand(s, side, h, glove, bare ? o.skin : null);
  }
  const arms = s.count;

  // jacket and trouser seat
  s.loft([
    { y: 0.85, rx: 0.11, rz: 0.09, b: B.hips, f: 0.02 }, { y: 0.9, rx: 0.16, rz: 0.118, b: B.hips, n: 2.3, f: 0.03 }, { y: 0.98, rx: 0.163, rz: 0.115, b: B.hips, n: 2.4, f: 0.02 }, { y: 1.02, rx: 0.156, rz: 0.108, b: B.hips, n: 2.4 },
  ], 24, legs, 1);
  s.loft([
    { y: 1.0, rx: 0.164, rz: 0.114, b: B.hips, n: 2.4, f: 0.04 }, { y: 1.05, rx: 0.152, rz: 0.106, b: B.hips, b2: B.spine, w: 0.5, n: 2.4, f: 0.06 }, { y: 1.12, rx: 0.15, rz: 0.106, b: B.spine, n: 2.4, f: 0.04 }, { y: 1.2, rx: 0.16, rz: 0.112, b: B.spine, b2: B.chest, w: 0.5, n: 2.5 },
    { y: 1.29, rx: 0.176, rz: 0.118, b: B.chest, n: 2.6 }, { y: 1.38, rx: 0.19, rz: 0.114, b: B.chest, n: 2.5 }, { y: 1.435, rx: 0.186, rz: 0.1, b: B.chest, n: 2.3 }, { y: 1.468, rx: 0.152, rz: 0.086, b: B.chest }, { y: 1.495, rx: 0.106, rz: 0.077, b: B.chest }, { y: 1.52, rx: 0.074, rz: 0.071, b: B.chest },
  ], 28, cloth, 1);
  // belt with a buckle
  s.loft([{ y: 0.995, rx: 0.17, rz: 0.121, b: B.hips, n: 2.4 }, { y: 1.02, rx: 0.171, rz: 0.122, b: B.hips, n: 2.4 }, { y: 1.04, rx: 0.167, rz: 0.118, b: B.hips, n: 2.4 }], 24, strap, 0, 0.1, 1); s.soft(0.05, 0.034, 0.014, dark, B.hips, 0, 1.018, -0.125, 0, 0, 0, 0.25, 0, 0.5);
  // collar
  s.loft([{ y: 1.485, rx: 0.088, rz: 0.084, b: B.chest }, { y: 1.52, rx: 0.081, rz: 0.081, b: B.chest }, { y: 1.532, rx: 0.077, rz: 0.077, b: B.chest }, { y: 1.52, rx: 0.07, rz: 0.07, b: B.chest }], 20, cloth, 1);
  if (armor === 1) {
    // light vest: thin plates front and back, held by two side straps
    const c = "#857c55", d = "#5d573b";
    s.soft(0.25, 0.27, 0.04, c, B.chest, 0, 1.29, -0.128, -0.04, 0, 0, 0.18, 0.15); s.soft(0.26, 0.29, 0.04, c, B.chest, 0, 1.28, 0.122, 0.02, 0, 0, 0.18, 0.15);
    for (const x of [-0.105, 0.105]) s.soft(0.042, 0.022, 0.24, d, B.chest, x, 1.462, 0, 0, 0, x > 0 ? -0.32 : 0.32, 0.3);
    for (const y of [1.2, 1.29]) s.loft([{ y: y - 0.015, rx: 0.181, rz: 0.124, b: B.chest, n: 2.6 }, { y: y + 0.015, rx: 0.183, rz: 0.125, b: B.chest, n: 2.6 }], 24, d, 0, 0, 1);
    for (const x of [-0.07, 0.07]) { s.soft(0.075, 0.1, 0.03, c, B.chest, x, 1.215, -0.158, -0.04, 0, 0, 0.22, 0.15); s.soft(0.078, 0.032, 0.034, d, B.chest, x, 1.255, -0.159, -0.04, 0, 0, 0.25); }
  }
  if (armor === 2 || armor === 4) {
    // heavy vest: thick plates, collar, shoulder guards and a flap over the hips
    const elite = armor === 4, c = elite ? "#23292d" : "#3a443c", d = elite ? "#14181b" : "#232a25", e = elite ? "#b98a3c" : "#4d5a50";
    s.loft([{ y: 1.06, rx: 0.17, rz: 0.13, b: B.spine, n: 2.7 }, { y: 1.075, rx: 0.19, rz: 0.148, b: B.spine, n: 2.8 }, { y: 1.2, rx: 0.197, rz: 0.153, b: B.spine, b2: B.chest, w: 0.5, n: 2.8 }, { y: 1.31, rx: 0.2, rz: 0.152, b: B.chest, n: 2.8 }, { y: 1.33, rx: 0.176, rz: 0.128, b: B.chest, n: 2.6 }], 28, d, 0, 0.1, 1);
    s.soft(0.3, 0.36, 0.072, c, B.chest, 0, 1.275, -0.148, -0.04, 0, 0, 0.14, 0, 0.12); s.soft(0.3, 0.36, 0.066, c, B.chest, 0, 1.275, 0.138, 0.02, 0, 0, 0.14, 0, 0.12);
    s.soft(0.17, elite ? 0.03 : 0.09, 0.02, e, B.chest, 0, 1.375, -0.186, -0.04, 0, 0, 0.2);
    s.loft([{ y: 1.465, rx: 0.11, rz: 0.106, b: B.chest }, { y: 1.53, rx: 0.103, rz: 0.106, b: B.chest }, { y: 1.55, rx: 0.098, rz: 0.1, b: B.chest }, { y: 1.53, rx: 0.088, rz: 0.09, b: B.chest }], 20, d, 0, 0.1);
    for (const x of [-1, 1]) { s.soft(0.075, 0.05, 0.27, c, B.chest, x * 0.115, 1.462, 0, 0, 0, x * -0.3, 0.3); s.soft(0.075, 0.15, 0.15, c, x > 0 ? B.uaR : B.uaL, x * 0.238, 1.43, 0, 0, 0, x * 0.18, 0.35, 0, 0.12); s.soft(0.06, 0.05, 0.156, d, x > 0 ? B.uaR : B.uaL, x * 0.256, 1.375, 0, 0, 0, x * 0.1, 0.35); }
    s.soft(0.19, 0.17, 0.03, c, B.hips, 0, 0.935, -0.142, 0.1, 0, 0, 0.25);
    for (const x of [-0.092, 0, 0.092]) { s.soft(0.08, 0.13, 0.05, d, B.spine, x, 1.155, -0.196, 0, 0, 0, 0.2); s.soft(0.083, 0.042, 0.054, elite ? c : e, B.spine, x, 1.205, -0.197, 0, 0, 0, 0.25); }
  }
  if (armor === 3) {
  // plate carrier: cummerbund, front and back plates with stitched webbing, shoulder straps
  s.loft([
    { y: 1.095, rx: 0.16, rz: 0.118, b: B.spine, n: 2.6 }, { y: 1.1, rx: 0.178, rz: 0.134, b: B.spine, n: 2.7 }, { y: 1.2, rx: 0.186, rz: 0.139, b: B.spine, b2: B.chest, w: 0.5, n: 2.8 },
    { y: 1.27, rx: 0.188, rz: 0.139, b: B.chest, n: 2.8 }, { y: 1.275, rx: 0.17, rz: 0.12, b: B.chest, n: 2.6 },
  ], 28, shade(vest, "#000", 0.12), 0.25, 0, 1);
  s.soft(0.272, 0.32, 0.052, vest, B.chest, 0, 1.275, -0.135, -0.04, 0, 0, 0.16, 0.3); s.soft(0.28, 0.33, 0.052, vest, B.chest, 0, 1.275, 0.13, 0.02, 0, 0, 0.16, 0.3);
  for (let i = 0; i < 4; i++) s.soft(0.25, 0.011, 0.01, strap, B.chest, 0, 1.395 - i * 0.033, -0.158 - i * 0.0012, -0.04, 0, 0, 0.2);
  for (const x of [-0.112, 0.112]) { s.soft(0.062, 0.034, 0.25, vest, B.chest, x, 1.462, 0, 0, 0, x > 0 ? -0.32 : 0.32, 0.3, 0.3); s.soft(0.03, 0.02, 0.03, dark, B.chest, x, 1.45, -0.115, 0.5, 0, 0, 0.3, 0, 0.4); }
  const pouch = (x: number, y: number, w: number, hh: number) => { s.soft(w, hh, 0.046, vest, B.spine, x, y, -0.172, 0, 0, 0, 0.22, 0.3); s.soft(w + 0.003, hh * 0.32, 0.05, shade(vest, "#000", 0.2), B.spine, x, y + hh * 0.38, -0.173, 0, 0, 0, 0.25, 0.2); s.soft(0.012, hh * 0.3, 0.006, strap, B.spine, x, y + hh * 0.2, -0.199, 0, 0, 0, 0.3); };
  if (o.head === "breacher") { for (let i = 0; i < 7; i++) s.part(new THREE.CylinderGeometry(0.0105, 0.0105, 0.062, 8), "#a5352a", B.spine, -0.09 + i * 0.03, 1.2, -0.176, 0, 0, 0, 0, 0.3); s.soft(0.22, 0.035, 0.04, strap, B.spine, 0, 1.18, -0.168, 0, 0, 0, 0.2); pouch(-0.06, 1.115, 0.1, 0.07); pouch(0.06, 1.115, 0.1, 0.07); }
  else for (const x of [-0.088, 0, 0.088]) { s.soft(0.05, 0.05, 0.02, "#2a2b28", B.spine, x, 1.232, -0.166, 0, 0, 0, 0.2, 0, 0.2); pouch(x, 1.165, 0.076, 0.125); }
  // radio, torch or patch on the chest
  s.soft(0.05, 0.1, 0.034, dark, B.chest, 0.102, 1.345, -0.168, 0, 0, 0, 0.2, 0, 0.3); s.rod([0.115, 1.39, -0.168], [0.125, 1.53, -0.15], 0.004, dark, B.chest);
  s.soft(0.075, 0.05, 0.028, vest, B.chest, -0.085, 1.35, -0.166, 0, 0, 0, 0.25, 0.3); s.soft(0.05, 0.022, 0.012, band, B.chest, -0.02, 1.385, -0.166, -0.04, 0, 0, 0.2);
  }
  if (armor) pack(s, o, band); else jacket(s, o, band);
  // belt kit: dump pouch, first aid with a cross, canteen
  s.soft(0.075, 0.12, 0.09, vest, B.hips, -0.176, 0.955, 0.035, 0, 0, 0, 0.35, 0.3); s.soft(0.12, 0.1, 0.06, vest, B.hips, 0.06, 0.965, 0.135, 0, 0, 0, 0.3, 0.3); s.soft(0.04, 0.012, 0.006, "#c9c3b4", B.hips, 0.06, 0.965, 0.166, 0, 0, 0, 0.2); s.soft(0.012, 0.04, 0.006, "#c9c3b4", B.hips, 0.06, 0.965, 0.166, 0, 0, 0, 0.2);
  s.soft(0.08, 0.11, 0.065, strap, B.hips, -0.075, 0.955, 0.138, 0, 0, 0, 0.4, 0, 0.15);
  // neck and head
  const bare = lid === 0, masked = !bare && (o.head === "covered" || o.head === "hood" || o.head === "breacher");
  s.loft([{ y: 1.46, rx: 0.07, rz: 0.07, b: B.chest, b2: B.head, w: 0.2 }, { y: 1.52, rx: 0.059, rz: 0.063, b: B.chest, b2: B.head, w: 0.6 }, { y: 1.59, rx: 0.055, rz: 0.064, z: 0.012, b: B.head }], 16, masked ? "#2c2f33" : o.skin, 0, masked ? 0 : 0.3);
  face(s, o, masked, bare); if (bare) { hair(s, o); beard(s, o); } headgear(s, o, band, lid);

  for (const [side, th, sh, f] of [[1, B.thR, B.shR, B.fR], [-1, B.thL, B.shL, B.fL]] as const) {
    const lx = side * 0.1;
    s.loft([
      { y: 0.955, rx: 0.075, rz: 0.092, x: lx * 0.82, b: th }, { y: 0.89, rx: 0.094, rz: 0.112, x: lx * 0.92, b: th, f: 0.02 }, { y: 0.79, rx: 0.091, rz: 0.105, x: lx, b: th, f: 0.02 }, { y: 0.67, rx: 0.08, rz: 0.09, x: lx, b: th, f: 0.03 },
      { y: 0.57, rx: 0.07, rz: 0.079, x: lx, b: th, b2: sh, w: 0.2, f: 0.05 }, { y: 0.5, rx: 0.066, rz: 0.074, x: lx, b: th, b2: sh, w: 0.5, f: 0.07 }, { y: 0.44, rx: 0.065, rz: 0.073, x: lx, z: 0.004, b: th, b2: sh, w: 0.82, f: 0.07 },
      { y: 0.36, rx: 0.067, rz: 0.078, x: lx, z: 0.012, b: sh, f: 0.05 }, { y: 0.28, rx: 0.062, rz: 0.07, x: lx, z: 0.008, b: sh, f: 0.07 }, { y: 0.225, rx: 0.067, rz: 0.074, x: lx, b: sh, f: 0.06 }, { y: 0.2, rx: 0.056, rz: 0.062, x: lx, b: sh }, { y: 0.195, rx: 0.04, rz: 0.045, x: lx, b: sh },
    ], 18, legs, 1);
    // knee pad: cloth base, hard cap, two straps
    if (armor) { s.soft(0.104, 0.142, 0.04, shade(vest, "#000", 0.2), sh, lx, 0.488, -0.06, 0, 0, 0, 0.5, 0.1); s.soft(0.082, 0.1, 0.034, shade(strap, "#000", 0.15), sh, lx, 0.492, -0.078, 0, 0, 0, 0.6, 0, 0.3);
    s.loft([{ y: 0.545, rx: 0.074, rz: 0.081, x: lx, b: th, b2: sh, w: 0.4 }, { y: 0.53, rx: 0.073, rz: 0.08, x: lx, b: th, b2: sh, w: 0.45 }], 14, strap, 0, 0, 1); s.loft([{ y: 0.435, rx: 0.071, rz: 0.08, x: lx, z: 0.005, b: sh }, { y: 0.42, rx: 0.072, rz: 0.081, x: lx, z: 0.007, b: sh }], 14, strap, 0, 0, 1); }
    else s.soft(0.094, 0.13, 0.018, shade(legs, "#000", 0.16), sh, lx, 0.488, -0.066, 0, 0, 0, 0.5, 1);
    // cargo pocket with a flap
    s.soft(0.036, 0.145, 0.115, legs, th, lx + side * 0.083, 0.73, 0.012, 0, 0, side * -0.05, 0.25, 1); s.soft(0.042, 0.04, 0.12, shade(legs, "#000", 0.12), th, lx + side * 0.085, 0.79, 0.012, 0, 0, side * -0.05, 0.25, 1);
    // boot: shaft, foot, toe cap, sole with a heel, laces
    s.loft([{ y: 0.24, rx: 0.05, rz: 0.056, x: lx, b: sh }, { y: 0.21, rx: 0.053, rz: 0.06, x: lx, b: sh }, { y: 0.15, rx: 0.048, rz: 0.057, x: lx, b: sh, b2: f, w: 0.3 }, { y: 0.105, rx: 0.046, rz: 0.062, x: lx, z: -0.006, b: sh, b2: f, w: 0.7 }, { y: 0.06, rx: 0.045, rz: 0.066, x: lx, z: -0.008, b: f }], 16, boot, 0, 0.2);
    s.soft(0.09, 0.075, 0.19, boot, f, lx, 0.058, -0.09, 0.09, 0, 0, 0.55, 0, 0.2); s.soft(0.094, 0.06, 0.09, shade(boot, "#000", 0.2), f, lx, 0.05, -0.148, 0.05, 0, 0, 0.6, 0, 0.35); s.soft(0.085, 0.07, 0.1, boot, f, lx, 0.055, 0.03, 0, 0, 0, 0.5, 0, 0.2);
    s.soft(0.1, 0.024, 0.18, "#1b1a18", f, lx, 0.013, -0.108, 0, 0, 0, 0.35); s.soft(0.088, 0.03, 0.09, "#1b1a18", f, lx, 0.015, 0.036, 0, 0, 0, 0.3);
    for (let i = 0; i < 4; i++) s.soft(0.05, 0.007, 0.01, "#1d1b18", i < 2 ? f : sh, lx, 0.096 + i * 0.026, -0.082 + i * 0.012, 0.6, 0, 0, 0.3);
  }
  // holstered sidearm
  s.soft(0.03, 0.14, 0.07, dark, B.thR, 0.196, 0.8, -0.005, 0.1, 0, 0, 0.25, 0, 0.2); s.soft(0.024, 0.07, 0.04, "#2b2d2f", B.thR, 0.198, 0.885, 0.012, 0.35, 0, 0, 0.25, 0, 0.4);
  s.loft([{ y: 0.79, rx: 0.095, rz: 0.108, x: 0.1, b: B.thR }, { y: 0.775, rx: 0.094, rz: 0.107, x: 0.1, b: B.thR }], 16, strap, 0, 0, 1);

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(s.n, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(s.uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(s.c, 3)); g.setAttribute("aLook", new THREE.Float32BufferAttribute(s.look, 2));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(s.si, 4)); g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(s.sw, 4));
  const made = { geo: g, arms, pattern: o.pattern };
  cache.set(key, made);
  return made;
}

const mats = new Map<Pattern, THREE.MeshStandardMaterial>();
let folds: THREE.CanvasTexture | null = null;
/** Cloth pattern as a tint, plus one shared map of creases and weave. */
export function material(pattern: Pattern) {
  const hit = mats.get(pattern);
  if (hit) return hit;
  const S = 256, cv = document.createElement("canvas"); cv.width = cv.height = S;
  const c = cv.getContext("2d")!;
  let seed = 41; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  c.fillStyle = "#cfcfca"; c.fillRect(0, 0, S, S);
  if (pattern === "blotch") for (const [col, n, sz] of [["#a39f92", 26, 24], ["#efe9d8", 22, 17], ["#77776c", 24, 14]] as const) {
    c.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const x = r() * S, y = r() * S, a0 = r() * 6;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { c.beginPath(); for (let k = 0; k < 9; k++) { const a = a0 + (k / 9) * 6.283, d = sz * (0.55 + 0.6 * Math.abs(Math.sin(k * 2.3 + i))); c.lineTo(x + ox + Math.cos(a) * d * 1.35, y + oy + Math.sin(a) * d * 0.75); } c.fill(); }
    }
  }
  if (pattern === "pixel") {
    const q = 8, n = S / q;
    for (const [col, k] of [["#a3a69f", 0.12], ["#eceade", 0.75], ["#7b7f7b", 0.95]] as const) {
      c.fillStyle = col; const ph = r() * 9;
      // whole waves across the tile, so it repeats without a seam
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x / n) * 6.283, v = (y / n) * 6.283; if (Math.sin(u * 2 + ph + Math.sin(v * 2) * 1.3) + Math.cos(v * 3 + ph * 2 + Math.sin(u * 3)) + (r() - 0.5) * 0.9 > k) c.fillRect(x * q, y * q, q, q); }
    }
  }
  const im = c.getImageData(0, 0, S, S);
  for (let i = 0; i < im.data.length; i += 4) { const x = (i / 4) % S, y = Math.floor(i / 4 / S), k = 0.92 + 0.08 * ((x + y) % 2) + (r() - 0.5) * 0.07; im.data[i] *= k; im.data[i + 1] *= k; im.data[i + 2] *= k; }
  c.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.92, metalness: 0.02 });
  if (!isTouch()) { m.normalMap = folds ??= creases(); m.normalScale.set(0.38, 0.38); }
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aLook; varying vec2 vLook;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLook = aLook;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vLook;")
      .replace("#include <map_fragment>", "diffuseColor.rgb *= mix(vec3(0.92), texture2D(map, vMapUv).rgb*1.25, vLook.x);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness, 0.16, vLook.y);")
      // skin and hard parts stay smooth
      .replace("#include <normal_fragment_maps>", "vec3 flatN = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(flatN, normal, clamp(vLook.x + 0.25 - vLook.y*2.0, 0.0, 1.0)));");
  };
  mats.set(pattern, m);
  return m;
}
function creases() {
  const S = 256, h = new Float32Array(S * S), w = (Math.PI * 2) / S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x * w, v = y * w, a = Math.sin(v * 3 + Math.sin(u * 2 + v) * 1.6), b = Math.sin(u * 2 - v * 5 + Math.sin(v * 2 + u * 3) * 1.4), d = Math.sin(v * 9 + u * 3 + Math.sin(u * 5) * 0.8);
    h[y * S + x] = (1 - Math.abs(a)) ** 3 * 1.6 + (1 - Math.abs(b)) ** 3 * 1.3 + d * 0.16 + ((x + y) % 4 < 2 ? 0.05 : 0);
  }
  const cv = document.createElement("canvas"); cv.width = cv.height = S;
  const c = cv.getContext("2d")!, im = c.createImageData(S, S), at = (x: number, y: number) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * 2.2, dy = (at(x, y + 1) - at(x, y - 1)) * 2.2, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    im.data[i] = (dx / l * 0.5 + 0.5) * 255; im.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; im.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
