import * as THREE from "three";
import { isTouch } from "@/lib/device";

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), size = new THREE.Vector3();
const nm = new THREE.Matrix3();

/** Numbers for the graphics card, in a buffer that doubles when it is full. */
export class Floats {
  a = new Float32Array(768); n = 0;
  /** Makes sure `k` more fit. */
  room(k: number) {
    if (this.n + k > this.a.length) { const b = new Float32Array(Math.max(this.a.length * 2, this.n + k)); b.set(this.a.subarray(0, this.n)); this.a = b; }
    return this.a;
  }
  push2(x: number, y: number) { const a = this.room(2); a[this.n++] = x; a[this.n++] = y; }
  push3(x: number, y: number, z: number) { const a = this.room(3); a[this.n++] = x; a[this.n++] = y; a[this.n++] = z; }
  done(items: number) { return new THREE.BufferAttribute(this.a.slice(0, this.n), items); }
}

const NOTHING = new Float32Array(0);
function gone(this: THREE.BufferAttribute) { this.array = NOTHING; }
/** For shapes that never change: once the graphics card has them, the copy in memory is dropped. Together they are some 250 MB on the largest map. */
export function letGo(g: THREE.BufferGeometry, except?: Set<THREE.BufferAttribute>) {
  if (!g.boundingSphere) g.computeBoundingSphere();
  for (const a of [g.index, ...Object.values(g.attributes)]) if (a instanceof THREE.BufferAttribute && !except?.has(a)) a.onUpload(gone);
}

/** A shape as loose triangles. */
interface Raw { p: ArrayLike<number>; n: ArrayLike<number>; u: ArrayLike<number> | null; count: number }
function raw(g: THREE.BufferGeometry): Raw {
  const s = g.index ? g.toNonIndexed() : g, { position, normal, uv } = s.attributes;
  return { p: position.array, n: normal.array, u: uv?.array ?? null, count: position.count };
}
/** The same few planks, pipes and pads come back hundreds of times. */
const shapes = new Map<string, Raw>();
const shape = (key: string, make: () => THREE.BufferGeometry) => { let r = shapes.get(key); if (!r) shapes.set(key, (r = raw(make()))); return r; };

/** Accumulates transformed, vertex-coloured primitives into one geometry, so a prop costs one draw call. */
export class Geo {
  pos = new Floats(); nor = new Floats(); uv = new Floats(); col = new Floats();
  private c = new THREE.Color();
  base = new THREE.Matrix4();
  /** Empty again, its memory kept for the next thing. */
  clear() { this.pos.n = this.nor.n = this.uv.n = this.col.n = 0; return this; }

  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: THREE.Vector3 | number = 1, grime = 0) {
    if (typeof s === "number") size.set(s, s, s); else size.copy(s);
    return this.put(raw(g), color, x, y, z, rx, ry, rz, grime);
  }
  /** Adds a shape at `size`. */
  private put(s: Raw, color: THREE.ColorRepresentation, x: number, y: number, z: number, rx: number, ry: number, rz: number, grime: number) {
    m4.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), size).premultiply(this.base);
    nm.getNormalMatrix(m4);
    const { p, n, u, count } = s, m = m4.elements, k = nm.elements, { r, g, b } = this.c.set(color), P = this.pos.room(count * 3), N = this.nor.room(count * 3), U = this.uv.room(count * 2), C = this.col.room(count * 3);
    let i3 = this.pos.n, i2 = this.uv.n, lo = Infinity, hi = -Infinity;
    if (grime) { for (let i = 0; i < count * 3; i += 3) { const yy = m[1] * p[i] + m[5] * p[i + 1] + m[9] * p[i + 2] + m[13]; if (yy < lo) lo = yy; if (yy > hi) hi = yy; } hi = Math.max(0.01, hi - lo); }
    for (let i = 0, j = 0; i < count * 3; i += 3, j += 2, i3 += 3, i2 += 2) {
      const a = p[i], c = p[i + 1], d = p[i + 2], yy = m[1] * a + m[5] * c + m[9] * d + m[13], f = grime ? 1 - grime * (1 - (yy - lo) / hi) : 1;
      P[i3] = m[0] * a + m[4] * c + m[8] * d + m[12]; P[i3 + 1] = yy; P[i3 + 2] = m[2] * a + m[6] * c + m[10] * d + m[14];
      const na = n[i], nb = n[i + 1], nc = n[i + 2], nx = k[0] * na + k[3] * nb + k[6] * nc, ny = k[1] * na + k[4] * nb + k[7] * nc, nz = k[2] * na + k[5] * nb + k[8] * nc, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      N[i3] = nx / l; N[i3 + 1] = ny / l; N[i3 + 2] = nz / l;
      U[i2] = u ? u[j] : 0; U[i2 + 1] = u ? u[j + 1] : 0;
      C[i3] = r * f; C[i3 + 1] = g * f; C[i3 + 2] = b * f;
    }
    this.pos.n = this.nor.n = this.col.n = i3; this.uv.n = i2;
    return this;
  }
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, grime = 0) {
    size.set(w, h, d);
    return this.put(shape("box", () => new THREE.BoxGeometry(1, 1, 1)), color, x, y, z, rx, ry, rz, grime);
  }
  cyl(r0: number, r1: number, h: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 12, grime = 0) {
    size.set(1, 1, 1);
    return this.put(shape(`c${r0},${r1},${h},${seg}`, () => new THREE.CylinderGeometry(r0, r1, h, seg)), color, x, y, z, rx, ry, rz, grime);
  }
  /** Box with soft edges, for cloth and moulded parts. */
  soft(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, r = 0.3) {
    const seg = isTouch() ? 2 : 4;
    size.set(1, 1, 1);
    return this.put(shape(`s${w},${h},${d},${r},${seg}`, () => roundedBox(w, h, d, r, seg)), color, x, y, z, rx, ry, rz, 0);
  }
  /** Side profile (z forward is -x of the shape) extruded across the width. */
  profile(pts: [number, number][], width: number, color: THREE.ColorRepresentation, bevel = 0.004, x = 0, y = 0, z = 0) {
    const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, width - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    // shape +x becomes world -z
    return this.add(g, color, x, y, z, 0, Math.PI / 2, 0);
  }
  tris(p: number[], color: THREE.ColorRepresentation, uv?: number[]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    if (uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return this.add(g, color);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", this.pos.done(3)); g.setAttribute("normal", this.nor.done(3));
    g.setAttribute("uv", this.uv.done(2)); g.setAttribute("color", this.col.done(3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Box whose normals and corners are pulled toward an ellipsoid; r in 0..1. */
export function roundedBox(w: number, h: number, d: number, r: number, seg = 4) {
  const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiplyScalar(2);
    const k = 6 - r * 4;
    const l = Math.pow(Math.pow(Math.abs(v.x), k) + Math.pow(Math.abs(v.y), k) + Math.pow(Math.abs(v.z), k), 1 / k);
    v.divideScalar(l);
    const nx = Math.sign(v.x) * Math.pow(Math.abs(v.x), k - 1) / w, ny = Math.sign(v.y) * Math.pow(Math.abs(v.y), k - 1) / h, nz = Math.sign(v.z) * Math.pow(Math.abs(v.z), k - 1) / d;
    const nl = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(i, nx / nl, ny / nl, nz / nl);
    p.setXYZ(i, (v.x * w) / 2, (v.y * h) / 2, (v.z * d) / 2);
  }
  return g;
}
