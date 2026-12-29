import * as THREE from "three";
import { TOWER, buttonOf, type RecallTower } from "@dropzone/shared";
import { daylight } from "./day";
import { Geo } from "./geo";

/** Heights of the warning lights and how large they look, in metres. The one on top is seen across the whole map. */
const LIGHTS: [number, number][] = [[TOWER.h + 4.6, 26], [TOWER.h * 0.68, 13], [TOWER.h * 0.36, 13]];
/** One flash a second and a bit, well below what could trouble anyone. */
const BEAT_MS = 900;

/** A lattice mast in red and white bands on a concrete slab, with a cabinet for the button on one side. */
function mast() {
  const g = new Geo(), s = TOWER.slab * 2, r = TOWER.half - 0.09, bay = 4, base = TOWER.step, n = (TOWER.h - bay) / bay;
  g.box(s, 1.9, s, "#8d8a80", 0, base - 0.95, 0, 0, 0, 0, 0.15);
  // The foot is closed with sheet metal, the rest is open.
  g.box(TOWER.half * 2, 2.6, TOWER.half * 2, "#59605f", 0, base + 1.3, 0, 0, 0, 0, 0.25);
  for (const y of [0.1, 2.55]) g.box(TOWER.half * 2 + 0.1, 0.12, TOWER.half * 2 + 0.1, "#3c4241", 0, base + y, 0);
  for (let i = 0; i <= n; i++) {
    const y = base + i * bay, col = Math.floor(i / 2) % 2 ? "#e4e0d5" : "#b3271c", long = Math.hypot(bay, r * 2);
    for (const x of [-r, r]) for (const z of [-r, r]) g.box(0.17, bay, 0.17, col, x, y + bay / 2, z);
    for (const k of [0, 1, 2, 3]) {
      const a = (k * Math.PI) / 2, c = Math.cos(a), sn = Math.sin(a), tilt = (i + k) % 2 ? 1 : -1, lean = Math.atan2(r * 2, bay) * tilt;
      g.box(k % 2 ? 0.08 : r * 2, 0.08, k % 2 ? r * 2 : 0.08, col, sn * r, y + bay, c * r);
      g.box(0.07, long, 0.07, col, sn * r, y + bay / 2, c * r, k % 2 ? lean : 0, 0, k % 2 ? 0 : lean);
    }
  }
  const top = base + (n + 1) * bay;
  g.box(3.2, 0.14, 3.2, "#4a504f", 0, top, 0);
  for (const a of [-1.55, 1.55]) for (const y of [0.55, 1.05]) { g.box(3.2, 0.06, 0.06, "#c9c5b8", 0, top + y, a); g.box(0.06, 0.06, 3.2, "#c9c5b8", a, top + y, 0); }
  for (const x of [-1.55, 1.55]) for (const z of [-1.55, 1.55]) g.box(0.07, 1.1, 0.07, "#c9c5b8", x, top + 0.55, z);
  g.cyl(0.07, 0.12, 4.2, "#d8d4c8", 0, top + 2.1, 0, 0, 0, 0, 8);
  // two dishes, looking apart
  for (const a of [0.4, 2.6]) g.cyl(1, 0.25, 0.4, "#dedbd0", Math.sin(a) * 1.75, top + 0.9, Math.cos(a) * 1.75, Math.PI / 2, 0, -a, 14);
  // the cabinet: yellow, with a black frame around the button
  const b = buttonOf({ x: 0, y: 0, z: 0 });
  g.box(0.86, 1.15, 0.2, "#d9a51f", 0, b.y, TOWER.half + 0.02, 0, 0, 0, 0.12); g.box(0.46, 0.46, 0.05, "#1d1f1e", 0, b.y, TOWER.half + 0.13);
  g.box(0.86, 0.09, 0.3, "#3c4241", 0, b.y + 0.62, TOWER.half + 0.06);
  for (const x of [-0.3, 0.3]) g.box(0.12, 0.08, 0.02, "#1d1f1e", x, b.y - 0.42, TOWER.half + 0.13);
  return g.build();
}

/** A soft red ball of light, drawn over a bright sky as well as over a black one, and never smaller than a few pixels. */
function lights() {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LIGHTS.flatMap(([y]) => [0, y, 0])), 3)); g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(LIGHTS.map(([, s]) => s)), 1));
  return g;
}
const glow = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uH: { value: 800 }, uOn: { value: 0 } },
  // Kept in front of the far plane, so it shows as far as the map goes on every graphics setting.
  vertexShader: `attribute float aSize; uniform float uH, uOn; void main(){ vec4 p = modelViewMatrix*vec4(position, 1.0); gl_Position = projectionMatrix*p; gl_Position.z = min(gl_Position.z, gl_Position.w*0.99999);
    gl_PointSize = clamp(aSize*projectionMatrix[1][1]*uH*0.5/max(-p.z, 0.5), uH*0.0022*aSize, 420.0)*(0.45+0.55*uOn); }`,
  fragmentShader: `uniform float uOn; void main(){ float r = length(gl_PointCoord-0.5)*2.0, core = smoothstep(0.2, 0.06, r), a = min(1.0, pow(max(0.0, 1.0-r), 2.0)*1.5);
    gl_FragColor = vec4(mix(vec3(1.0, 0.02, 0.01), vec3(1.0, 0.62, 0.55), core), max(a, core)*uOn); }`,
});

/** How bright the lights of a tower are now, 0..1. */
export const blink = (until: number, now: number) => (now < until ? Math.pow(0.5 + 0.5 * Math.cos(((until - now) / BEAT_MS) * Math.PI * 2), 1.6) : 0);

interface One { group: THREE.Group; lights: THREE.Points; button: THREE.Mesh; t: { x: number; y: number; z: number } }
/** The recall towers of a match. They add no lamps to the scene, so nothing has to be compiled again when one starts to blink. */
export class TowerView {
  readonly group = new THREE.Group();
  private list = new Map<string, One>();
  private geo: THREE.BufferGeometry | null = null; private points: THREE.BufferGeometry | null = null;
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.15 });
  private knob = new THREE.CylinderGeometry(0.13, 0.15, 0.1, 18).rotateX(Math.PI / 2);
  constructor(private shadows: boolean) {}
  update(towers: Map<string, RecallTower> | undefined, now: number, height: number) {
    for (const [id, o] of this.list) { const t = towers?.get(id); if (!t || t.x !== o.t.x || t.z !== o.t.z) { this.group.remove(o.group); (o.lights.material as THREE.Material).dispose(); (o.button.material as THREE.Material).dispose(); this.list.delete(id); } }
    towers?.forEach((t, id) => {
      let o = this.list.get(id);
      if (!o) {
        const body = new THREE.Mesh((this.geo ??= mast()), this.mat), b = buttonOf({ x: 0, y: 0, z: 0 });
        body.castShadow = this.shadows; body.receiveShadow = true;
        o = { group: new THREE.Group(), lights: new THREE.Points((this.points ??= lights()), glow()), button: new THREE.Mesh(this.knob, new THREE.MeshBasicMaterial()), t: { x: t.x, y: t.y, z: t.z } };
        o.lights.frustumCulled = false; o.lights.renderOrder = 9; o.button.position.set(b.x, b.y, b.z + 0.03);
        o.group.position.set(t.x, t.y, t.z); o.group.add(body, o.lights, o.button); this.list.set(id, o); this.group.add(o.group);
      }
      const on = blink(t.until, now), u = (o.lights.material as THREE.ShaderMaterial).uniforms;
      u.uOn.value = on; u.uH.value = height; o.lights.visible = on > 0.01;
      // Lit until somebody presses it, also at night. Then it stays in and dark.
      const used = t.until > 0, col = (o.button.material as THREE.MeshBasicMaterial).color;
      o.button.position.z = buttonOf({ x: 0, y: 0, z: 0 }).z + (used ? -0.02 : 0.03);
      if (used) col.set("#4a0d08").multiply(daylight.tint.value); else col.set("#ff2a18");
    });
  }
}
