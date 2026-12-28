import * as THREE from "three";
import { STEP_DT, THROWS, nadeStep, throwFrom, type ThrowKind } from "@dropzone/shared";
import { session } from "../systems/session";
import { itemGeo } from "../weapons/models";

const MAX = 16, DOTS = 44;
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1.25, 1.25, 1.25), v = new THREE.Vector3();

/** Grenades in flight, and the path the next one would take. */
export class NadeView {
  readonly group = new THREE.Group();
  private kinds: Record<ThrowKind, THREE.InstancedMesh>;
  private dots: THREE.Points; private spot: THREE.Mesh;
  private pos = new Float32Array(DOTS * 3);
  constructor() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 });
    const make = (k: ThrowKind) => { const x = new THREE.InstancedMesh(itemGeo(k), mat, MAX); x.count = 0; x.castShadow = true; x.frustumCulled = false; this.group.add(x); return x; };
    this.kinds = { frag: make("frag"), smoke: make("smoke"), stone: make("stone") };
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.dots = new THREE.Points(g, new THREE.PointsMaterial({ color: "#f3efdf", size: 6, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
    this.spot = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.44, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#f3efdf", transparent: true, opacity: 0.9, fog: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    this.dots.frustumCulled = this.spot.frustumCulled = false; this.dots.visible = this.spot.visible = false; this.dots.renderOrder = this.spot.renderOrder = 12;
    this.group.add(this.dots, this.spot);
  }
  update(time: number) {
    for (const x of Object.values(this.kinds)) x.count = 0;
    for (const f of session.nades) {
      const x = this.kinds[f.k]; if (x.count >= MAX) continue;
      const still = Math.hypot(f.n.vx, f.n.vy, f.n.vz) < 0.4, t = still ? f.id : time * 9 + f.id, at = session.nadeAt(f);
      x.setMatrixAt(x.count++, m.compose(v.set(at[0], at[1] - 0.04, at[2]), q.setFromEuler(e.set(still ? 1.5 : t, f.id, still ? 0 : t * 0.4)), one));
    }
    for (const x of Object.values(this.kinds)) if (x.count) x.instanceMatrix.needsUpdate = true;
  }
  /** Draws the flight with the same steps the server will use, up to where it goes off. */
  aim(k: ThrowKind | null, yaw: number, pitch: number, power: number, carry: { x: number; z: number }) {
    const fresh = !this.spot.visible;
    this.dots.visible = this.spot.visible = !!k;
    if (!k) return;
    const w = session.world, n = throwFrom(w, session.cur, yaw, pitch, power, carry), steps = Math.min(THROWS[k].fuse / 1000, 2.6) / STEP_DT, every = Math.ceil(steps / DOTS);
    let i = 0, landed = -1;
    for (let s = 0; s < steps && i < DOTS; s++) {
      nadeStep(w, n);
      if (landed < 0 && n.bounced && Math.hypot(n.vx, n.vz) < 5) landed = i;
      if (s % every === every - 1) { this.pos[i * 3] = n.x; this.pos[i * 3 + 1] = n.y; this.pos[i * 3 + 2] = n.z; i++; }
    }
    // the first few would hang in front of the camera
    this.dots.geometry.setDrawRange(3, Math.max(0, i - 3)); this.dots.geometry.attributes.position.needsUpdate = true;
    v.set(n.x, w.groundAt(n.x, n.z, n.y + 0.4) + 0.04, n.z);
    // The ring glides, since a small move of the hand can bounce the end of the flight far away.
    if (fresh || this.spot.position.distanceToSquared(v) > 64) this.spot.position.copy(v); else this.spot.position.lerp(v, 0.3);
  }
}
