import * as THREE from "three";
import { GUNS, isRare, isWeapon } from "@dropzone/shared";
import type { NetLoot, NetState } from "@/lib/net";
import { dye, type Shag } from "../characters/ghillie";
import { gunMaterial, guns, itemGeo } from "../weapons/models";

const KINDS = [...GUNS, "ammo556", "ammo762", "ammo9", "ammo50", "shells", "medkit", "frag", "smoke", "fuelcan", "vest1", "vest2", "vest3", "helmet1", "helmet2", "helmet3", "ghillie", "flare", "stone"];
const MAX = 420, GLINTS = 3600;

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
      transparent: true, depthWrite: false, uniforms: this.gleam,
      // By day a quiet mark. At night it is nearly gone, but sparkles in the beam of the own head lamp.
      vertexShader: `attribute float rare; uniform float uNight, uTime; uniform vec4 uLamp; uniform vec3 uWay; varying float vA, vR, vS;
        void main(){ vR = rare; vec4 p = modelViewMatrix*vec4(position, 1.0); float d = -p.z; vA = smoothstep(34.0, 12.0, d)*smoothstep(1.0, 3.0, d);
          vec3 to = position - uLamp.xyz; float r = length(to), inBeam = uLamp.w*smoothstep(0.86, 0.94, dot(to/max(r, 0.01), uWay))*smoothstep(32.0, 20.0, r)*uNight;
          float seed = fract(sin(dot(position.xz, vec2(12.9898, 78.233)))*43758.5), wink = pow(0.5 + 0.5*sin(uTime*(2.2 + seed*2.0) + seed*40.0), 6.0);
          vS = inBeam*(0.35 + 0.65*wink); vA = max(vA*mix(1.0, 0.16, uNight*(1.0 - inBeam)), vS);
          gl_Position = projectionMatrix*p; gl_PointSize = clamp(110.0/d, 3.0, 14.0)*(1.0 + rare*0.5)*(1.0 + vS*1.7); }`,
      fragmentShader: `varying float vA, vR, vS; void main(){ vec2 q = abs(gl_PointCoord - 0.5); float k = smoothstep(0.5, 0.36, (q.x + q.y)*(1.0 + vS*1.7));
        float star = max(0.0, 1.0 - 28.0*q.x*q.y - 2.0*(q.x + q.y))*vS; gl_FragColor = vec4(mix(vec3(1.0, 0.93, 0.78), vec3(1.0, 0.5, 0.08), vR)*(1.0 + vS), max(k, star)*vA*(0.75 + 0.25*vR)); }`,
    }));
    this.glint.frustumCulled = false; this.glint.renderOrder = 9;
    this.group.add(this.glint);
  }
  private gleam = { uNight: { value: 0 }, uTime: { value: 0 }, uLamp: { value: new THREE.Vector4() }, uWay: { value: new THREE.Vector3(0, 0, -1) } };
  /** Where the own lamp is and points, or null while it is off, and how dark it is. */
  shine(night: number, time: number, lamp: { x: number; y: number; z: number; dx: number; dy: number; dz: number } | null) {
    const g = this.gleam; g.uNight.value = night; g.uTime.value = time % 1000; g.uLamp.value.w = lamp ? 1 : 0;
    if (lamp) { g.uLamp.value.set(lamp.x, lamp.y, lamp.z, 1); g.uWay.value.set(lamp.dx, lamp.dy, lamp.dz); }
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
      // A few stones together look like it.
      if (l.kind === "stone") for (let i = 1; i < l.n; i++) this.places.push({ m, M: new THREE.Matrix4().compose(new THREE.Vector3(l.x + Math.cos(a + i * 1.9) * 0.17, l.y, l.z + Math.sin(a + i * 1.9) * 0.17), q.setFromEuler(e.set(0, a + i * 2, 0)), new THREE.Vector3().setScalar(0.8 + ((i * 7) % 5) * 0.11)) });
      this.rare[n] = isRare(l.kind) ? 1 : 0;
      this.pos.set([l.x, l.y + 0.32, l.z], n++ * 3);
    });
    this.glint.geometry.setDrawRange(0, n);
    this.glint.geometry.attributes.position.needsUpdate = true; this.glint.geometry.attributes.rare.needsUpdate = true;
  }
}
