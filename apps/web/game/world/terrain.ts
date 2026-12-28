import * as THREE from "three";
import { type GameMap } from "@dropzone/shared";
import type { QualitySpec } from "@/stores/settings";
import { daylight } from "./day";
import { time as grassTime } from "./env";
import { WARM, noBulbs, type Lamps } from "./lamps";
import { letGo } from "./geo";
import { TERRAIN_LAYERS, noiseGLSL, type Textures } from "./textures";
import { type Theme } from "./themes";
import { Wedge } from "./wedge";

/** The safe zone drawn on the ground: middle, radius and whether it is on. Where the next one goes is only shown on the maps. */
export const zoneRing = { now: { value: new THREE.Vector4() } };

export function makeTerrain(map: GameMap, tex: Textures, mask: THREE.Texture, q: QualitySpec, theme: Theme, lamps: Lamps | null = null) {
  const { n: N, cell: CELL, half: MAP_HALF, span } = map.grid, CHUNKS = { S: 8, L: 10, XL: 14, A: 8 }[map.size], H = map.heights, group = new THREE.Group();
  const at = (x: number, z: number) => H[Math.min(N - 1, Math.max(0, z)) * N + Math.min(N - 1, Math.max(0, x))];
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.tD = { value: tex.terrainD }; if (q.terrainNormals) s.uniforms.tN = { value: tex.terrainN }; s.uniforms.tMask = { value: mask };
    s.uniforms.uZone = zoneRing.now;
    if (lamps) { s.uniforms.tPool = { value: lamps.pool }; s.uniforms.uLamps = daylight.lamps; s.uniforms.uWarm = { value: WARM }; }
    const t = theme.tints, v3 = (c: number[]) => ({ value: new THREE.Vector3(...c) });
    Object.assign(s.uniforms, { uGround: v3(t.ground), uUnder: v3(t.under), uDirt: v3(t.dirt), uRoad: v3(t.road), uRock: v3(t.rock), uLayers: { value: new THREE.Vector2(theme.ground, theme.under) }, uMoss: { value: theme.moss }, uLevels: { value: new THREE.Vector4(theme.beach, theme.snow, theme.paved, theme.dry) } });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aForest; varying vec3 vWp; varying vec3 vWn; varying vec2 vFor;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = position; vWn = normal; vFor = aForest;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray tD; ${q.terrainNormals ? "uniform sampler2DArray tN;" : ""} uniform sampler2D tMask; ${lamps ? "uniform sampler2D tPool; uniform float uLamps; uniform vec3 uWarm;" : ""}
        uniform vec3 uGround, uUnder, uDirt, uRoad, uRock; uniform vec2 uLayers; uniform vec4 uLevels, uZone; uniform float uMoss;
        varying vec3 vWp; varying vec3 vWn; varying vec2 vFor;
        ${noiseGLSL}
        vec3 gCol; vec3 gNrm; float gShade; float gRough;
        void layer(float w, float idx, float scale, vec3 tint, inout vec3 col, inout vec3 nrm, vec2 dx, vec2 dy){
          if (w < 0.004) return;
          vec2 uv = vWp.xz*scale;
          col += w*tint*textureGrad(tD, vec3(uv, idx), dx*scale, dy*scale).rgb;
          ${q.terrainNormals ? "nrm += w*(textureGrad(tN, vec3(uv, idx), dx*scale, dy*scale).xyz*2.0-1.0);" : "nrm += w*vec3(0.0,0.0,1.0);"}
        }`)
      .replace("#include <map_fragment>", `
        vec2 dx = dFdx(vWp.xz), dy = dFdy(vWp.xz);
        vec3 mk = texture2D(tMask, vWp.xz/${span.toFixed(1)}+0.5).rgb;
        float n1 = vnoise(vWp.xz*0.05), n2 = vnoise(vWp.xz*0.31), n3 = vnoise(vWp.xz*1.7);
        float slope = 1.0 - normalize(vWn).y;
        float jag = (n2-0.5)*0.35 + (n3-0.5)*0.25;
        float road = smoothstep(0.38,0.62, mk.r + jag*0.7);
        float sand = smoothstep(uLevels.x,uLevels.x-1.2, vWp.y + (n2-0.5)*1.6);
        float rock = smoothstep(0.13,0.23, slope + jag*0.10)*(1.0-road);
        float dirt = max(road, smoothstep(0.55,0.95, vFor.y + jag*1.1)*0.75);
        float forest = smoothstep(0.35,0.75, vFor.x + jag);
        float rem = 1.0;
        float wR = rock; rem -= wR;
        float wD = rem*dirt; rem -= wD;
        float wS = rem*sand; rem -= wS;
        float wF = rem*forest; rem -= wF;
        vec3 col = vec3(0.0), nn = vec3(0.0);
        // a second, much larger scale takes over with distance so the tiling never lines up into a grid
        float far = smoothstep(14.0, 75.0, distance(cameraPosition, vWp));
        vec3 gt = uGround*mix(1.05,uLayers.x > 3.5 ? 1.3 : 1.7,n1);
        layer(rem*(1.0-far*0.8), uLayers.x, 0.31, gt, col, nn, dx, dy);
        layer(rem*far*0.8, uLayers.x, 0.043, gt*1.05, col, nn, dx, dy);
        layer(wF, uLayers.y, 0.27, uUnder, col, nn, dx, dy);
        vec3 dc = vec3(0.0);
        layer(wD, 2.0, 0.22, mix(uDirt,uRoad,road), dc, nn, dx, dy);
        dc = mix(dc, vec3(dot(dc, vec3(0.4,0.4,0.2)))*vec3(1.05,1.04,1.0)*mix(1.5,1.1,road), uLevels.z);
        col += dc;
        vec3 rc = vec3(0.0);
        layer(wR*(1.0-far*0.75), 3.0, 0.13, uRock, rc, nn, dx, dy);
        layer(wR*far*0.75, 3.0, 0.027, uRock, rc, nn, dx, dy);
        col += mix(vec3(dot(rc, vec3(0.45,0.4,0.15)))*uRock*1.05, rc, uMoss);
        layer(wS, 4.0, 0.24, vec3(1.45,1.32,1.08), col, nn, dx, dy);
        // dry patches break up the grass at a distance
        col = mix(col, col*vec3(1.42,1.16,0.80), rem*smoothstep(0.5,0.85,vnoise(vWp.xz*0.021+9.0))*uLevels.w);
        // wheel ruts
        col *= 1.0 - road*0.16*smoothstep(0.75,0.98,mk.r)*n3;
        col *= mix(0.82,1.14,n2*0.6+n1*0.4);
        float snow = smoothstep(uLevels.y-7.0, uLevels.y+5.0, vWp.y + jag*9.0)*smoothstep(0.26,0.12,slope+jag*0.05)*(1.0-road*0.7)*(1.0-0.45*smoothstep(0.5,0.9,vFor.y));
        col = mix(col, vec3(0.80,0.85,0.92)*mix(0.9,1.06,n3), snow); nn = mix(nn, vec3(0.0,0.0,1.0), snow*0.8);
        float wet = smoothstep(0.9,0.1,vWp.y);
        col *= 1.0-0.5*wet;
        gShade = 1.0 - min(mk.g,1.0)*0.62;
        diffuseColor.rgb = col*mix(1.0,gShade,0.75);
        gNrm = nn; gRough = mix(mix(0.97,0.7,snow),0.35,wet);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = gRough;")
      .replace("#include <normal_fragment_maps>", `
        vec3 wn = normalize(normalize(vWn) + vec3(gNrm.x, 0.0, -gNrm.y)*0.9);
        normal = normalize((viewMatrix*vec4(wn,0.0)).xyz);`)
      .replace("#include <emissivemap_fragment>", `
        if (uZone.w > 0.5) {
          float e = distance(vWp.xz, uZone.xy) - uZone.z, w = 0.35 + 0.006*distance(cameraPosition, vWp);
          totalEmissiveRadiance += vec3(0.05,0.42,1.5)*(smoothstep(w+0.5, w, abs(e)) + 0.35*smoothstep(7.0,0.0,abs(e)));
          if (e > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(0.55,0.78,1.35) + vec3(0.0,0.006,0.03), 0.75);
        }`)
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= gShade; reflectedLight.indirectSpecular *= gShade*gShade;");
    if (lamps) s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        if (uLamps > 0.0) reflectedLight.directDiffuse += diffuseColor.rgb*uWarm*texture2D(tPool, vWp.xz/${span.toFixed(1)}+0.5).r*uLamps*1.3;`);
    noBulbs(s);
  };
  mat.customProgramCacheKey = () => `terrain-${!!lamps}-${q.terrainNormals}-${TERRAIN_LAYERS.length}-${span}`;

  const n = (N - 1) / CHUNKS;
  // Every piece is the same net of triangles, so they share one list. Its diagonal matches sampleGrid() in the shared map code.
  const idx: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const net = new THREE.BufferAttribute((n + 1) ** 2 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1);
  for (let cz = 0; cz < CHUNKS; cz++) for (let cx = 0; cx < CHUNKS; cx++) {
    const v = n + 1, pos = new Float32Array(v * v * 3), nor = new Float32Array(v * v * 3), fo = new Float32Array(v * v * 2);
    let high = -99, swims = false;
    for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) {
      const gx = cx * n + i, gz = cz * n + j, k = j * v + i, y = at(gx, gz);
      high = Math.max(high, y); swims ||= Math.hypot(gx * CELL - MAP_HALF, gz * CELL - MAP_HALF) < map.radius + 30;
      pos.set([gx * CELL - MAP_HALF, y, gz * CELL - MAP_HALF], k * 3);
      const dx = (at(gx + 1, gz) - at(gx - 1, gz)) / (2 * CELL), dz = (at(gx, gz + 1) - at(gx, gz - 1)) / (2 * CELL), l = Math.hypot(dx, 1, dz);
      nor.set([-dx / l, 1 / l, -dz / l], k * 3);
      fo.set([map.forest[gz * N + gx], map.pad[gz * N + gx]], k * 2);
    }
    if (high < -8 && !swims) continue; // nobody gets to see the open sea bed
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("aForest", new THREE.BufferAttribute(fo, 2));
    g.setIndex(net); letGo(g);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true; m.matrixAutoUpdate = false;
    // After the buildings and rocks, so that ground hidden behind them costs nothing.
    m.renderOrder = 0.4;
    group.add(m);
  }
  return group;
}

/** Real blades around the camera. Instances wrap as the camera moves, so the field is endless but cheap. */
export function makeGrass({ span, n: N, cell }: GameMap["grid"], heightTex: THREE.Texture, mask: THREE.Texture, count: number, range: number, theme: Theme, lamps: Lamps | null = null) {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [], tip: number[] = [];
  let seed = 11;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let b = 0; b < 8; b++) {
    const a = r() * 6.283, x = (r() - 0.5) * 0.42, z = (r() - 0.5) * 0.42, h = 0.2 + r() * 0.26, w = 0.013 + r() * 0.009, lx = (r() - 0.5) * 0.22, lz = (r() - 0.5) * 0.22;
    const ca = Math.cos(a) * w, sa = Math.sin(a) * w;
    const mx = x + lx * 0.35, mz = z + lz * 0.35, my = h * 0.58, k = 0.72;
    pos.push(x - ca, 0, z - sa, x + ca, 0, z + sa, mx + ca * k, my, mz + sa * k);
    pos.push(x - ca, 0, z - sa, mx + ca * k, my, mz + sa * k, mx - ca * k, my, mz - sa * k);
    pos.push(mx - ca * k, my, mz - sa * k, mx + ca * k, my, mz + sa * k, x + lx, h, z + lz);
    tip.push(0, 0, 0.58, 0, 0.58, 0.58, 0.58, 0.58, 1);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute("aTip", new THREE.Float32BufferAttribute(tip, 1));
  const off = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) off.set([r() * range * 2, r() * range * 2, r() * 6.283, 0.65 + r() * 0.8], i * 4);
  const cam = { value: new THREE.Vector3() };
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uCam: cam, uH: { value: heightTex }, uM: { value: mask }, uT: { value: null }, uRootC: { value: new THREE.Vector3(...theme.blades.root) }, uTipC: { value: new THREE.Vector3(...theme.blades.tip) }, uDryC: { value: new THREE.Vector3(...theme.blades.dry) }, uLv: { value: new THREE.Vector2(theme.beach, theme.snow) } });
    s.uniforms.uT = grassTime;
    if (lamps) { s.uniforms.tPool = { value: lamps.pool }; s.uniforms.uLamps = daylight.lamps; s.uniforms.uWarm = { value: WARM }; }
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>
        attribute float aTip; attribute vec4 aOff; uniform vec3 uCam; uniform sampler2D uH, uM; uniform float uT; uniform vec3 uRootC, uTipC, uDryC; uniform vec2 uLv; varying vec3 vG;
        ${noiseGLSL}`)
      .replace("#include <begin_vertex>", `
        float S = ${(range * 2).toFixed(1)};
        vec2 w = uCam.xz + mod(aOff.xy - uCam.xz, S) - S*0.5;
        vec2 uv = w/${span.toFixed(1)}+0.5;
        // vertices of the height grid sit on texel centres
        vec2 huv = (uv*${(N - 1).toFixed(1)}+0.5)/${N.toFixed(1)};
        float y = texture2D(uH, huv).r; vec3 mk = texture2D(uM, uv).rgb;
        float e = 1.0/${N.toFixed(1)};
        float sl = length(vec2(texture2D(uH, huv+vec2(e,0.0)).r-y, texture2D(uH, huv+vec2(0.0,e)).r-y))/${cell.toFixed(2)};
        float patchy = vnoise(w*0.23), lush = vnoise(w*0.05);
        float d = distance(w, uCam.xz);
        float k = aOff.w*smoothstep(S*0.5, S*0.36, d)*step(mk.b,0.3)*smoothstep(0.62,0.4,sl)*smoothstep(uLv.x-0.5,uLv.x+0.3,y)*smoothstep(uLv.y+1.0,uLv.y-6.0,y)*smoothstep(0.08,0.36,patchy)*mix(0.75,1.35,lush);
        float cs = cos(aOff.z), sn = sin(aOff.z);
        vec3 p = position; p.xz = mat2(cs,sn,-sn,cs)*p.xz;
        float gust = sin(uT*1.7 + w.x*0.35 + w.y*0.22) + 0.5*sin(uT*3.9 + w.x*1.3);
        p.xz += vec2(0.055,0.03)*gust*aTip*aTip;
        vec3 transformed = vec3(w.x, y-0.02, w.y) + p*k*vec3(1.1,0.74,1.1);
        float dry = smoothstep(0.5,0.85,vnoise(w*0.021+9.0));
        vG = mix(uRootC, mix(uTipC, uDryC, clamp(dry*0.8+aOff.w*0.22-0.15,0.0,1.0)), aTip)*(1.0-0.45*mk.g);`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vG;")
      .replace("#include <color_fragment>", "diffuseColor.rgb = vG;")
      // Both faces take light from above; a thin blade has no dark side.
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz); vec3 nonPerturbedNormal = normal;");
    if (lamps) {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform sampler2D tPool; uniform float uLamps; varying float vPool;").replace("float gust =", "vPool = uLamps > 0.0 ? uLamps*texture2D(tPool, uv).r : 0.0;\n        float gust =");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uWarm; varying float vPool;").replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.directDiffuse += diffuseColor.rgb*uWarm*vPool*1.3;");
    }
    noBulbs(s);
  };
  mat.customProgramCacheKey = () => `grass-${!!lamps}-${span}-${range}`;
  // The field in squares, so that those behind the camera or out of reach are left out. All blades together are a million triangles.
  const S = range * 2, size = S / SQUARES, squares: number[][] = Array.from({ length: SQUARES * SQUARES }, () => []), mesh = new THREE.Group();
  for (let i = 0; i < count; i++) squares[Math.min(SQUARES - 1, Math.floor(off[i * 4 + 1] / size)) * SQUARES + Math.min(SQUARES - 1, Math.floor(off[i * 4] / size))].push(i);
  for (const list of squares) {
    const part = new THREE.InstancedBufferGeometry(), own = new Float32Array(list.length * 4);
    list.forEach((i, k) => own.set(off.subarray(i * 4, i * 4 + 4), k * 4));
    for (const k of ["position", "normal", "aTip"]) part.setAttribute(k, g.getAttribute(k));
    part.setAttribute("aOff", new THREE.InstancedBufferAttribute(own, 4)); part.instanceCount = list.length;
    const m = new THREE.Mesh(part, mat); m.frustumCulled = false; m.receiveShadow = true; mesh.add(m);
  }
  const wedge = new Wedge(), xs: number[] = [], zs: number[] = [];
  /** Where a square lies now, as middles around the camera. One across the seam, where the field wraps, lies on both sides. */
  const lie = (out: number[], i: number, at: number) => { const a = (((i * size - at) % S) + S) % S - range + size / 2; out.length = 0; out.push(a); if (a > range - size / 2) out.push(a - S); };
  const aim = (view: THREE.PerspectiveCamera) => {
    const { x, z } = view.position, r = size * 0.7072 + 0.5; cam.value.copy(view.position); wedge.aim(view, 0.03);
    mesh.children.forEach((m, i) => {
      lie(xs, i % SQUARES, x); lie(zs, Math.floor(i / SQUARES), z); m.visible = false;
      for (const a of xs) for (const b of zs) if (Math.hypot(a, b) < range + r && wedge.sees(x + a, z + b, r)) m.visible = true;
    });
  };
  return { mesh, aim };
}
const SQUARES = 6;
