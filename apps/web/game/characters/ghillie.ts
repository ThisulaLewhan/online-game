import * as THREE from "three";
import type { Theme } from "../world/themes";
import { B } from "./skin";

/** Colours of a ghillie suit, taken from the ground it is meant for. */
export interface Shag { key: string; cloth: THREE.Color[]; strands: THREE.Color[] }

const lin = (c: readonly number[], k = 1) => new THREE.Color(c[0] * k, c[1] * k, c[2] * k);
const chart = (c: readonly number[], k = 1) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace).multiplyScalar(k);
/** Two suits for a map: one from its soil, grass and dry stalks, one for above the snow line. */
export function shagsOf(theme: Theme, name: string): { ground: Shag; snow: Shag } {
  const { blades: b, chart: c } = theme, ground = chart(c.ground, 0.72), soil = chart(c.ground, 0.4), wood = chart(c.forest, 0.55), grass = [lin(b.tip), lin(b.root, 1.7), new THREE.Color(theme.tall.root), new THREE.Color(theme.tall.tip).multiplyScalar(0.7)];
  // Where little grows, the suit is mostly the colour of the bare ground.
  const bare = b.density < 0.4;
  return {
    ground: { key: `${name}:ground`, cloth: [soil, wood, lin(b.root, 1.3)], strands: bare ? [ground, ground, chart(c.ground, 0.9), soil, wood, lin(b.dry), grass[2]] : [...grass, ...grass, lin(b.dry), ground, wood, soil] },
    snow: { key: `${name}:snow`, cloth: [new THREE.Color(0.78, 0.83, 0.9), new THREE.Color(0.66, 0.71, 0.79)], strands: [new THREE.Color(0.8, 0.85, 0.92), new THREE.Color(0.74, 0.79, 0.86), new THREE.Color(0.86, 0.89, 0.94), new THREE.Color(0.8, 0.85, 0.92), new THREE.Color(0.62, 0.67, 0.75), chart(theme.chart.high, 0.8)] },
  };
}

interface Coat { whole: THREE.BufferGeometry; shag: THREE.BufferGeometry }
const coats = new WeakMap<THREE.BufferGeometry, Map<string, Coat>>();
const STRANDS = 2600;

/** The same body in cloth of the suit's colours, and the strands that hang from it. Both follow the same bones. */
export function coatOf(body: THREE.BufferGeometry, look: Shag): Coat {
  let made = coats.get(body); if (!made) coats.set(body, (made = new Map()));
  const hit = made.get(look.key); if (hit) return hit;
  const P = body.attributes.position, N = body.attributes.normal, I = body.attributes.skinIndex, W = body.attributes.skinWeight, C = body.attributes.color, L = body.attributes.aLook, n = P.count;
  // Hands, soles and the face stay free.
  const bare = (i: number) => { const b = I.getX(i), y = P.getY(i); return b === B.hR || b === B.hL || b >= B.kR || ((b === B.fR || b === B.fL) && y < 0.07) || (b === B.head && P.getZ(i) < -0.02 && y < 1.71); };
  let seed = 9157; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const col = new Float32Array(n * 3), look2 = new Float32Array(n * 2), area = new Float32Array(Math.floor(n / 3)), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const free = bare(i), t = look.cloth[Math.floor(Math.abs(Math.sin(P.getX(i) * 9 + 1) + Math.sin(P.getY(i) * 11) + Math.sin(P.getZ(i) * 13)) * 1.7) % look.cloth.length];
    if (free) col.set([C.getX(i), C.getY(i), C.getZ(i)], i * 3); else col.set([t.r, t.g, t.b], i * 3);
    look2.set(free ? [L.getX(i), L.getY(i)] : [0.8, 0], i * 2);
  }
  for (let t = 0; t < area.length; t++) {
    const i = t * 3;
    if (!bare(i) && !bare(i + 1) && !bare(i + 2)) { a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1).sub(a); c.fromBufferAttribute(P, i + 2).sub(a); sum += b.cross(c).length(); }
    area[t] = sum;
  }
  const whole = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(body.attributes)) whole.setAttribute(k, v);
  whole.setAttribute("color", new THREE.BufferAttribute(col, 3)); whole.setAttribute("aLook", new THREE.BufferAttribute(look2, 2));

  const p = new Float32Array(STRANDS * 9), nn = new Float32Array(STRANDS * 9), cc = new Float32Array(STRANDS * 9), si = new Uint16Array(STRANDS * 12), sw = new Float32Array(STRANDS * 12), side = new THREE.Vector3(), out = new THREE.Vector3(), tip = new THREE.Vector3();
  for (let s = 0; s < STRANDS; s++) {
    const want = r() * sum; let lo = 0, hi = area.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (area[m] < want) lo = m + 1; else hi = m; }
    let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const i = lo * 3, w = 1 - u - v, mix = (A: typeof P, o: THREE.Vector3) => o.set(A.getX(i) * w + A.getX(i + 1) * u + A.getX(i + 2) * v, A.getY(i) * w + A.getY(i + 1) * u + A.getY(i + 2) * v, A.getZ(i) * w + A.getZ(i + 1) * u + A.getZ(i + 2) * v);
    mix(P, a); mix(N, out).normalize();
    const head = I.getX(i) === B.head, long = (head ? 0.07 : 0.1) + r() * (head ? 0.07 : 0.13), wide = 0.008 + r() * 0.012, turn = r() * Math.PI;
    side.set(Math.cos(turn), 0, Math.sin(turn)).multiplyScalar(wide);
    // Outwards first, then down with its weight; a few stand up like stalks.
    const up = r() < 0.16 ? 0.7 : -0.75;
    tip.copy(a).addScaledVector(out, long * (0.45 + r() * 0.35)).add(b.set((r() - 0.5) * 0.06, long * up, (r() - 0.5) * 0.06));
    // Nothing hangs in front of the eyes.
    if (head && tip.z < -0.05 && tip.y < 1.72) tip.y = 1.72 + r() * 0.06;
    const shade = 0.75 + r() * 0.5, k = look.strands[Math.floor(r() * look.strands.length)];
    p.set([a.x - side.x, a.y, a.z - side.z, a.x + side.x, a.y, a.z + side.z, tip.x, tip.y, tip.z], s * 9);
    for (let j = 0; j < 3; j++) {
      const f = shade * (j === 2 ? 1.15 : k.b > 0.5 ? 0.92 : 0.62);
      nn.set([out.x * 0.6, out.y * 0.6 + 0.5, out.z * 0.6], s * 9 + j * 3); cc.set([k.r * f, k.g * f, k.b * f], s * 9 + j * 3);
      si.set([I.getX(i), I.getY(i), I.getZ(i), I.getW(i)], s * 12 + j * 4); sw.set([W.getX(i), W.getY(i), W.getZ(i), W.getW(i)], s * 12 + j * 4);
    }
  }
  const shag = new THREE.BufferGeometry();
  shag.setAttribute("position", new THREE.BufferAttribute(p, 3)); shag.setAttribute("normal", new THREE.BufferAttribute(nn, 3)); shag.setAttribute("color", new THREE.BufferAttribute(cc, 3));
  shag.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); shag.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  const coat = { whole, shag }; made.set(look.key, coat);
  return coat;
}
let mat: THREE.MeshLambertMaterial | null = null;
export const shagMaterial = () => (mat ??= new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
/** Paints a lying suit in the colours of the map it lies on. */
export function dye(geo: THREE.BufferGeometry, look: Shag) {
  const c = geo.attributes.color as THREE.BufferAttribute;
  // boxes and the roll come in runs of vertices, so a run gets one colour
  for (let i = 0; i < c.count; i++) { const k = look.strands[Math.floor(i / 36) % look.strands.length], f = 0.8 + ((Math.floor(i / 36) * 7) % 5) * 0.1; c.setXYZ(i, k.r * f, k.g * f, k.b * f); }
  c.needsUpdate = true;
}
