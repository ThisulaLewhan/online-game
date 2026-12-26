import * as THREE from "three";
import { makeRng, noise2, type GameMap } from "@dropzone/shared";
import type { QualitySpec } from "@/stores/settings";
import { time } from "./env";
import { isTouch } from "@/lib/device";
import { foliageTexture, type Textures } from "./textures";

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

function sway(mat: THREE.MeshStandardMaterial, amt: number) {
  mat.onBeforeCompile = (s) => {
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
    // Leaves light the same from both sides.
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
    // On a phone one branch against the camera hides half the screen, so leaves dissolve as they get close.
    if (isTouch()) s.fragmentShader = s.fragmentShader.replace("#include <alphatest_fragment>", "#include <alphatest_fragment>\nif (length(vViewPosition) < 2.0 + 1.6*fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453)) discard;");
  };
  mat.customProgramCacheKey = () => `sway-${amt}`;
}

export function makeVegetation(map: GameMap, tex: Textures, q: QualitySpec) {
  const group = new THREE.Group();
  const leafMat = (t: THREE.Texture, color: string, amt: number) => {
    const m = new THREE.MeshStandardMaterial({ map: t, color, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, alphaToCoverage: q.antialias });
    sway(m, amt);
    return m;
  };
  const pineTex = foliageTexture("pine"), leafTex = foliageTexture("leaf");
  const bark = new THREE.MeshStandardMaterial({ map: tex.d.bark, normalMap: tex.n.bark ?? null, roughness: 0.95, color: "#d9c8b4" });
  const mats = [leafMat(pineTex, "#d3e0c6", 0.006), leafMat(leafTex, "#dfe6bd", 0.012)];
  const N = map.trees.length;
  const kinds = [pine, broadleaf].map((f, k) => [f(1), f(0)].map((g, lod) => {
    const leaves = new THREE.InstancedMesh(g.leaves, mats[k], N), wood = new THREE.InstancedMesh(g.trunk, bark, N);
    for (const m of [leaves, wood]) { m.count = 0; m.frustumCulled = false; m.castShadow = lod === 0; m.receiveShadow = lod === 0; group.add(m); }
    leaves.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
    return { leaves, wood };
  }));
  const M = map.trees.map((t) => new THREE.Matrix4().compose(new V(t.x, t.y, t.z), new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), t.yaw), new V(t.scale, t.scale * (0.92 + ((t.x * 7.3) % 1) * 0.12), t.scale)));
  const tint = map.trees.map((t) => { const a = noise2(t.x * 0.09, t.z * 0.09, 4) * 0.12, b = noise2(t.x * 1.7, t.z * 1.7, 5) * 0.1; return new THREE.Color(1 + a + b, 1 + b, 0.95 + b - a); });

  const bush = new THREE.InstancedMesh(bushGeo(), leafMat(leafTex, "#c6d3a0", 0.03), map.bushes.length);
  map.bushes.forEach((b, i) => bush.setMatrixAt(i, new THREE.Matrix4().compose(new V(b.x, b.y, b.z), new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), b.yaw), new V(b.scale, b.scale * 0.85, b.scale))));
  bush.frustumCulled = false; bush.receiveShadow = true; group.add(bush);

  // rocks
  const rockMat = new THREE.MeshStandardMaterial({ map: tex.d.boulder, normalMap: tex.n.boulder ?? null, roughness: 0.94, color: "#c3c8c6" });
  for (let v = 0; v < 3; v++) {
    const list = map.rocks.filter((r) => r.v === v), m = new THREE.InstancedMesh(rockGeo(v), rockMat, list.length);
    list.forEach((r, i) => m.setMatrixAt(i, new THREE.Matrix4().compose(new V(r.x, r.y, r.z), new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), r.yaw), new V(r.sx, r.sy, r.sz))));
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m);
  }

  let last = new V(1e9, 0, 0), fwd = new V();
  const dir = new V();
  /** Re-sorts trees into near and far detail, dropping the ones behind the camera beyond shadow reach. */
  const update = (cam: THREE.Camera, force = false) => {
    cam.getWorldDirection(dir);
    if (!force && cam.position.distanceToSquared(last) < 6 && dir.dot(fwd) > 0.985) return;
    last.copy(cam.position); fwd.copy(dir);
    const near2 = q.treeNear * q.treeNear, count = [[0, 0], [0, 0]];
    for (let i = 0; i < N; i++) {
      const t = map.trees[i], dx = t.x - last.x, dz = t.z - last.z, d2 = dx * dx + dz * dz;
      if (d2 > 1600 && dx * dir.x + dz * dir.z < -Math.abs(dir.y) * 200 - 10) continue;
      const lod = d2 < near2 ? 0 : 1, s = kinds[t.kind][lod], j = count[t.kind][lod]++;
      s.leaves.setMatrixAt(j, M[i]); s.wood.setMatrixAt(j, M[i]); s.leaves.setColorAt(j, tint[i]);
    }
    kinds.forEach((k, a) => k.forEach((s, b) => {
      s.leaves.count = s.wood.count = count[a][b];
      s.leaves.instanceMatrix.needsUpdate = s.wood.instanceMatrix.needsUpdate = true;
      if (s.leaves.instanceColor) s.leaves.instanceColor.needsUpdate = true;
    }));
  };
  return { group, update };
}

function rockGeo(v: number) {
  const g = new THREE.IcosahedronGeometry(1, isTouch() ? 2 : 4).toNonIndexed(), p = g.attributes.position, w = new V();
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    w.fromBufferAttribute(p, i).normalize();
    const n = noise2(w.x * 1.5 + v * 9, w.y * 1.5 + w.z * 1.7, 31 + v) * 0.24 + noise2(w.x * 4 + w.z * 3, w.y * 4 - w.z * 2, 61 + v) * 0.09;
    // a few flat cuts make it read as split stone instead of a ball
    let s = 1 + n;
    for (let c = 0; c < 5; c++) { const a = c * 2.4 + v, cx = Math.cos(a) * 0.85, cy = 0.25 + (c % 3) * 0.3, cz = Math.sin(a) * 0.85, l = Math.hypot(cx, cy, cz), dd = (w.x * cx + w.y * cy + w.z * cz) / l; if (dd > 0) s = Math.min(s, 0.84 / dd); }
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
