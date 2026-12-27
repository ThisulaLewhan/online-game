import * as THREE from "three";
import { flightAt, type Flight } from "@dropzone/shared";
import { sfx } from "../audio";
import { Geo } from "../world/geo";

const HULL = "#77806c", DARK = "#4d5548", GLASS = "#1b2529", METAL = "#3a3d3a", BAND = "#c4763a";

/** A four-engined cargo plane, nose toward -z, about 28 m long and 36 m across. */
function body() {
  const g = new Geo(), hull = ([[0.05, -14], [0.75, -13.7], [1.35, -12.9], [1.85, -11.4], [2.1, -9.4], [2.1, 4.5], [1.85, 7.5], [1.25, 10.8], [0.65, 13.4], [0.1, 14]] as const).map(([r, z]) => new THREE.Vector2(r, z));
  g.add(new THREE.LatheGeometry(hull, 26), HULL, 0, 0, 0, Math.PI / 2);
  g.add(new THREE.CylinderGeometry(2.115, 2.115, 0.9, 26, 1, true), BAND, 0, 0, 5, Math.PI / 2);
  // cockpit glass, side doors and round windows
  for (let i = -2; i <= 2; i++) g.box(0.62, 0.62, 0.08, GLASS, Math.sin(i * 0.42) * 1.5, 0.95, -12.35 + (1 - Math.cos(i * 0.42)) * 1.5, 0.75, i * -0.42, 0);
  for (const s of [-1, 1]) {
    g.box(0.1, 1.9, 1.15, METAL, s * 2.07, -0.15, 3.1);
    for (let i = 0; i < 6; i++) g.cyl(0.2, 0.2, 0.08, GLASS, s * 2.08, 0.45, -8 + i * 1.7, 0, 0, Math.PI / 2, 12);
    // wing in two parts, thinner toward the tip, with flaps and two engines
    g.profile([[2.3, 0], [2.0, 0.22], [0.6, 0.34], [-1.9, 0.08], [-1.9, 0], [0.4, -0.08]], 9.4, HULL, 0.02, s * 4.7, 2.05, -1.4);
    g.profile([[1.75, 0], [1.5, 0.17], [0.4, 0.25], [-1.4, 0.06], [-1.4, 0], [0.3, -0.06]], 8.6, HULL, 0.02, s * 13.6, 2.12, -1.15);
    g.box(8.6, 0.09, 0.7, DARK, s * 5, 2.09, 0.85); g.box(0.5, 0.07, 1.6, BAND, s * 17.6, 2.18, -0.9);
    for (const x of [5.4, 10.6]) { g.soft(1.15, 1.2, 4, HULL, s * x, 1.75, -3.4, 0, 0, 0, 0.4); g.cyl(0.5, 0.28, 0.9, METAL, s * x, 1.8, -5.6, -Math.PI / 2, 0, 0, 14); g.box(0.4, 0.3, 0.9, METAL, s * x, 1.3, -1.7); }
    g.profile([[1.5, 0], [1.2, 0.13], [-1.2, 0.05], [-1.2, 0]], 5.6, HULL, 0.02, s * 3.1, 1.3, 12.2); g.box(5, 0.06, 0.6, DARK, s * 3, 1.33, 13.3);
    g.soft(0.9, 1.1, 5.4, HULL, s * 1.95, -1.55, 0, 0, 0, 0, 0.35);
  }
  g.profile([[-9.6, 1.3], [-12, 6.6], [-14, 6.8], [-14.1, 1.0]], 0.32, HULL, 0.05); g.profile([[-13.1, 1.4], [-13.5, 6.4], [-14.3, 6.6], [-14.5, 1.4]], 0.24, BAND, 0.02);
  return g.build();
}

export class PlaneView {
  readonly group = new THREE.Group();
  private props: THREE.Mesh[] = [];
  constructor() {
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.2, side: THREE.DoubleSide }), hub = new Geo();
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; hub.box(0.26, 1.85, 0.07, METAL, -Math.sin(a) * 1.05, Math.cos(a) * 1.05, 0, 0, 0.35, a); }
    const blades = hub.build(), blur = new THREE.MeshBasicMaterial({ color: "#c9cdc6", transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), disc = new THREE.CircleGeometry(2, 28);
    this.group.add(new THREE.Mesh(body(), paint));
    for (const x of [-10.6, -5.4, 5.4, 10.6]) { const p = new THREE.Mesh(blades, paint); p.position.set(x, 1.8, -6); p.add(new THREE.Mesh(disc, blur)); this.props.push(p); this.group.add(p); }
    this.group.visible = false; this.group.rotation.order = "YXZ";
  }
  /** Call before the vehicles: they close the list of running engines. */
  update(dt: number, f: Flight | undefined, now: number, ear: THREE.Vector3, aboard: boolean, id = "plane") {
    const p = f?.ms ? flightAt(f, now) : null;
    this.group.visible = !!p && p.k < 1.75;
    if (!p || !this.group.visible) return;
    const t = now / 1000;
    this.group.position.set(p.x, p.y + Math.sin(t * 0.7) * 0.25, p.z);
    this.group.rotation.set(Math.sin(t * 0.5) * 0.008, p.yaw, Math.sin(t * 0.37) * 0.018);
    this.props.forEach((m, i) => { m.rotation.z += dt * (i % 2 ? 31 : -31); });
    // Heard from the ground as well, long before it is overhead.
    const far = ear.distanceTo(this.group.position);
    if (aboard) sfx.motor(id, [ear.x, ear.y - 1, ear.z], 0.62, false, 0.09);
    else if (far < 700) { const k = Math.min(1, (6 + far * 0.05) / far); sfx.motor(id, [ear.x + (p.x - ear.x) * k, ear.y + (p.y - ear.y) * k, ear.z + (p.z - ear.z) * k], 0.5, false, 0.5 * Math.min(1, (700 - far) / 150)); }
  }
}
