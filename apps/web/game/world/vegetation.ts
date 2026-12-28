import * as THREE from "three";
import { makeRng, noise2, rockShape, type GameMap } from "@dropzone/shared";
import type { QualitySpec } from "@/stores/settings";
import { time } from "./env";
import { isTouch } from "@/lib/device";
import { foliageTexture, type Textures } from "./textures";
import { noBulbs } from "./lamps";
import { Wedge } from "./wedge";
import type { Theme } from "./themes";

/**
 * Leaves and tall grass are drawn after everything else solid and mark the pixels where they are the nearest thing.
 * Only there may the outline of the player's own soldier show; walls and rocks never let it through.
 */
export const COVER = 1;
const cover = <T extends THREE.Material>(m: T) => { m.stencilWrite = true; m.stencilRef = COVER; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp; return m; };
const LATE = 0.5;

interface Cards { p: number[]; n: number[]; u: number[]; c: number[] }
const V = THREE.Vector3;

/** One foliage card. Normals point away from `heart` so a crown shades like a volume, not like paper. */
function card(o: Cards, base: THREE.Vector3, up: THREE.Vector3, side: THREE.Vector3, len: number, w: number, heart: THREE.Vector3, shade: number, droop = 0, flat = false) {
  const face = new V().crossVectors(side, up).normalize();
  const mid = base.clone().addScaledVector(up, len * 0.5).addScaledVector(face, droop * len * 0.12);
  const tip = base.clone().addScaledVector(up, len).addScaledVector(face, -droop * len * 0.1);
  const rows: [THREE.Vector3, number][] = flat ? [[base, 0], [tip, 1]] : [[base, 0], [mid, 0.5], [tip, 1]];
  for (let r = 0; r < rows.length - 1; r++) {
    const [a, va] = rows[r], [b, vb] = rows[r + 1];
    const q = [a.clone().addScaledVector(side, -w / 2), a.clone().addScaledVector(side, w / 2), b.clone().addScaledVector(side, w / 2), b.clone().addScaledVector(side, -w / 2)];
    const uv = [[0, 1 - va], [1, 1 - va], [1, 1 - vb], [0, 1 - vb]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const n = q[i].clone().sub(heart).normalize();
      o.p.push(q[i].x, q[i].y, q[i].z); o.n.push(n.x, n.y, n.z); o.u.push(uv[i][0], uv[i][1]); o.c.push(shade, shade, shade);
    }
  }
}
const toGeo = (o: Cards) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(o.n, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(o.u, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(o.c, 3));
  return g;
};

function pine(detail: number) {
  const r = makeRng(5), o: Cards = { p: [], n: [], u: [], c: [] };
  const flat = !detail && isTouch();
  const H = 11, layers = detail ? 13 : 7, per = detail ? 7 : 4;
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1), y = 1.9 + t * (H - 2.6), len = (3.1 * Math.pow(1 - t, 0.8) + 0.55) * (detail ? 1 : 1.08);
    for (let i = 0; i < per; i++) {
      const a = ((i + (l % 2) * 0.5 + r.range(-0.15, 0.15)) / per) * Math.PI * 2;
      const dir = new V(Math.cos(a), -0.32 + t * 0.62 + r.range(-0.06, 0.06), Math.sin(a)).normalize(), side = new V(-Math.sin(a), 0, Math.cos(a));
      card(o, new V(0, y, 0), dir, side, len * r.range(0.86, 1.1), len * (detail ? 0.86 : 1.3), new V(0, y - 1.6, 0), 0.5 + t * 0.5, 1, flat);
    }
  }
  for (let i = 0; i < 3; i++) card(o, new V(0, H - 1.6, 0), new V(0, 1, 0), new V(Math.cos(i * 1.05), 0, Math.sin(i * 1.05)), 2.1, 1.1, new V(0, H - 3, 0), 1, 0, flat);
  return { leaves: toGeo(o), trunk: trunk(0.26, 0.05, H - 0.6, detail ? 9 : 5, detail ? 6 : 2, 0.12) };
}

function broadleaf(detail: number) {
  const r = makeRng(23), o: Cards = { p: [], n: [], u: [], c: [] };
  const flat = !detail && isTouch();
  const heart = new V(0, 5.6, 0), n = detail ? 78 : 26, size = detail ? 2.0 : 3.3;
  const lobes = [new V(0, 6.6, 0), new V(1.5, 5.4, 0.6), new V(-1.3, 5.6, 0.9), new V(-0.4, 5.1, -1.6), new V(0.8, 6.0, -1.0)];
  for (let i = 0; i < n; i++) {
    const L = lobes[i % lobes.length], d = new V(r.range(-1, 1), r.range(-0.75, 1), r.range(-1, 1)).normalize();
    const c = L.clone().addScaledVector(d, 1.55 * Math.sqrt(r.next()) + 0.25);
    const up = new V(r.range(-1, 1), r.range(-0.4, 1), r.range(-1, 1)).normalize(), side = new V().crossVectors(up, d).normalize();
    const s = size * r.range(0.8, 1.15), depth = Math.min(1, c.distanceTo(heart) / 3);
    card(o, c.clone().addScaledVector(up, -s / 2), up, side, s, s, heart, 0.42 + depth * 0.4 + (c.y - 4) * 0.055, 0.6, flat);
  }
  return { leaves: toGeo(o), trunk: trunk(0.27, 0.12, 5.6, detail ? 9 : 5, detail ? 6 : 2, 0.35) };
}

function palm(detail: number) {
  const r = makeRng(41), o: Cards = { p: [], n: [], u: [], c: [] }, H = 6.6, n = detail ? 15 : 9, top = new V(Math.sin(5) * 0.6, H - 0.4, Math.cos(4) * 0.36);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 * 2.6 + r.range(-0.1, 0.1), lift = 0.75 - (i / n) * 1.15, len = r.range(2.3, 2.9), side = new V(-Math.sin(a), 0, Math.cos(a));
    // two straight pieces make a frond that arches over
    const up = new V(Math.cos(a), lift, Math.sin(a)).normalize(), down = new V(Math.cos(a), lift - 0.95, Math.sin(a)).normalize();
    const mid = top.clone().addScaledVector(up, len * 0.5);
    const strip = (p: THREE.Vector3, d: THREE.Vector3, v0: number, v1: number) => {
      const e = p.clone().addScaledVector(d, len * 0.5), w = 0.62;
      const q = [p.clone().addScaledVector(side, -w), p.clone().addScaledVector(side, w), e.clone().addScaledVector(side, w), e.clone().addScaledVector(side, -w)], uv = [[0, v0], [1, v0], [1, v1], [0, v1]];
      for (const k of [0, 1, 2, 0, 2, 3]) { o.p.push(q[k].x, q[k].y, q[k].z); o.n.push(side.x * 0.1, 1, side.z * 0.1); o.u.push(uv[k][0], uv[k][1]); o.c.push(0.95, 0.95, 0.95); }
    };
    strip(top, up, 1, 0.5); strip(mid, down, 0.5, 0);
  }
  return { leaves: toGeo(o), trunk: trunk(0.24, 0.13, H, detail ? 9 : 5, detail ? 8 : 3, 0.6) };
}

/** Which of the two pictures of tall grass grows somewhere: whole meadows of one kind, mixed where they meet. */
const MIX = "step(0.5, smoothstep(0.38, 0.62, 0.5 + 0.28*sin(at.x*0.043 + 1.7*sin(at.y*0.031)) + 0.24*sin(at.y*0.057 + at.x*0.019)) + (vVar - 0.5)*0.5)";
/** Crossed cards about waist high. Someone lying in it is covered, someone crouching shows from the chest up. */
function tallGeo() {
  const o: Cards = { p: [], n: [], u: [], c: [] };
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI + 0.3, sx = Math.cos(a) * 0.72, sz = Math.sin(a) * 0.72, ox = -Math.sin(a) * 0.12, oz = Math.cos(a) * 0.12, H = 0.98;
    const q = [[-sx + ox, -0.06, -sz + oz], [sx + ox, -0.06, sz + oz], [sx + ox, H, sz + oz], [-sx + ox, H, -sz + oz]], uv = [[0, 1], [1, 1], [1, 0], [0, 0]];
    for (const k of [0, 1, 2, 0, 2, 3]) { o.p.push(...q[k]); o.n.push(0, 1, 0); o.u.push(...uv[k]); o.c.push(uv[k][1] ? 0 : 1, 0, 0); }
  }
  return toGeo(o);
}

/**
 * Tall grass is cover, so it is drawn on every quality setting and at any distance: turning graphics down must
 * not make anyone easier to find. It only thins out right in front of the camera, so whoever lies in it can see.
 */
function makeTall(map: GameMap, theme: Theme, a2c: boolean) {
  const group = new THREE.Group(), cells = new Map<string, GameMap["tall"]>();
  if (!map.tall.length) return group;
  for (const t of map.tall) { const k = `${Math.floor(t.x / 50)},${Math.floor(t.z / 50)}`, l = cells.get(k); if (l) l.push(t); else cells.set(k, [t]); }
  const mat = cover(new THREE.MeshLambertMaterial({ map: foliageTexture("blade"), alphaTest: 0.4, side: THREE.DoubleSide, alphaToCoverage: a2c, vertexColors: true }));
  mat.onBeforeCompile = (s) => {
    noBulbs(s);
    Object.assign(s.uniforms, { uT: time, uRoot: { value: new THREE.Color(theme.tall.root) }, uTip: { value: new THREE.Color(theme.tall.tip) } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT; varying float vUp; varying float vVar;").replace("#include <begin_vertex>", `
      vec3 transformed = position; vUp = color.r; vec2 at = instanceMatrix[3].xz; vVar = fract(sin(dot(floor(at*3.0), vec2(12.98,78.23)))*43758.5);
      float gust = sin(uT*1.5 + at.x*0.3 + at.y*0.2) + 0.5*sin(uT*3.7 + at.x*1.1);
      transformed.xz += vec2(0.07,0.04)*gust*vUp;`)
      // The picture holds plain grass on the left and reeds with flower heads on the right.
      .replace("#include <uv_vertex>", `#include <uv_vertex>
      { vec2 at = instanceMatrix[3].xz; float vVar = fract(sin(dot(floor(at*3.0), vec2(12.98,78.23)))*43758.5); vMapUv.x = (clamp(vMapUv.x, 0.01, 0.99) + ${MIX})*0.5; }`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uRoot, uTip; varying float vUp; varying float vVar;")
      .replace("#include <color_fragment>", "diffuseColor.rgb *= mix(uRoot*0.75, uTip, vUp)*(0.95+0.5*vVar)*1.5;")
      .replace("#include <alphatest_fragment>", KEEP + "\nif (length(vViewPosition) < 0.7 + 1.5*fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453)) discard;")
      .replace("#include <normal_fragment_begin>", "vec3 normal = normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz); vec3 nonPerturbedNormal = normal;");
  };
  const geo = tallGeo(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V(0, 1, 0);
  for (const list of cells.values()) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((t, i) => mesh.setMatrixAt(i, m.compose(new V(t.x, t.y, t.z), q.setFromAxisAngle(up, t.yaw), new V(t.scale, t.scale, t.scale))));
    mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.renderOrder = LATE; group.add(mesh);
  }
  return group;
}

function trunk(r0: number, r1: number, h: number, seg: number, rings: number, wobble: number) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, rings);
  g.translate(0, h / 2 - 0.35, 0);
  const p = g.attributes.position, u = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = Math.max(0, y / h), flare = 1 + Math.max(0, 0.5 - y) * 0.7;
    p.setXYZ(i, p.getX(i) * flare + Math.sin(t * 5) * wobble * t, y, p.getZ(i) * flare + Math.cos(t * 4) * wobble * t * 0.6);
    u.setXY(i, u.getX(i) * 2, u.getY(i) * h * 0.7);
  }
  g.computeVertexNormals();
  return g;
}

function bushGeo() {
  const r = makeRng(77), o: Cards = { p: [], n: [], u: [], c: [] };
  const n = isTouch() ? 9 : 15;
  for (let i = 0; i < n; i++) {
    const a = r.range(0, 6.28), up = new V(Math.cos(a) * 0.7, r.range(0.45, 1.1), Math.sin(a) * 0.7).normalize(), side = new V(-Math.sin(a), 0, Math.cos(a));
    card(o, new V(Math.cos(a) * 0.15, -0.12, Math.sin(a) * 0.15), up, side, r.range(0.95, 1.35), 1.25, new V(0, -0.1, 0), r.range(0.55, 0.95), 0.8);
  }
  return toGeo(o);
}

/** An upright shrub: stems that leave the ground together and open out at the top. */
function shrubGeo() {
  const r = makeRng(31), o: Cards = { p: [], n: [], u: [], c: [] }, n = isTouch() ? 7 : 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + r.range(-0.3, 0.3), t = r.range(0.12, 0.5), up = new V(Math.cos(a) * t, 1, Math.sin(a) * t).normalize(), side = new V(-Math.sin(a), 0, Math.cos(a));
    card(o, new V(Math.cos(a) * 0.22, -0.1, Math.sin(a) * 0.22), up, side, r.range(1.3, 1.85), r.range(0.8, 1.05), new V(0, 0.3, 0), r.range(0.6, 1), 0.7);
  }
  return toGeo(o);
}
/** A fern: long fronds in two rings that arch over to the ground. */
function fernGeo() {
  const r = makeRng(53), o: Cards = { p: [], n: [], u: [], c: [] }, n = isTouch() ? 9 : 15;
  for (let i = 0; i < n; i++) {
    const inner = i % 3 === 0, a = (i / n) * 6.28 * 2 + r.range(-0.2, 0.2), up = new V(Math.cos(a), inner ? 1.5 : 0.72, Math.sin(a)).normalize(), side = new V(-Math.sin(a), 0, Math.cos(a));
    card(o, new V(Math.cos(a) * 0.06, -0.06, Math.sin(a) * 0.06), up, side, r.range(1.05, 1.4), 0.62, new V(0, -0.6, 0), r.range(0.7, 1), inner ? 1.4 : 2.6);
  }
  return toGeo(o);
}

/** Smaller mip levels average leaves away until distant trees are bare. This gives the lost coverage back. */
const KEEP = `{ vec2 a = dFdx(vMapUv*256.0), b = dFdy(vMapUv*256.0); diffuseColor.a *= 1.0+max(0.0, 0.5*log2(max(dot(a,a), dot(b,b))))*0.3; }
#include <alphatest_fragment>`;

function sway(mat: THREE.MeshStandardMaterial, amt: number) {
  mat.onBeforeCompile = (s) => {
    noBulbs(s);
    s.uniforms.uT = time;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT;").replace("#include <begin_vertex>", `
      vec3 transformed = position;
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x*0.21 + instanceMatrix[3].z*0.17;
      #else
        float ph = 0.0;
      #endif
      float bend = ${amt.toFixed(3)}*max(position.y,0.0);
      transformed.x += (sin(uT*0.9+ph)*0.6 + sin(uT*2.3+ph*2.0+position.z)*0.35)*bend;
      transformed.z += (cos(uT*0.8+ph)*0.5 + sin(uT*2.9+position.x*1.5)*0.3)*bend;`);
    s.fragmentShader = s.fragmentShader.replace("#include <alphatest_fragment>", KEEP);
    // Leaves light the same from both sides.
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
    // Snow lies on the upper side of branches above the snow line. The tint of those trees carries how much.
    s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      #ifdef USE_COLOR
        float sn = smoothstep(1.05, 1.9, vColor.b)*smoothstep(-0.15, 0.5, (vec4(normalize(vNormal),0.0)*viewMatrix).y);
        diffuseColor.rgb = mix(diffuseColor.rgb/max(1.0, vColor.b), vec3(0.72,0.79,0.88), sn*0.85);
      #endif`);
    // On a phone one branch against the camera hides half the screen, so leaves dissolve as they get close.
    if (isTouch()) s.fragmentShader = s.fragmentShader.replace("#include <alphatest_fragment>", "#include <alphatest_fragment>\nif (length(vViewPosition) < 2.0 + 1.6*fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453)) discard;");
  };
  mat.customProgramCacheKey = () => `sway-${amt}`;
}

export function makeVegetation(map: GameMap, tex: Textures, q: QualitySpec, theme: Theme) {
  const group = new THREE.Group();
  const leafMat = (t: THREE.Texture, color: string, amt: number) => {
    const m = cover(new THREE.MeshStandardMaterial({ map: t, color, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, alphaToCoverage: q.antialias }));
    sway(m, amt);
    return m;
  };
  /** parts with a place of their own, hidden beyond a distance */
  const patches: { m: THREE.Object3D; x: number; z: number; far: number }[] = [];
  const tall = makeTall(map, theme, q.antialias); group.add(tall);
  for (const m of tall.children as THREE.InstancedMesh[]) { const c = m.boundingSphere!.center; patches.push({ m, x: c.x, z: c.z, far: Math.max(q.view, 420) + 60 }); }
  const scatter = <T extends { x: number; z: number }>(list: T[], geo: THREE.BufferGeometry, mat: THREE.Material, far: number, place: (t: T) => THREE.Matrix4, shadow: boolean) => {
    const cells = new Map<string, T[]>(), S = 200;
    for (const t of list) { const k = `${Math.floor(t.x / S)},${Math.floor(t.z / S)}`, l = cells.get(k); if (l) l.push(t); else cells.set(k, [t]); }
    for (const l of cells.values()) {
      const m = new THREE.InstancedMesh(geo, mat, l.length);
      l.forEach((t, i) => m.setMatrixAt(i, place(t)));
      m.computeBoundingSphere(); m.receiveShadow = true; m.castShadow = shadow; if (mat.stencilWrite) m.renderOrder = LATE; group.add(m);
      patches.push({ m, x: m.boundingSphere!.center.x, z: m.boundingSphere!.center.z, far: far + m.boundingSphere!.radius });
    }
  };
  const has = (k: number) => map.trees.some((t) => t.kind === k), leafTex = foliageTexture("leaf");
  const bark = new THREE.MeshStandardMaterial({ map: tex.d.bark, normalMap: tex.n.bark ?? null, roughness: 0.95, color: "#d9c8b4" }); bark.onBeforeCompile = noBulbs;
  const N = map.trees.length;
  const shapes = [pine, broadleaf, palm], skins = [() => leafMat(foliageTexture("pine"), theme.needles, 0.006), () => leafMat(leafTex, theme.leaves, 0.012), () => leafMat(foliageTexture("palm"), theme.leaves, 0.01)];
  // Only the kinds of tree this map grows are built.
  const kinds = shapes.map((f, k) => !has(k) ? null : ((skin) => [f(1), f(0)].map((g, lod) => {
    const leaves = new THREE.InstancedMesh(g.leaves, skin, N), wood = new THREE.InstancedMesh(g.trunk, bark, N);
    for (const m of [leaves, wood]) { m.count = 0; m.frustumCulled = false; m.castShadow = lod === 0; m.receiveShadow = lod === 0; group.add(m); }
    leaves.renderOrder = LATE;
    // Behind those on screen, the list goes on with trees that only throw their shadow into it.
    for (const m of [leaves, wood]) { let seen = 0; m.onBeforeShadow = () => { seen = m.count; m.count = m.userData.all; }; m.onAfterShadow = () => { m.count = seen; }; }
    leaves.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
    return { leaves, wood };
  }))(skins[k]()));
  const M = map.trees.map((t) => new THREE.Matrix4().compose(new V(t.x, t.y, t.z), new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), t.yaw), new V(t.scale, t.scale * (0.92 + ((t.x * 7.3) % 1) * 0.12), t.scale)));
  const tint = map.trees.map((t) => { const a = noise2(t.x * 0.09, t.z * 0.09, 4) * 0.12, b = noise2(t.x * 1.7, t.z * 1.7, 5) * 0.1; const w = THREE.MathUtils.smoothstep(t.y, theme.snow - 8, theme.snow + 6); return new THREE.Color(1 + a + b + w * 1.6, 1 + b + w * 1.25, 0.95 + b - a + w * 2.2); });

  const turn = (yaw: number) => new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw);
  const shrubs = [[bushGeo, leafTex, 0.85], [shrubGeo, foliageTexture("shrub"), 0.95], [fernGeo, foliageTexture("fern"), 0.9]] as const;
  shrubs.forEach(([geo, skin, high], v) => { const list = map.bushes.filter((b) => b.v === v); if (list.length) scatter(list, geo(), leafMat(skin, theme.leaves, 0.03), q.view * 0.6, (b) => new THREE.Matrix4().compose(new V(b.x, b.y, b.z), turn(b.yaw), new V(b.scale, b.scale * high, b.scale)), false); });

  // rocks
  const rockMat = new THREE.MeshStandardMaterial({ map: tex.d.boulder, normalMap: tex.n.boulder ?? null, roughness: 0.94, color: theme.stone }); rockMat.onBeforeCompile = noBulbs;
  for (let v = 0; v < 3 && map.rocks.length; v++) scatter(map.rocks.filter((r) => r.v === v), rockGeo(v), rockMat, q.view, (r) => new THREE.Matrix4().compose(new V(r.x, r.y, r.z), turn(r.yaw), new V(r.sx, r.sy, r.sz)), true);

  let last = new V(1e9, 0, 0), fwd = new V(), lastZoom = 1, lastFov = 0, lastAspect = 0;
  const wedge = new Wedge(), aside: number[] = [];
  const dir = new V();
  /** Re-sorts trees into near and far detail, dropping the ones behind the camera beyond shadow reach. */
  const update = (cam: THREE.PerspectiveCamera, force = false, zoom = 1) => {
    cam.getWorldDirection(dir);
    // Through a scope, distant trees in view need the detail of near ones.
    zoom = zoom > 1.9 ? Math.min(6, Math.round(zoom)) : 1;
    if (!force && zoom === lastZoom && cam.fov < lastFov + 3 && cam.aspect === lastAspect && cam.position.distanceToSquared(last) < 6 && dir.dot(fwd) > (zoom > 1 ? 0.9995 : 0.985)) return;
    lastZoom = zoom; lastFov = cam.fov; lastAspect = cam.aspect;
    // Room to the sides for a turn of ten degrees and a slightly wider view, the most that goes by without another look.
    wedge.aim(cam, 0.26); aside.length = 0;
    last.copy(cam.position); fwd.copy(dir);
    for (const p of patches) p.m.visible = Math.hypot(p.x - last.x, p.z - last.z) < p.far;
    const near2 = q.treeNear * q.treeNear, far2 = (q.view * 1.1) ** 2, count = [[0, 0], [0, 0], [0, 0]];
    for (let i = 0; i < N; i++) {
      const t = map.trees[i], dx = t.x - last.x, dz = t.z - last.z, d2 = dx * dx + dz * dz;
      if (d2 > far2) continue;
      if (d2 > 1600 && dx * dir.x + dz * dir.z < -Math.abs(dir.y) * 200 - 10) continue;
      const lod = d2 < near2 || (zoom > 1 && d2 < near2 * zoom * zoom && (dx * dir.x + dz * dir.z) ** 2 > d2 * 0.93 && dx * dir.x + dz * dir.z > 0) ? 0 : 1, s = kinds[t.kind]![lod];
      if (!wedge.sees(t.x, t.z, 5 * t.scale + 3)) { if (!lod && q.shadow) aside.push(i); continue; }
      const j = count[t.kind][lod]++;
      s.leaves.setMatrixAt(j, M[i]); s.wood.setMatrixAt(j, M[i]); s.leaves.setColorAt(j, tint[i]);
    }
    kinds.forEach((k, a) => k?.forEach((s, b) => { s.leaves.count = s.wood.count = count[a][b]; }));
    for (const i of aside) { const { kind } = map.trees[i], s = kinds[kind]![0], j = count[kind][0]++; s.leaves.setMatrixAt(j, M[i]); s.wood.setMatrixAt(j, M[i]); }
    kinds.forEach((k, a) => k?.forEach((s, b) => {
      s.leaves.userData.all = s.wood.userData.all = count[a][b];
      // Thousands of trees, a few hundred in view: send only those.
      if (count[a][b]) for (const at of [s.leaves.instanceMatrix, s.wood.instanceMatrix, s.leaves.instanceColor!]) { at.clearUpdateRanges(); at.addUpdateRange(0, count[a][b] * at.itemSize); at.needsUpdate = true; }
    }));
  };
  return { group, update };
}

export function rockGeo(v: number) {
  const g = new THREE.IcosahedronGeometry(1, isTouch() ? 2 : 4), p = g.attributes.position, w = new V();
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    w.fromBufferAttribute(p, i).normalize();
    const s = rockShape(v, w.x, w.y, w.z);
    p.setXYZ(i, w.x * s, w.y * s, w.z * s);
  }
  // smooth normals across shared corners
  g.computeVertexNormals();
  const acc = new Map<string, THREE.Vector3>(), n = g.attributes.normal, key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), a = acc.get(k) ?? new V(); acc.set(k, a.add(w.fromBufferAttribute(n, i))); }
  for (let i = 0; i < p.count; i++) { const a = acc.get(key(i))!; w.copy(a).normalize(); n.setXYZ(i, w.x, w.y, w.z); }
  for (let t = 0; t < p.count; t += 3) {
    const nx = Math.abs(n.getX(t) + n.getX(t + 1) + n.getX(t + 2)), ny = Math.abs(n.getY(t) + n.getY(t + 1) + n.getY(t + 2)), nz = Math.abs(n.getZ(t) + n.getZ(t + 1) + n.getZ(t + 2));
    for (let i = t; i < t + 3; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (ny > nx && ny > nz) uv.set([x * 0.6, z * 0.6], i * 2); else if (nx > nz) uv.set([z * 0.6, y * 0.6], i * 2); else uv.set([x * 0.6, y * 0.6], i * 2);
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}
