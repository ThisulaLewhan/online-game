import * as THREE from "three";
import { isTouch } from "@/lib/device";
import { Floats, roundedBox } from "../world/geo";

/** Bone numbers. Every bone is posed directly in model space, facing -z. */
export const B = { hips: 0, spine: 1, chest: 2, head: 3, uaR: 4, faR: 5, hR: 6, uaL: 7, faL: 8, hL: 9, thR: 10, shR: 11, fR: 12, thL: 13, shL: 14, fL: 15, kR: 16, tR: 17, kL: 18, tL: 19 } as const;
export const REST: [number, number, number][] = [
  [0, 0.96, 0], [0, 1.1, 0], [0, 1.28, 0], [0, 1.55, 0],
  [0.2, 1.44, 0], [0.2, 1.155, 0], [0.2, 0.895, 0], [-0.2, 1.44, 0], [-0.2, 1.155, 0], [-0.2, 0.895, 0],
  [0.1, 0.92, 0], [0.1, 0.5, 0], [0.1, 0.095, 0], [-0.1, 0.92, 0], [-0.1, 0.5, 0], [-0.1, 0.095, 0],
  // knuckles and middle joints of the fingers
  [0.2, 0.797, 0], [0.2, 0.761, 0], [-0.2, 0.797, 0], [-0.2, 0.761, 0],
];

const V = THREE.Vector3, Q = THREE.Quaternion;

export const shade = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
export const gauss = (d2: number, r: number) => Math.exp(-d2 / (r * r));
export const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Value of a list of [place, value] pairs at a place, straight between them. */
export function along(k: readonly (readonly [number, number])[], x: number) { let i = 1; while (i < k.length - 1 && k[i][0] < x) i++; const [p, q] = [k[i - 1], k[i]]; return mix(p[1], q[1], Math.max(0, Math.min(1, (x - p[0]) / (q[0] - p[0])))); }
/** Places the sky hardly reaches: under the arms, between the legs, under the chin. */
function shadeOf(v: THREE.Vector3, bone: number) {
  if (bone <= B.chest) return 1 - 0.26 * step(0.12, 0.17, Math.abs(v.x)) * step(1.12, 1.24, v.y) * (1 - step(1.4, 1.46, v.y)) * (1 - step(0.09, 0.13, Math.abs(v.z))) - 0.3 * gauss((v.y - 0.86) ** 2 + v.x * v.x * 0.5, 0.05);
  if (bone === B.thR || bone === B.thL) return 1 - 0.28 * step(0.72, 0.9, v.y) * (1 - step(0.03, 0.08, Math.abs(v.x)));
  if (bone === B.uaR || bone === B.uaL) return 1 - 0.2 * step(1.2, 1.36, v.y) * (1 - step(0.14, 0.18, Math.abs(v.x)));
  return 1;
}

/** One cross-section of a limb or torso. `n` above 2 squares the ellipse off, `f` is how much the cloth folds, `t` tips it over sideways. */
export interface Ring { t?: number; y: number; rx: number; rz: number; x?: number; z?: number; b: number; b2?: number; w?: number; n?: number; f?: number }
export type Paint = string | ((v: THREE.Vector3) => string);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Curve through four values, so a limb does not look like stacked cones. */
const cat = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function refine(r: Ring[], k: number) {
  if (k < 2) return r;
  const out: Ring[] = [], g = (i: number) => r[Math.max(0, Math.min(r.length - 1, i))];
  for (let i = 0; i < r.length - 1; i++) for (let j = 0; j < k; j++) {
    const t = j / k, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)], near = t < 0.5 ? b : c, same = b.b === c.b && (b.b2 ?? b.b) === (c.b2 ?? c.b);
    out.push({
      ...near, y: mix(b.y, c.y, t), rx: Math.max(0.002, cat(a.rx, b.rx, c.rx, d.rx, t)), rz: Math.max(0.002, cat(a.rz, b.rz, c.rz, d.rz, t)),
      t: cat(a.t ?? 0, b.t ?? 0, c.t ?? 0, d.t ?? 0, t), x: cat(a.x ?? 0, b.x ?? 0, c.x ?? 0, d.x ?? 0, t), z: cat(a.z ?? 0, b.z ?? 0, c.z ?? 0, d.z ?? 0, t),
      w: same ? mix(b.w ?? 0, c.w ?? 0, t) : near.w, n: mix(b.n ?? 2, c.n ?? 2, t), f: mix(b.f ?? 0, c.f ?? 0, t),
    });
  }
  return [...out, r[r.length - 1]];
}

/** Pads and pouches come back on both sides and with every change of clothes. */
const pads = new Map<string, THREE.BufferGeometry>();

/** Collects skinned, coloured parts into one mesh, so a whole character is one draw call. */
export class Skin {
  readonly p = new Floats(); readonly n = new Floats(); readonly c = new Floats(); readonly look = new Floats(); readonly uv = new Floats(); readonly si = new Floats(); readonly sw = new Floats();
  readonly lite = isTouch();
  /** Turns the build everything is drawn for into another one: a point and the bone it follows. */
  constructor(private fit: ((v: THREE.Vector3, bone: number) => void) | null = null) {}
  /** `camo` 0..1 is how much the cloth pattern shows, `gloss` 0..1 how shiny the part is. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color: Paint, bone: (i: number) => [number, number, number], camo: number, gloss = 0) {
    const s = g.index ? g.toNonIndexed() : g, count = s.attributes.position.count, p = s.attributes.position.array, q = s.attributes.normal.array, own = s.attributes.color?.array, v = new V(), v2 = new V();
    const M = m.elements, N = new THREE.Matrix3().getNormalMatrix(m).elements, c = new THREE.Color(typeof color === "string" ? color : "#fff");
    const P = this.p.room(count * 3), O = this.n.room(count * 3), C = this.c.room(count * 3), L = this.look.room(count * 2), U = this.uv.room(count * 2), I = this.si.room(count * 4), W = this.sw.room(count * 4);
    let i3 = this.p.n, i2 = this.uv.n, i4 = this.si.n;
    for (let i = 0; i < count; i++, i3 += 3, i2 += 2, i4 += 4) {
      const j = i * 3, x = p[j], y = p[j + 1], z = p[j + 2];
      if (typeof color !== "string") c.set(color(v.set(x, y, z)));
      if (own) c.setRGB(own[j], own[j + 1], own[j + 2]);
      v.set(M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]);
      const [a, b, w] = bone(i), dim = shadeOf(v, a);
      if (this.fit) { v2.copy(v); this.fit(v, a); if (w > 0 && b !== a) { this.fit(v2, b); v.lerp(v2, w); } }
      // Whole pattern tiles go around each part, about half a metre each. A triangle across the seam is moved to one side of it.
      const tiles = a < B.head ? 2 : 1;
      let u = (Math.atan2(v.x - REST[a][0], v.z) * tiles) / (Math.PI * 2) + a * 0.3;
      if (i % 3) { const d = u - U[i2 - (i % 3) * 2]; if (Math.abs(d) > tiles / 2) u -= Math.sign(d) * tiles; }
      P[i3] = v.x; P[i3 + 1] = v.y; P[i3 + 2] = v.z; U[i2] = u; U[i2 + 1] = v.y * 1.9;
      I[i4] = a; I[i4 + 1] = b; I[i4 + 2] = I[i4 + 3] = 0; W[i4] = 1 - w; W[i4 + 1] = w; W[i4 + 2] = W[i4 + 3] = 0;
      const nx = N[0] * q[j] + N[3] * q[j + 1] + N[6] * q[j + 2], ny = N[1] * q[j] + N[4] * q[j + 1] + N[7] * q[j + 2], nz = N[2] * q[j] + N[5] * q[j + 1] + N[8] * q[j + 2], l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      O[i3] = nx / l; O[i3 + 1] = ny / l; O[i3 + 2] = nz / l; C[i3] = c.r * dim; C[i3 + 1] = c.g * dim; C[i3 + 2] = c.b * dim; L[i2] = camo; L[i2 + 1] = gloss;
    }
    this.p.n = this.n.n = this.c.n = i3; this.uv.n = this.look.n = i2; this.si.n = this.sw.n = i4;
  }
  loft(rough: Ring[], seg: number, color: Paint, camo: number, gloss = 0, smooth = 2) {
    if (this.lite) { seg = Math.max(8, Math.round(seg * 0.65)); smooth = 1; }
    const rings = refine(rough, smooth), pos: number[] = [], idx: number[] = [], w = seg + 1;
    for (const r of rings) for (let i = 0; i <= seg; i++) {
      const a = ((i % seg) / seg) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), e = 2 / (r.n ?? 2);
      const k = 1 + (r.f ?? 0) * 0.6 * (Math.sin(a * 2 + r.y * 95 + Math.sin(a * 3 + r.y * 20)) * 0.6 + Math.sin(r.y * 160 - a * 3) * 0.4);
      const u = Math.sign(s) * Math.abs(s) ** e * r.rx * k, t = r.t ?? 0;
      pos.push((r.x ?? 0) + u * Math.cos(t), r.y + u * Math.sin(t), (r.z ?? 0) + Math.sign(c) * Math.abs(c) ** e * r.rz * k);
    }
    const up = rings[rings.length - 1].y > rings[0].y;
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
    const seg = this.lite || big < 0.08 ? 2 : big < 0.25 ? 3 : 4, key = `${w},${h},${d},${r},${seg}`;
    let g = pads.get(key); if (!g) pads.set(key, (g = roundedBox(w, h, d, r, seg).toNonIndexed()));
    this.part(g, color, bone, x, y, z, rx, ry, rz, camo, gloss);
  }
  /** A round bar from one point to another, for fingers, straps and cables. */
  rod(a: [number, number, number], b: [number, number, number], r: number, color: string, bone: number, gloss = 0, seg = 7) {
    const p = new V(...a), q = new V(...b), l = p.distanceTo(q), g = new THREE.CapsuleGeometry(r, l, this.lite ? 1 : 2, this.lite ? 5 : seg);
    this.add(g, new THREE.Matrix4().compose(p.clone().add(q).multiplyScalar(0.5), new Q().setFromUnitVectors(new V(0, 1, 0), q.sub(p).normalize()), new V(1, 1, 1)), color, () => [bone, bone, 0], 0, gloss);
  }
  get count() { return this.p.n / 3; }
}
