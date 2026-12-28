import * as THREE from "three";
import type { GameMap, World } from "@dropzone/shared";
import { daylight } from "./day";

/** Light of a bulb. */
export const WARM = new THREE.Color(1, 0.66, 0.34);
/** Metres a lamp in a room reaches. */
const REACH = 9;

export interface Lamp { x: number; y: number; z: number; /** when it goes on in the dusk, 0..1: not every house at the same moment */ at: number; street: boolean }
export interface Lamps {
  list: Lamp[];
  /** Up to two lamps that light a surface with these corners (0 is none), by number from 1. */
  pick(v: number[][], nx: number, ny: number, nz: number): [number, number];
  near(x: number, z: number): Lamp[];
  /** places of the lamps, for shaders */
  tex: THREE.DataTexture;
  /** a soft pool of light on the ground around street lamps and houses, over the span of the map */
  pool: THREE.DataTexture;
}

const hash = (x: number, z: number) => { const v = Math.sin(Math.floor(x / 18) * 12.9898 + Math.floor(z / 18) * 78.233) * 43758.5453; return v - Math.floor(v); };

/** Hangs a lamp in every room something lies in, found by feeling for the walls and the ceiling around it. */
export function hangLamps(map: GameMap, world: World): Lamps {
  const list: Lamp[] = [], cells = new Map<string, number[]>(), key = (x: number, z: number) => `${Math.floor(x / REACH)},${Math.floor(z / REACH)}`;
  const add = (l: Lamp) => { const k = key(l.x, l.z), c = cells.get(k); list.push(l); if (c) c.push(list.length); else cells.set(k, [list.length]); };
  const around = (x: number, z: number) => { const out: number[] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(cells.get(key(x + i * REACH, z + j * REACH)) ?? [])); return out; };
  const open = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, short = 0.05) => { const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz) || 1; return world.raycast(ax, ay, az, dx / d, dy / d, dz / d, d, false) >= d - short; };
  for (const s of map.lootSpots) {
    const y = s.y + 1.1, up = world.raycast(s.x, y, s.z, 0, 1, 0, 6, false);
    if (up > 5.5) continue;
    if (around(s.x, s.z).some((n) => { const l = list[n - 1]; return Math.hypot(l.x - s.x, l.z - s.z) < 5.5 && l.y > s.y && l.y - s.y < 5 && open(s.x, y, s.z, l.x, l.y, l.z); })) continue;
    // Into the middle of the room, along the walls of the house.
    let x = s.x, z = s.z;
    const yaw = map.boxes.reduce((a, b) => { if (b.hy < 0.9 || !b.solid) return a; const d = (b.x - s.x) ** 2 + (b.z - s.z) ** 2; return d < a.d ? { d, yaw: b.yaw } : a; }, { d: 1e9, yaw: 0 }).yaw;
    for (const a of [yaw, yaw + Math.PI / 2]) { const dx = Math.cos(a), dz = -Math.sin(a), f = Math.min(5, world.raycast(x, y, z, dx, 0, dz, 5, false)), b = Math.min(5, world.raycast(x, y, z, -dx, 0, -dz, 5, false)); x += dx * (f - b) / 2; z += dz * (f - b) / 2; }
    let roof = world.raycast(x, y, z, 0, 1, 0, 6, false);
    if (roof > 5.5) { x = s.x; z = s.z; roof = up; }
    add({ x, y: y + Math.min(roof - 0.28, 2.6), z, at: hash(x, z), street: false });
  }
  for (const p of map.props) if (p.kind === "lamp") add({ x: p.x + 1.15 * Math.cos(p.yaw), y: p.y + 5.5, z: p.z - 1.15 * Math.sin(p.yaw), at: hash(p.x, p.z), street: true });

  const n = list.length + 1, data = new Float32Array(n * 4);
  list.forEach((l, i) => data.set([l.x, l.y, l.z, l.at + 1], (i + 1) * 4));
  const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;

  const N = 1024, { span, half } = map.grid, ground = new Uint8Array(N * N), k = N / span;
  for (const l of list) {
    const r = l.street ? 12 : 9, top = l.street ? 1 : 0.3, cx = (l.x + half) * k, cz = (l.z + half) * k, R = Math.ceil(r * k);
    if (l.y - map.height(l.x, l.z) > 8) continue;
    for (let j = Math.max(0, Math.floor(cz) - R); j <= Math.min(N - 1, cz + R); j++) for (let i = Math.max(0, Math.floor(cx) - R); i <= Math.min(N - 1, cx + R); i++) {
      const f = 1 - Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / (r * k);
      if (f > 0) ground[j * N + i] = Math.max(ground[j * N + i], 255 * top * f * f * (3 - 2 * f));
    }
  }
  const pool = new THREE.DataTexture(ground, N, N, THREE.RedFormat, THREE.UnsignedByteType); pool.minFilter = pool.magFilter = THREE.LinearFilter; pool.needsUpdate = true;

  return {
    list, tex, pool,
    near: (x, z) => around(x, z).map((i) => list[i - 1]),
    pick(v, nx, ny, nz) {
      let a = 0, b = 0, da = 1e9, db = 1e9;
      const o = v[0], p = v[1], q = v[v.length - 1], ex = p[0] - o[0], ey = p[1] - o[1], ez = p[2] - o[2], fx = q[0] - o[0], fy = q[1] - o[1], fz = q[2] - o[2], el = ex * ex + ey * ey + ez * ez || 1, fl = fx * fx + fy * fy + fz * fz || 1;
      const seen = new Set<number>();
      for (const [s, t] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]) {
        for (const i of around(o[0] + ex * s + fx * t, o[2] + ez * s + fz * t)) {
          if (seen.has(i)) continue; seen.add(i);
          const l = list[i - 1], wx = l.x - o[0], wy = l.y - o[1], wz = l.z - o[2], h = wx * nx + wy * ny + wz * nz;
          if (h < 0.04 || h > REACH) continue;
          // The point of the surface closest to the lamp, a little inside its edge.
          const c = Math.min(0.97, Math.max(0.03, (wx * ex + wy * ey + wz * ez) / el)), d = Math.min(0.97, Math.max(0.03, (wx * fx + wy * fy + wz * fz) / fl));
          const x = o[0] + ex * c + fx * d + nx * 0.03, y = o[1] + ey * c + fy * d + ny * 0.03, z = o[2] + ez * c + fz * d + nz * 0.03, r = Math.hypot(l.x - x, l.y - y, l.z - z);
          if (r > REACH || r >= db || !open(x, y, z, l.x, l.y, l.z)) continue;
          if (r < da) { b = a; db = da; a = i; da = r; } else { b = i; db = r; }
        }
        if (el < 16 && fl < 16) break; // a small surface has no far corners
      }
      return [a, b];
    },
  };
}

/** The bulbs only light what moves. Walls, ground and plants have their own, cheaper light from them. */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace("#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )", "#if 0");
export const noBulbs = (s: { fragmentShader: string }) => { s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_begin>", LIGHTS); };

type Shader = Parameters<THREE.Material["onBeforeCompile"]>[0];
/** Lamp light on walls and furniture: each surface knows its lamps, so nothing shines through a wall. */
export function lampLight(s: Shader, lamps: Lamps) {
  s.uniforms.tLamp = { value: lamps.tex }; s.uniforms.uLamps = daylight.lamps; s.uniforms.uWarm = { value: WARM };
  s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
      attribute vec2 aLamp; uniform highp sampler2D tLamp; uniform float uLamps; varying vec4 vLa, vLb;
      vec4 lampAt(float i){ if (i < 0.5 || uLamps <= 0.0) return vec4(0.0); vec4 l = texelFetch(tLamp, ivec2(int(i+0.5), 0), 0); return vec4((viewMatrix*vec4(l.xyz,1.0)).xyz, smoothstep((l.w-1.0)*0.9, (l.w-1.0)*0.9+0.1, uLamps)); }`)
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLa = lampAt(aLamp.x); vLb = lampAt(aLamp.y);");
  s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      uniform vec3 uWarm; varying vec4 vLa, vLb;
      float bulb(vec4 l, vec3 n){ vec3 d = l.xyz + vViewPosition; float r = length(d), c = dot(n, d)/max(r, 0.01); return l.w*smoothstep(0.0, 0.12, c)*(0.25 + 0.75*c)*smoothstep(${(REACH + 2).toFixed(1)}, 4.0, r)/(0.55 + 0.11*r*r); }`)
    .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nif (vLa.w + vLb.w > 0.0) reflectedLight.directDiffuse += diffuseColor.rgb*uWarm*(bulb(vLa, nonPerturbedNormal) + bulb(vLb, nonPerturbedNormal))*2.1;");
}
