import * as THREE from "three";
import { isWeapon } from "@dropzone/shared";
import type { NetLoot, NetState } from "@/lib/net";
import { gunMaterial, guns, itemGeo } from "../weapons/models";

const KINDS = ["rifle", "smg", "shotgun", "pistol", "ammo556", "ammo9", "shells", "medkit", "vest1", "vest2"];
const MAX = 320;

/** One instanced mesh per item kind, plus a soft glint so small items read in tall grass. */
export class LootView {
  group = new THREE.Group();
  private meshes = new Map<string, THREE.InstancedMesh>();
  private glint: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private sig = "";
  constructor() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
    for (const k of KINDS) {
      const m = new THREE.InstancedMesh(isWeapon(k) ? guns()[k].geo : itemGeo(k), isWeapon(k) ? gunMaterial : mat, MAX);
      m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      this.meshes.set(k, m); this.group.add(m);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setDrawRange(0, 0);
    this.glint = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: "varying float vA; void main(){ vec4 p=modelViewMatrix*vec4(position,1.0); float d=-p.z; vA=smoothstep(34.0,12.0,d)*smoothstep(1.0,3.0,d); gl_Position=projectionMatrix*p; gl_PointSize=clamp(110.0/d,3.0,14.0); }",
      fragmentShader: "varying float vA; void main(){ vec2 q=abs(gl_PointCoord-0.5); float k=smoothstep(0.5,0.36,q.x+q.y); gl_FragColor=vec4(1.0,0.93,0.78,k*vA*0.75); }",
    }));
    this.glint.frustumCulled = false; this.glint.renderOrder = 9;
    this.group.add(this.glint);
  }
  sync(loot: NetState["loot"] | undefined) {
    let last = "";
    if (loot) for (const k of loot.keys()) last = k;
    const sig = `${loot?.size ?? 0}:${last}`;
    if (sig === this.sig) return;
    this.sig = sig;
    for (const m of this.meshes.values()) m.count = 0;
    let n = 0;
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    loot?.forEach((l: NetLoot, id: string) => {
      const m = this.meshes.get(l.kind);
      if (!m || m.count >= MAX || n >= MAX) return;
      const w = isWeapon(l.kind), a = Number(id) * 2.4;
      M.compose(new THREE.Vector3(l.x, l.y + (w ? 0.035 : 0), l.z), q.setFromEuler(e.set(0, a, w ? Math.PI / 2 : 0, "YXZ")), new THREE.Vector3(1, 1, 1).multiplyScalar(w ? 1.12 : 1));
      m.setMatrixAt(m.count++, M);
      this.pos.set([l.x, l.y + 0.32, l.z], n++ * 3);
    });
    for (const m of this.meshes.values()) m.instanceMatrix.needsUpdate = true;
    this.glint.geometry.setDrawRange(0, n);
    this.glint.geometry.attributes.position.needsUpdate = true;
  }
}
