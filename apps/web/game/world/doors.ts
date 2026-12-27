import * as THREE from "three";
import { DOOR, DOOR_SWING, type GameMap } from "@dropzone/shared";
import { Geo } from "./geo";

/** One door leaf, a metre square with its hinge at x = 0. Every door is an instance of it, scaled to its frame. */
function leaf() {
  const g = new Geo(), wood = "#b5a184", dark = "#8f7b60";
  for (let i = 0; i < 5; i++) g.box(0.192, 1, 0.034, i % 2 ? "#ad9878" : wood, 0.1 + i * 0.2, 0.5, 0);
  for (const y of [0.09, 0.5, 0.91]) for (const z of [-1, 1]) g.box(0.98, 0.075, 0.018, dark, 0.5, y, z * 0.024);
  for (const y of [0.2, 0.8]) g.box(0.16, 0.022, 0.056, "#3a3b3a", 0.08, y, 0);
  for (const z of [-1, 1]) { g.box(0.05, 0.07, 0.012, "#4a4b49", 0.92, 0.49, z * 0.038); g.box(0.12, 0.012, 0.014, "#c2bca9", 0.885, 0.495, z * 0.066); g.box(0.016, 0.012, 0.04, "#c2bca9", 0.94, 0.495, z * 0.05); }
  return g.build();
}

/** All doors of a map in two draw calls: carved ones close by, plain boards further away. Only moving ones cost anything. */
export function makeDoors(map: GameMap) {
  const n = map.doors.length, group = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const board = new Geo(); board.box(1, 1, 0.05, "#aa9679", 0.5, 0.5, 0);
  const sets = [leaf(), board.build()].map((g) => {
    const m = new THREE.InstancedMesh(g, mat, Math.max(1, n));
    m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3); group.add(m);
    return m;
  });
  const open = new Float32Array(n), goal = new Uint8Array(n), busy = new Set<number>(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const M = map.doors.map(() => new THREE.Matrix4()), tint = map.doors.map((d) => new THREE.Color(d.tint).lerp(new THREE.Color("#ffffff"), 0.25)), spot = map.doors.map(() => ({ set: 0, i: -1 }));
  const place = (i: number) => {
    const d = map.doors[i], c = Math.cos(d.yaw), k = Math.sin(d.yaw), at = spot[i];
    p.set(d.x - (d.w / 2) * c, d.y, d.z + (d.w / 2) * k);
    s.set(d.w, d.h, 1).multiplyScalar(goal[i] === DOOR.GONE ? 0 : 1);
    M[i].compose(p, q.setFromAxisAngle(Y, d.yaw + d.swing * open[i] * DOOR_SWING), s);
    if (at.i >= 0) { sets[at.set].setMatrixAt(at.i, M[i]); sets[at.set].instanceMatrix.needsUpdate = true; }
  };
  for (let i = 0; i < n; i++) place(i);
  let lx = Infinity, lz = 0, last = 1;
  const near = (at: THREE.Vector3, zoom: number, range: number) => {
    zoom = Math.min(6, Math.round(zoom));
    if (zoom === last && Math.hypot(at.x - lx, at.z - lz) < 5) return;
    lx = at.x; lz = at.z; last = zoom;
    for (const m of sets) m.count = 0;
    map.doors.forEach((d, i) => { const k = Math.hypot(d.x - lx, d.z - lz) < range * zoom ? 0 : 1, m = sets[k], j = m.count++; spot[i].set = k; spot[i].i = j; m.setMatrixAt(j, M[i]); m.setColorAt(j, tint[i]); });
    for (const m of sets) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true; }
  };
  near(new THREE.Vector3(), 1, 0);
  return {
    group, near,
    /** `at once` skips the swing, for doors that were already open when this player arrived */
    set(i: number, state: number, atOnce: boolean) { goal[i] = state; if (atOnce || state === DOOR.GONE) { open[i] = state === DOOR.OPEN ? 1 : 0; place(i); } else busy.add(i); },
    update(dt: number) {
      for (const i of busy) {
        const to = goal[i] === DOOR.OPEN ? 1 : 0, d = to - open[i];
        open[i] = Math.abs(d) < 0.01 ? to : open[i] + d * Math.min(1, dt * 9);
        if (open[i] === to) busy.delete(i);
        place(i);
      }
    },
  };
}
