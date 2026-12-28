import * as THREE from "three";
import { LAMP_REACH as REACH, lampsOf, type GameMap, type Lamp, type World } from "@dropzone/shared";
import { daylight } from "./day";

/** Light of a bulb. */
export const WARM = new THREE.Color(1, 0.66, 0.34);
/** Street lamps are stronger than a bulb in a room: they light walls, and the ground around them, this far. */
const STREET_REACH = 14, STREET_POOL = 18, CELL = STREET_REACH;
export interface Lamps {
  list: Lamp[];
  /** Up to two lamps that light a surface with these corners (0 is none), by number from 1. */
  pick(v: number[][], nx: number, ny: number, nz: number): [number, number];
  near(x: number, z: number): Lamp[];
  /** lamps that were shot out, by number from 0 */
  out: Set<number>;
  /** Breaks a lamp, or puts it back up. */
  set(i: number, broken: boolean): void;
  /** Sends the changed ground light to the graphics card, however many lamps went at once. */
  flush(): void;
  /** places of the lamps, for shaders */
  tex: THREE.DataTexture;
  /** a soft pool of light on the ground around street lamps and houses, over the span of the map */
  pool: THREE.DataTexture;
}

/** The lamps of a map with everything drawing needs to know about their light. */
export function hangLamps(map: GameMap, world: World): Lamps {
  const list = lampsOf(map, world), out = new Set<number>(), cells = new Map<string, number[]>(), key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  list.forEach((l, i) => { const k = key(l.x, l.z), c = cells.get(k); if (c) c.push(i + 1); else cells.set(k, [i + 1]); });
  const around = (x: number, z: number) => { const out: number[] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(cells.get(key(x + i * CELL, z + j * CELL)) ?? [])); return out; };
  const open = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, short = 0.05) => { const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz) || 1; return world.raycast(ax, ay, az, dx / d, dy / d, dz / d, d, false) >= d - short; };

  // The last number says when a lamp goes on, and by its size whether it stands in a street.
  const mark = (l: Lamp) => l.at + (l.street ? 21 : 1);
  const n = list.length + 1, data = new Float32Array(n * 4);
  list.forEach((l, i) => data.set([l.x, l.y, l.z, mark(l)], (i + 1) * 4));
  const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;

  const N = 1024, { span, half } = map.grid, ground = new Uint8Array(N * N), k = N / span;
  /** Adds the light of one lamp to the ground, only inside the given square when there is one. */
  const shine = (l: Lamp, x0 = 0, z0 = 0, x1 = N - 1, z1 = N - 1) => {
    const r = l.street ? STREET_POOL : 9, top = l.street ? 1 : 0.16, cx = (l.x + half) * k, cz = (l.z + half) * k, R = Math.ceil(r * k);
    if (l.y - map.height(l.x, l.z) > 8) return;
    for (let j = Math.max(z0, Math.floor(cz) - R); j <= Math.min(z1, cz + R); j++) for (let i = Math.max(x0, Math.floor(cx) - R); i <= Math.min(x1, cx + R); i++) {
      const f = 1 - Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / (r * k);
      if (f > 0) ground[j * N + i] = Math.max(ground[j * N + i], 255 * top * f * f * (3 - 2 * f));
    }
  };
  for (const l of list) shine(l);
  let stale = false;
  const pool = new THREE.DataTexture(ground, N, N, THREE.RedFormat, THREE.UnsignedByteType); pool.minFilter = pool.magFilter = THREE.LinearFilter; pool.needsUpdate = true;

  return {
    list, tex, pool, out,
    near: (x, z) => around(x, z).filter((i) => !out.has(i - 1)).map((i) => list[i - 1]),
    set(i, broken) {
      const l = list[i]; if (!l || out.has(i) === broken) return;
      if (broken) out.add(i); else out.delete(i);
      // A lamp that waits for a dusk darker than any never goes on.
      data[(i + 1) * 4 + 3] = broken ? 9 : mark(l); tex.needsUpdate = true; stale = true;
      const r = Math.ceil(STREET_POOL * k) + 1, x0 = Math.max(0, Math.floor((l.x + half) * k) - r), z0 = Math.max(0, Math.floor((l.z + half) * k) - r), x1 = Math.min(N - 1, x0 + 2 * r), z1 = Math.min(N - 1, z0 + 2 * r);
      for (let j = z0; j <= z1; j++) ground.fill(0, j * N + x0, j * N + x1 + 1);
      list.forEach((q, n) => { if (!out.has(n) && Math.hypot(q.x - l.x, q.z - l.z) < 56) shine(q, x0, z0, x1, z1); });
    },
    flush() { if (stale) { stale = false; pool.needsUpdate = true; } },
    pick(v, nx, ny, nz) {
      let a = 0, b = 0, da = 1e9, db = 1e9;
      const o = v[0], p = v[1], q = v[v.length - 1], ex = p[0] - o[0], ey = p[1] - o[1], ez = p[2] - o[2], fx = q[0] - o[0], fy = q[1] - o[1], fz = q[2] - o[2], el = ex * ex + ey * ey + ez * ez || 1, fl = fx * fx + fy * fy + fz * fz || 1;
      const seen = new Set<number>();
      for (const [s, t] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]) {
        for (const i of around(o[0] + ex * s + fx * t, o[2] + ez * s + fz * t)) {
          if (seen.has(i)) continue; seen.add(i);
          const l = list[i - 1], wx = l.x - o[0], wy = l.y - o[1], wz = l.z - o[2], h = wx * nx + wy * ny + wz * nz;
          const far = l.street ? STREET_REACH : REACH;
          if (h < 0.04 || h > far) continue;
          // The point of the surface closest to the lamp, a little inside its edge.
          const c = Math.min(0.97, Math.max(0.03, (wx * ex + wy * ey + wz * ez) / el)), d = Math.min(0.97, Math.max(0.03, (wx * fx + wy * fy + wz * fz) / fl));
          const x = o[0] + ex * c + fx * d + nx * 0.03, y = o[1] + ey * c + fy * d + ny * 0.03, z = o[2] + ez * c + fz * d + nz * 0.03, r = Math.hypot(l.x - x, l.y - y, l.z - z);
          if (r > far || r >= db || !open(x, y, z, l.x, l.y, l.z)) continue;
          if (r < da) { b = a; db = da; a = i; da = r; } else { b = i; db = r; }
        }
        if (el < 16 && fl < 16) break; // a small surface has no far corners
      }
      return [a, b];
    },
  };
}

// Every material is compiled for all lights of the night, and most of the time most of them are off or out of reach. Without this
// each pixel would work out the full shine of every one of them anyway, in broad daylight too.
for (const kind of ["point", "spot"]) {
  const from = `${kind}Light = ${kind}Lights[ i ];`, shine = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
  const all = THREE.ShaderChunk.lights_fragment_begin, a = all.indexOf(from), b = all.indexOf(shine, a);
  if (a < 0 || b < 0) continue; // another version of three: slower, but right
  THREE.ShaderChunk.lights_fragment_begin = `${all.slice(0, a)}${from}\n\t\tif ( dot( ${kind}Light.color, vec3( 1.0 ) ) > 0.0 ) {${all.slice(a + from.length, b)}if ( directLight.visible ) ${shine}\n\t\t}${all.slice(b + shine.length)}`;
}

/** The bulbs only light what moves. Walls, ground and plants have their own, cheaper light from them. */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace("#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )", "#if 0");
/** The one light that reaches far across the land: a flare, or the crate of the night. `at.w` is its strength, and nothing is worked out while that is 0. */
export const beacon = { at: { value: new THREE.Vector4() }, tone: { value: new THREE.Color() }, reach: { value: 1 } };
const FAR_LIGHT = `
  if (uBeacon.w > 0.0) {
    vec3 bv = (viewMatrix*vec4(uBeacon.xyz, 1.0)).xyz + vViewPosition; float br = length(bv), bq = br/uBeaconR;
    if (bq < 1.0) reflectedLight.directDiffuse += diffuseColor.rgb*uBeaconC*uBeacon.w*max(0.0, 0.12 + 0.88*dot(normal, bv)/max(br, 0.01))*pow(1.0 - bq*bq*bq*bq, 2.0)/(1.0 + 0.11*br);
  }`;
export const noBulbs = (s: { fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) => {
  s.uniforms.uBeacon = beacon.at; s.uniforms.uBeaconC = beacon.tone; s.uniforms.uBeaconR = beacon.reach;
  s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec4 uBeacon; uniform vec3 uBeaconC; uniform float uBeaconR;").replace("#include <lights_fragment_begin>", LIGHTS + FAR_LIGHT);
};

type Shader = Parameters<THREE.Material["onBeforeCompile"]>[0];
/** Lamp light on walls and furniture: each surface knows its lamps, so nothing shines through a wall. */
export function lampLight(s: Shader, lamps: Lamps) {
  s.uniforms.tLamp = { value: lamps.tex }; s.uniforms.uLamps = daylight.lamps; s.uniforms.uWarm = { value: WARM };
  s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
      attribute vec2 aLamp; uniform highp sampler2D tLamp; uniform float uLamps; varying vec4 vLa, vLb;
      vec4 lampAt(float i){ if (i < 0.5 || uLamps <= 0.0) return vec4(0.0); vec4 l = texelFetch(tLamp, ivec2(int(i+0.5), 0), 0); float st = step(15.0, l.w), a = (l.w - 1.0 - 20.0*st)*0.9; return vec4((viewMatrix*vec4(l.xyz,1.0)).xyz, smoothstep(a, a+0.1, uLamps)*(1.0 - 2.0*st)); }`)
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLa = lampAt(aLamp.x); vLb = lampAt(aLamp.y);");
  s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      uniform vec3 uWarm; uniform float uLamps; varying vec4 vLa, vLb;
      float bulb(vec4 l, vec3 n){ vec3 d = l.xyz + vViewPosition; float r = length(d), c = dot(n, d)/max(r, 0.01); float edge = smoothstep(0.0, 0.12, c)*(0.25 + 0.75*c);
        return l.w < 0.0 ? -l.w*edge*smoothstep(${STREET_REACH.toFixed(1)}, 5.0, r)*4.0/(1.5 + 0.055*r*r) : l.w*edge*smoothstep(${(REACH + 2).toFixed(1)}, 4.0, r)/(0.55 + 0.11*r*r); }`)
    .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nif (uLamps > 0.0 && abs(vLa.w) + abs(vLb.w) > 0.0) reflectedLight.directDiffuse += diffuseColor.rgb*uWarm*(bulb(vLa, nonPerturbedNormal) + bulb(vLb, nonPerturbedNormal))*2.1;");
}
