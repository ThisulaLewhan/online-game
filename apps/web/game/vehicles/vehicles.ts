import * as THREE from "three";
import { VEHICLE_IDS, type VehicleKind } from "@dropzone/shared";
import { sfx } from "../audio";
import type { Effects } from "../effects/effects";
import { session, type CarPose } from "../systems/session";
import { Geo } from "../world/geo";

type P3 = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);
/** A tube between two points. */
function tube(g: Geo, a: P3, b: P3, r: number, color: string, seg = 8) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), l = p.distanceTo(q), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, q.clone().sub(p).normalize()));
  p.add(q).multiplyScalar(0.5);
  g.cyl(r, r, l, color, p.x, p.y, p.z, e.x, e.y, e.z, seg);
}
const RUB = "#1b1c1b", IRON = "#2b2d2d", STEEL = "#75797a", GLASS = "#26343b", SEAT = "#3b3a34", LAMP = "#e9e3cb";

/** Painted panels and everything else apart, so only the paint takes a vehicle's own colour. Forward is -z, the road is y = 0. */
interface Model { paint: Geo; trim: Geo; wheels: { at: P3; r: number; w: number; steers: boolean }[]; handle: { geo: Geo; at: P3; tilt: number } }

function seat(g: Geo, x: number, y: number, z: number, w = 0.5) {
  g.soft(w, 0.14, 0.5, SEAT, x, y, z, 0, 0, 0, 0.25); g.soft(w, 0.62, 0.13, SEAT, x, y + 0.34, z + 0.27, 0.14, 0, 0, 0.25); g.soft(w * 0.6, 0.16, 0.1, "#46453d", x, y + 0.72, z + 0.33, 0.14, 0, 0, 0.35);
}
function jeep(): Model {
  const p = new Geo(), t = new Geo();
  // bonnet, wings, tub
  p.profile([[2.0, 0.55], [2.0, 0.98], [1.92, 1.04], [0.86, 1.12], [0.78, 1.12], [0.78, 0.5], [1.9, 0.5]], 1.34, "#ffffff", 0.025);
  for (const s of [-1, 1]) {
    p.profile([[1.98, 0.92], [0.8, 0.98], [0.72, 0.62], [0.86, 0.62], [0.95, 0.88], [1.62, 0.9], [1.78, 0.78], [1.95, 0.76]], 0.34, "#f0f0f0", 0.015, s * 0.78, 0, 0);
    p.box(0.06, 0.5, 1.0, "#ffffff", s * 0.88, 0.7, -0.32); p.box(0.06, 0.62, 0.72, "#ffffff", s * 0.88, 0.78, 0.62, 0, 0, 0);
    p.box(0.06, 0.4, 1.02, "#f4f4f4", s * 0.88, 0.92, 1.5); p.box(0.34, 0.06, 1.1, "#f0f0f0", s * 0.76, 0.9, 1.4);
    t.box(0.16, 0.05, 1.5, IRON, s * 0.98, 0.4, 0.05); // step
    t.cyl(0.09, 0.09, 0.05, LAMP, s * 0.5, 0.82, -2.02, Math.PI / 2, 0, 0, 14); t.cyl(0.105, 0.105, 0.04, IRON, s * 0.5, 0.82, -2.0, Math.PI / 2, 0, 0, 14);
    t.box(0.1, 0.1, 0.03, "#8f2a20", s * 0.72, 0.82, 2.04); t.box(0.03, 0.14, 0.2, IRON, s * 0.99, 1.2, -0.72);
    tube(t, [s * 0.98, 1.2, -0.72], [s * 0.8, 1.14, -0.72], 0.012, IRON);
  }
  p.box(1.76, 0.44, 0.06, "#ffffff", 0, 0.76, 2.0);
  t.box(1.74, 0.08, 3.9, IRON, 0, 0.44, 0.02); t.box(1.7, 0.02, 2.6, "#3a3b36", 0, 0.5, 0.7);
  for (let i = 0; i < 7; i++) t.box(0.045, 0.34, 0.03, RUB, -0.27 + i * 0.09, 0.8, -2.0);
  t.box(1.72, 0.16, 0.14, IRON, 0, 0.5, -2.02); t.box(1.72, 0.14, 0.12, IRON, 0, 0.5, 2.06); tube(t, [-0.5, 0.58, -2.12], [-0.5, 0.95, -2.12], 0.025, IRON); tube(t, [0.5, 0.58, -2.12], [0.5, 0.95, -2.12], 0.025, IRON); tube(t, [-0.5, 0.95, -2.12], [0.5, 0.95, -2.12], 0.025, IRON);
  // windscreen frame, dashboard, roll cage
  t.box(1.5, 0.16, 0.22, IRON, 0, 1.06, -0.66); for (const s of [-1, 1]) { tube(t, [s * 0.76, 1.1, -0.78], [s * 0.72, 1.62, -0.56], 0.026, IRON); tube(t, [s * 0.72, 1.62, -0.56], [s * 0.76, 1.8, 0.42], 0.028, IRON); tube(t, [s * 0.8, 0.95, 0.42], [s * 0.76, 1.8, 0.42], 0.034, IRON); tube(t, [s * 0.76, 1.8, 0.42], [s * 0.78, 1.72, 1.55], 0.028, IRON); tube(t, [s * 0.78, 1.72, 1.55], [s * 0.82, 0.95, 1.92], 0.028, IRON); }
  for (const [y, z] of [[1.62, -0.56], [1.8, 0.42], [1.72, 1.55]]) tube(t, [-0.75, y, z], [0.75, y, z], 0.028, IRON);
  seat(t, -0.42, 0.66, 0.0); seat(t, 0.42, 0.66, 0.0); seat(t, 0, 0.74, 1.08, 1.36);
  // spare wheel, jerrycan, aerial
  t.cyl(0.38, 0.38, 0.22, RUB, 0.25, 0.96, 2.16, Math.PI / 2, 0, 0, 20); t.cyl(0.2, 0.2, 0.24, STEEL, 0.25, 0.96, 2.16, Math.PI / 2, 0, 0, 12); t.soft(0.34, 0.44, 0.16, "#59613f", -0.5, 0.94, 2.14, 0, 0, 0, 0.12); tube(t, [0.8, 1.0, -0.85], [0.84, 2.1, -0.8], 0.006, RUB, 5);
  const h = new Geo(); h.add(new THREE.TorusGeometry(0.18, 0.017, 6, 20), RUB); h.box(0.34, 0.03, 0.015, IRON); h.box(0.03, 0.17, 0.015, IRON, 0, -0.09); 
  const w = (x: number, z: number, steers: boolean) => ({ at: [x, 0.4, z] as P3, r: 0.4, w: 0.27, steers });
  return { paint: p, trim: t, wheels: [w(-0.8, -1.3, true), w(0.8, -1.3, true), w(-0.8, 1.3, false), w(0.8, 1.3, false)], handle: { geo: h, at: [-0.42, 1.08, -0.42], tilt: -0.45 } };
}
function buggy(): Model {
  const p = new Geo(), t = new Geo(), F = "#c9c9c4";
  p.profile([[1.62, 0.42], [1.6, 0.6], [0.85, 0.92], [0.55, 0.94], [0.55, 0.34], [1.45, 0.34]], 0.72, "#ffffff", 0.03);
  for (const s of [-1, 1]) {
    p.box(0.04, 0.34, 1.15, "#ffffff", s * 0.68, 0.54, 0.0, 0, 0, s * -0.1); p.profile([[1.5, 0.84], [0.75, 0.86], [0.75, 0.82], [1.45, 0.8]], 0.32, "#f2f2f2", 0.008, s * 0.8, 0, 0); p.profile([[-0.7, 0.9], [-1.55, 0.86], [-1.5, 0.82], [-0.7, 0.86]], 0.34, "#f2f2f2", 0.008, s * 0.8, 0, 0);
    // the frame: main hoop, roof rails, rear stays, suspension arms
    tube(t, [s * 0.66, 0.36, 0.58], [s * 0.56, 1.62, 0.5], 0.03, F); tube(t, [s * 0.6, 0.92, -0.62], [s * 0.52, 1.56, -0.2], 0.028, F); tube(t, [s * 0.52, 1.56, -0.2], [s * 0.56, 1.62, 0.5], 0.028, F); tube(t, [s * 0.56, 1.62, 0.5], [s * 0.46, 0.84, 1.5], 0.028, F);
    tube(t, [s * 0.66, 0.36, 0.58], [s * 0.66, 0.36, -0.7], 0.028, F); tube(t, [s * 0.66, 0.36, -0.7], [s * 0.3, 0.42, -1.5], 0.026, F); tube(t, [s * 0.66, 0.72, -0.6], [s * 0.64, 0.8, 0.55], 0.024, F);
    for (const z of [-1.1, 1.1]) { tube(t, [s * 0.3, 0.42, z - 0.16], [s * 0.7, 0.4, z], 0.018, IRON); tube(t, [s * 0.3, 0.42, z + 0.16], [s * 0.7, 0.4, z], 0.018, IRON); tube(t, [s * 0.34, 0.86, z], [s * 0.66, 0.44, z], 0.032, "#a8842c"); }
    t.cyl(0.07, 0.07, 0.05, LAMP, s * 0.2, 0.62, -1.64, Math.PI / 2, 0, 0, 12); t.cyl(0.075, 0.06, 0.09, LAMP, s * 0.26, 1.64, -0.26, Math.PI / 2, 0, 0, 12); t.box(0.08, 0.05, 0.02, "#8f2a20", s * 0.4, 0.84, 1.62);
  }
  tube(t, [-0.52, 1.56, -0.2], [0.52, 1.56, -0.2], 0.028, F); tube(t, [-0.56, 1.62, 0.5], [0.56, 1.62, 0.5], 0.03, F); tube(t, [-0.62, 1.0, 0.55], [0.62, 1.0, 0.55], 0.024, F); tube(t, [-0.56, 1.62, 0.5], [0.62, 1.0, 0.55], 0.02, F);
  t.box(1.3, 0.05, 2.3, IRON, 0, 0.34, 0.1); t.box(1.0, 0.1, 0.16, IRON, 0, 0.86, -0.52); p.box(1.0, 0.03, 0.7, "#f2f2f2", 0, 1.62, 0.15, -0.09);
  // engine out in the open
  t.soft(0.52, 0.4, 0.6, "#4b4e4f", 0, 0.66, 1.12, 0, 0, 0, 0.15); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) t.box(0.16, 0.02, 0.34, STEEL, s * 0.3, 0.58 + i * 0.07, 1.12); t.cyl(0.12, 0.12, 0.12, "#a33a2b", 0, 0.94, 1.08, 0, 0, 0, 14); tube(t, [0.3, 0.52, 1.35], [0.36, 0.74, 1.74], 0.045, STEEL);
  seat(t, -0.36, 0.55, 0.22, 0.46); seat(t, 0.36, 0.55, 0.22, 0.46);
  const h = new Geo(); h.add(new THREE.TorusGeometry(0.16, 0.017, 6, 18), RUB); h.box(0.3, 0.03, 0.015, IRON); h.box(0.03, 0.15, 0.015, IRON, 0, -0.08);
  const w = (x: number, z: number, r: number, steers: boolean) => ({ at: [x, r, z] as P3, r, w: steers ? 0.22 : 0.32, steers });
  return { paint: p, trim: t, wheels: [w(-0.8, -1.1, 0.36, true), w(0.8, -1.1, 0.36, true), w(-0.8, 1.1, 0.42, false), w(0.8, 1.1, 0.42, false)], handle: { geo: h, at: [-0.36, 0.95, -0.26], tilt: -0.5 } };
}
function bike(): Model {
  const p = new Geo(), t = new Geo();
  p.soft(0.27, 0.24, 0.52, "#ffffff", 0, 0.83, -0.22, -0.14, 0, 0, 0.35); p.soft(0.2, 0.12, 0.42, "#ffffff", 0, 0.78, 0.86, 0.22, 0, 0, 0.3);
  for (const s of [-1, 1]) p.soft(0.05, 0.24, 0.34, "#f0f0f0", s * 0.13, 0.62, 0.42, 0, 0, 0, 0.3);
  p.profile([[1.02, 0.6], [0.95, 0.7], [0.72, 0.74], [0.5, 0.7], [0.5, 0.66], [0.72, 0.69], [0.92, 0.65], [0.98, 0.58]], 0.14, "#ffffff", 0.01);
  t.soft(0.25, 0.11, 0.84, "#262522", 0, 0.77, 0.4, -0.04, 0, 0, 0.3);
  tube(t, [0, 0.8, -0.4], [0, 0.42, -0.24], 0.03, IRON); tube(t, [0, 0.42, -0.24], [0, 0.36, 0.32], 0.03, IRON); tube(t, [0, 0.8, -0.4], [0, 0.72, 0.5], 0.028, IRON);
  t.soft(0.24, 0.3, 0.34, "#53575a", 0, 0.45, 0.02, 0, 0, 0, 0.2); for (let i = 0; i < 5; i++) t.box(0.2, 0.014, 0.22, STEEL, 0, 0.6 + i * 0.026, -0.08, 0.25); t.cyl(0.09, 0.09, 0.28, STEEL, 0, 0.42, 0.08, 0, 0, Math.PI / 2, 14);
  for (const s of [-1, 1]) { tube(t, [s * 0.1, 0.36, 0.3], [s * 0.1, 0.33, 0.725], 0.024, IRON); tube(t, [s * 0.1, 0.4, 0.62], [s * 0.12, 0.72, 0.5], 0.03, "#a8842c"); tube(t, [s * 0.12, 0.35, 0.02], [s * 0.26, 0.34, 0.02], 0.014, STEEL); tube(t, [s * 0.12, 0.44, 0.55], [s * 0.25, 0.42, 0.56], 0.013, STEEL); }
  tube(t, [0.13, 0.5, -0.18], [0.14, 0.27, 0.05], 0.026, STEEL); tube(t, [0.14, 0.27, 0.05], [0.17, 0.46, 0.95], 0.034, STEEL); t.box(0.1, 0.05, 0.03, "#8f2a20", 0, 0.78, 1.08); t.box(0.16, 0.1, 0.01, "#d8d4c4", 0, 0.62, 1.06, 0.3);
  // fork, headlight and bars turn together
  const h = new Geo();
  for (const s of [-1, 1]) { tube(h, [s * 0.085, 0.14, -0.02], [s * 0.085, -0.58, -0.28], 0.024, STEEL); tube(h, [s * 0.06, 0.14, 0], [s * 0.34, 0.2, 0.1], 0.013, IRON); tube(h, [s * 0.24, 0.18, 0.065], [s * 0.37, 0.205, 0.11], 0.019, RUB); tube(h, [s * 0.22, 0.2, 0.04], [s * 0.26, 0.38, 0.0], 0.006, IRON, 5); h.soft(0.1, 0.06, 0.015, IRON, s * 0.27, 0.41, 0, 0, 0, 0, 0.4); }
  h.cyl(0.09, 0.07, 0.12, IRON, 0, 0.05, -0.12, Math.PI / 2, 0, 0, 16); h.cyl(0.08, 0.08, 0.01, LAMP, 0, 0.05, -0.185, Math.PI / 2, 0, 0, 16); h.box(0.12, 0.05, 0.06, IRON, 0, 0.17, 0.0);
  const w = (z: number, steers: boolean) => ({ at: [0, 0.33, z] as P3, r: 0.33, w: steers ? 0.1 : 0.14, steers });
  return { paint: p, trim: t, wheels: [w(-0.725, true), w(0.725, false)], handle: { geo: h, at: [0, 0.88, -0.44], tilt: 0 } };
}
/** A wheel of radius and width 1, its axle along x. */
function wheel(spokes: boolean) {
  const g = new Geo();
  const pts = [[0.62, -0.5], [0.94, -0.5], [1, -0.32], [1, 0.32], [0.94, 0.5], [0.62, 0.5]].map(([a, b]) => new THREE.Vector2(a, b));
  g.add(new THREE.LatheGeometry(pts, 22), RUB, 0, 0, 0, 0, 0, Math.PI / 2);
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; g.box(0.9, 0.05, 0.13, "#121312", 0, Math.cos(a), Math.sin(a), a); }
  if (spokes) { for (let i = 0; i < 9; i++) g.box(0.12, 1.28, 0.03, STEEL, 0, 0, 0, (i / 9) * Math.PI); g.cyl(0.13, 0.13, 0.9, STEEL, 0, 0, 0, 0, 0, Math.PI / 2, 10); g.cyl(0.4, 0.4, 0.12, "#8b8f90", 0.32, 0, 0, 0, 0, Math.PI / 2, 18); }
  else { g.cyl(0.62, 0.62, 0.5, "#5c6061", 0, 0, 0, 0, 0, Math.PI / 2, 18); for (const s of [-1, 1]) { g.cyl(0.24, 0.3, 0.12, "#8b8f90", s * 0.3, 0, 0, 0, 0, Math.PI / 2, 12); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.cyl(0.075, 0.075, 0.02, RUB, s * 0.256, Math.cos(a) * 0.44, Math.sin(a) * 0.44, 0, 0, Math.PI / 2, 8); } } }
  return g.build();
}

const PAINTS: Record<VehicleKind, string[]> = { jeep: ["#5d6540", "#8a7b58", "#4a545c"], buggy: ["#b5672c", "#8c8a3f", "#6f7f86"], bike: ["#9c3527", "#3f5b6b", "#58603c"] };
const MAX = 24;
interface Kind { model: Model; paint: THREE.InstancedMesh; trim: THREE.InstancedMesh; handle: THREE.InstancedMesh }

/** Every vehicle of the match in a handful of draw calls, with what it leaves in the air and the noise it makes. */
export class VehicleView {
  readonly group = new THREE.Group();
  private kinds = {} as Record<VehicleKind, Kind>;
  private wheels: THREE.InstancedMesh[];
  private roll = new Map<string, number>(); private fume = new Map<string, number>(); private wrecked = new Map<string, number>();
  constructor(shadows: boolean) {
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.28, envMapIntensity: 1.1 }), trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.15 });
    const make = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const x = new THREE.InstancedMesh(g, m, n); x.count = 0; x.frustumCulled = false; x.castShadow = shadows; x.receiveShadow = true; x.setColorAt(0, white); this.group.add(x); return x; };
    const models = { jeep: jeep(), buggy: buggy(), bike: bike() };
    for (const k of VEHICLE_IDS) { const m = models[k]; this.kinds[k] = { model: m, paint: make(m.paint.build(), paint, MAX), trim: make(m.trim.build(), trim, MAX), handle: make(m.handle.geo.build(), trim, MAX) }; }
    this.wheels = [make(wheel(false), trim, MAX * 4), make(wheel(true), trim, MAX * 2)];
  }
  /** Where the driver's hands go, relative to the vehicle. */
  static grips(kind: VehicleKind): [P3, P3] { return kind === "jeep" ? [[-0.26, 1.12, -0.41], [-0.58, 1.12, -0.41]] : kind === "buggy" ? [[-0.22, 0.99, -0.25], [-0.5, 0.99, -0.25]] : [[0.3, 1.075, -0.35], [-0.3, 1.075, -0.35]]; }

  clear() { for (const m of this.group.children) (m as THREE.InstancedMesh).count = 0; this.roll.clear(); this.wrecked.clear(); }

  update(dt: number, k: number, cam: THREE.Vector3, fx: Effects, burn: number) {
    for (const m of this.group.children) (m as THREE.InstancedMesh).count = 0;
    const loud: { id: string; d: number; p: CarPose }[] = [], now = performance.now();
    for (const c of session.cars.values()) {
      const kind = this.kinds[c.net.kind]; if (!kind || kind.paint.count >= MAX) continue;
      const p = session.carPose(c, k), n = c.net, far = cam.distanceTo(v.set(p.x, p.y, p.z)), own = c.id === session.ride;
      if (far > 620) continue;
      const lean = n.kind === "bike" ? p.steer * Math.min(1, Math.abs(p.speed) / 14) * 0.9 + (n.s0 || n.wreck ? 0 : 0.17) : 0, hurt = 1 - n.hp / c.def.hp;
      base.compose(v.set(p.x, p.y + (n.wreck ? -0.1 : 0), p.z), q.setFromEuler(e.set(p.pitch, p.yaw, p.roll + lean + (n.wreck && n.kind === "bike" ? 1.25 : 0), "YXZ")), one);
      const i = kind.paint.count++; kind.trim.count = kind.handle.count = i + 1;
      col.set(PAINTS[n.kind][Number(c.id) % 3]).multiplyScalar(n.wreck ? 0.09 : 1 - hurt * 0.5); kind.paint.setMatrixAt(i, base); kind.paint.setColorAt(i, col);
      grey.setScalar(n.wreck ? 0.16 : 1 - hurt * 0.4); kind.trim.setMatrixAt(i, base); kind.trim.setColorAt(i, grey);
      const h = kind.model.handle; part.makeRotationFromEuler(e.set(h.tilt, 0, 0, "YXZ"));
      if (n.kind === "bike") part.makeRotationY(p.steer * 0.8); else part.multiply(turn.makeRotationZ(p.steer * 3.2));
      part.setPosition(...h.at).premultiply(base); kind.handle.setMatrixAt(i, part); kind.handle.setColorAt(i, grey);
      const spin = (this.roll.get(c.id) ?? 0) - p.speed * dt; this.roll.set(c.id, spin);
      if (far < 260) for (const w of kind.model.wheels) {
        const m = this.wheels[n.kind === "bike" ? 1 : 0], j = m.count++;
        part.makeRotationFromEuler(e.set(0, w.steers ? p.steer : 0, 0)).multiply(turn.makeRotationX(spin / w.r)).scale(v.set(w.w, w.r, w.r)).setPosition(w.at[0], w.at[1] - (n.wreck ? 0.06 : 0), w.at[2]);
        m.setMatrixAt(j, part.premultiply(base)); m.setColorAt(j, grey);
      }
      // smoke, flames, dust
      if (n.wreck && !this.wrecked.has(c.id)) this.wrecked.set(c.id, now);
      const age = n.wreck ? (now - this.wrecked.get(c.id)!) / 1000 : 0, sick = n.wreck ? age < 45 : hurt > 0.5;
      const wait = (this.fume.get(c.id) ?? 0) - dt; let next = wait;
      if (wait <= 0 && far < 320) {
        const s = Math.sin(p.yaw), o = Math.cos(p.yaw), nose = n.kind === "buggy" ? -1.1 : n.kind === "bike" ? 0 : 1.4;
        next = 0.12;
        if (sick) fx.fumes(p.x - s * nose, p.y + 1.05, p.z - o * nose, n.wreck ? 1 - age / 60 : hurt, n.wreck ? age < 22 : n.hp < c.def.hp * burn);
        if (Math.abs(p.speed) > 7 && far < 130 && p.y - session.world.map.height(p.x, p.z) < 0.12) fx.dust(p.x + s * 1.3, p.y, p.z + o * 1.3, 2);
      }
      this.fume.set(c.id, next);
      if (n.s0 && !n.wreck && n.fuel > 0 && far < 400) loud.push({ id: c.id, d: own ? 0 : far, p });
    }
    for (const m of this.group.children as THREE.InstancedMesh[]) if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
    loud.sort((a, b) => a.d - b.d).slice(0, 3).forEach(({ id, p }) => { const c = session.cars.get(id)!; sfx.motor(id, [p.x, p.y + 0.6, p.z], Math.min(1, Math.abs(p.speed) / c.def.top), c.net.kind === "bike", id === session.ride ? 0.09 : 0.36 * Math.min(1, (400 - Math.hypot(p.x - cam.x, p.z - cam.z)) / 120)); });
    sfx.motorsDone();
  }
}
const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), base = new THREE.Matrix4(), part = new THREE.Matrix4(), turn = new THREE.Matrix4(), col = new THREE.Color(), grey = new THREE.Color(), white = new THREE.Color(1, 1, 1);
