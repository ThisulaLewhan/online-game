import * as THREE from "three";
import { DOOR, type GameMap } from "@dropzone/shared";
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

/** All doors of a map in one draw call. Only the ones that are moving cost anything. */
export function makeDoors(map: GameMap) {
  const n = map.doors.length, mesh = new THREE.InstancedMesh(leaf(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), Math.max(1, n));
  mesh.count = n; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const open = new Float32Array(n), goal = new Uint8Array(n), busy = new Set<number>(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const place = (i: number) => {
    const d = map.doors[i], c = Math.cos(d.yaw), k = Math.sin(d.yaw);
    p.set(d.x - (d.w / 2) * c, d.y, d.z + (d.w / 2) * k);
    s.set(d.w, d.h, 1).multiplyScalar(goal[i] === DOOR.GONE ? 0 : 1);
    mesh.setMatrixAt(i, M.compose(p, q.setFromAxisAngle(Y, d.yaw + d.swing * open[i] * 1.5), s));
    mesh.instanceMatrix.needsUpdate = true;
  };
  for (let i = 0; i < n; i++) { mesh.setColorAt(i, new THREE.Color(map.doors[i].tint).lerp(new THREE.Color("#ffffff"), 0.25)); place(i); }
  return {
    mesh,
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
