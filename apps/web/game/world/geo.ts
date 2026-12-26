import * as THREE from "three";
import { isTouch } from "@/lib/device";

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
const nm = new THREE.Matrix3();

/** Accumulates transformed, vertex-coloured primitives into one geometry, so a prop costs one draw call. */
export class Geo {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = [];
  private c = new THREE.Color();
  base = new THREE.Matrix4();

  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: THREE.Vector3 | number = 1, grime = 0) {
    const src = g.index ? g.toNonIndexed() : g;
    m4.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), typeof s === "number" ? one.clone().multiplyScalar(s) : s).premultiply(this.base);
    nm.getNormalMatrix(m4);
    const p = src.attributes.position, n = src.attributes.normal, u = src.attributes.uv;
    this.c.set(color);
    let lo = Infinity, hi = -Infinity;
    if (grime) for (let i = 0; i < p.count; i++) { const yy = v.fromBufferAttribute(p, i).applyMatrix4(m4).y; lo = Math.min(lo, yy); hi = Math.max(hi, yy); }
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m4); this.pos.push(v.x, v.y, v.z);
      const k = grime ? 1 - grime * (1 - (v.y - lo) / Math.max(0.01, hi - lo)) : 1;
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nor.push(v.x, v.y, v.z);
      if (u) this.uv.push(u.getX(i), u.getY(i)); else this.uv.push(0, 0);
      this.col.push(this.c.r * k, this.c.g * k, this.c.b * k);
    }
    return this;
  }
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, grime = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz, 1, grime);
  }
  cyl(r0: number, r1: number, h: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 12, grime = 0) {
    return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), color, x, y, z, rx, ry, rz, 1, grime);
  }
  /** Box with soft edges, for cloth and moulded parts. */
  soft(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, r = 0.3) {
    return this.add(roundedBox(w, h, d, r, isTouch() ? 2 : 4), color, x, y, z, rx, ry, rz);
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
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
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
