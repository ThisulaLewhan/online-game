import * as THREE from "three";
import { RARE, type LootKind, GUNS, isWeapon } from "@dropzone/shared";
import type { NetLoot, NetState } from "@/lib/net";
import { dye, type Shag } from "../characters/ghillie";
import { gunMaterial, guns, itemGeo } from "../weapons/models";

const KINDS = [...GUNS, "ammo556", "ammo762", "ammo9", "ammo50", "shells", "medkit", "frag", "smoke", "fuelcan", "vest1", "vest2", "vest3", "helmet1", "helmet2", "helmet3", "ghillie"];
const MAX = 420, GLINTS = 1800;

/** One instanced mesh per item kind, plus a soft glint so small items read in tall grass. */
export class LootView {
  group = new THREE.Group();
  private meshes = new Map<string, THREE.InstancedMesh>();
  private glint: THREE.Points;
  private pos = new Float32Array(GLINTS * 3);
  private rare = new Float32Array(GLINTS);
  private sig = "";
  constructor() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
    for (const k of KINDS) {
      const m = new THREE.InstancedMesh(isWeapon(k) ? guns()[k].geo : itemGeo(k), isWeapon(k) ? gunMaterial : mat, MAX);
      m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      this.meshes.set(k, m); this.group.add(m);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("rare", new THREE.BufferAttribute(this.rare, 1)); g.setDrawRange(0, 0);
    this.glint = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: "attribute float rare; varying float vA; varying float vR; void main(){ vR=rare; vec4 p=modelViewMatrix*vec4(position,1.0); float d=-p.z; vA=smoothstep(34.0,12.0,d)*smoothstep(1.0,3.0,d); gl_Position=projectionMatrix*p; gl_PointSize=clamp(110.0/d,3.0,14.0)*(1.0+rare*0.5); }",
      fragmentShader: "varying float vA; varying float vR; void main(){ vec2 q=abs(gl_PointCoord-0.5); float k=smoothstep(0.5,0.36,q.x+q.y); gl_FragColor=vec4(mix(vec3(1.0,0.93,0.78),vec3(1.0,0.5,0.08),vR),k*vA*(0.75+0.25*vR)); }",
    }));
    this.glint.frustumCulled = false; this.glint.renderOrder = 9;
    this.group.add(this.glint);
  }
  /** Suits lying around match the map they came down on. */
  dye(look: Shag) { dye(this.meshes.get("ghillie")!.geometry, look); }
  /** items on their way into the player's hands */
  private flying: { mesh: THREE.Mesh; from: THREE.Vector3; t: number }[] = [];
  private places: { m: THREE.InstancedMesh; M: THREE.Matrix4 }[] = [];
  private sorted = { x: Infinity, z: 0, zoom: 1 };
  /** Draws only what lies within `range` metres: a pistol further away is smaller than a pixel. */
  near(at: THREE.Vector3, zoom: number, range: number) {
    const w = this.sorted, z = Math.min(4, Math.round(zoom));
    if (z === w.zoom && Math.hypot(at.x - w.x, at.z - w.z) < 4) return;
    w.x = at.x; w.z = at.z; w.zoom = z;
    const far2 = (range * z + 4) ** 2;
    for (const m of this.meshes.values()) m.count = 0;
    for (const { m, M } of this.places) { const e = M.elements; if (m.count < MAX && (e[12] - at.x) ** 2 + (e[14] - at.z) ** 2 < far2) m.setMatrixAt(m.count++, M); }
    for (const m of this.meshes.values()) { m.visible = m.count > 0; if (!m.visible) continue; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; }
  }
  private had = new Map<string, { kind: string; x: number; y: number; z: number }>();
  update(dt: number, to: THREE.Vector3) {
    this.flying = this.flying.filter((f) => {
      f.t += dt / 0.28;
      if (f.t >= 1) { this.group.remove(f.mesh); return false; }
      const k = f.t * f.t;
      f.mesh.position.lerpVectors(f.from, to, k); f.mesh.position.y += Math.sin(f.t * Math.PI) * 0.35;
      f.mesh.rotation.y += dt * 9; f.mesh.scale.setScalar(1.1 - k * 0.7);
      return true;
    });
  }
  /** `self` is where the local player is, or null when nobody is collecting. `round` changes with every match. */
  sync(loot: NetState["loot"] | undefined, self: THREE.Vector3 | null, round: string) {
    let last = "";
    if (loot) for (const k of loot.keys()) last = k;
    const sig = `${round}:${loot?.size ?? 0}:${last}`;
    if (sig === this.sig) return;
    if (self && this.sig.startsWith(`${round}:`)) for (const [id, l] of this.had) {
      if (loot?.has(id) || Math.hypot(l.x - self.x, l.y - self.y, l.z - self.z) > 3.4) continue;
      const src = this.meshes.get(l.kind); if (!src) continue;
      const mesh = new THREE.Mesh(src.geometry, src.material); mesh.position.set(l.x, l.y, l.z);
      this.group.add(mesh); this.flying.push({ mesh, from: mesh.position.clone(), t: 0 });
    }
    this.had.clear();
    this.sig = sig;
    this.places.length = 0; this.sorted.x = Infinity;
    let n = 0;
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    loot?.forEach((l: NetLoot, id: string) => {
      const m = this.meshes.get(l.kind);
      if (!m || n >= GLINTS) return;
      this.had.set(id, { kind: l.kind, x: l.x, y: l.y, z: l.z });
      const w = isWeapon(l.kind), a = Number(id) * 2.4;
      const M = new THREE.Matrix4().compose(new THREE.Vector3(l.x, l.y + (w ? 0.035 : 0), l.z), q.setFromEuler(e.set(0, a, w ? Math.PI / 2 : 0, "YXZ")), new THREE.Vector3(1, 1, 1).multiplyScalar(w ? 1.12 : 1));
      this.places.push({ m, M });
      this.rare[n] = RARE.includes(l.kind as LootKind) ? 1 : 0;
      this.pos.set([l.x, l.y + 0.32, l.z], n++ * 3);
    });
    this.glint.geometry.setDrawRange(0, n);
    this.glint.geometry.attributes.position.needsUpdate = true; this.glint.geometry.attributes.rare.needsUpdate = true;
  }
}
