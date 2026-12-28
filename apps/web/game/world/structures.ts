import * as THREE from "three";
import { gableWalls, type Box, type Gable, type GameMap, type MatId, type Prop } from "@dropzone/shared";
import { Floats, Geo, letGo } from "./geo";
import { lampLight, noBulbs, type Lamps } from "./lamps";
import type { TexName, Textures } from "./textures";

/** metres covered by one texture repeat */
const SCALE: Record<MatId, number> = { plaster: 3.2, concrete: 3.4, planks: 1.9, corrugated: 1.7, roof: 2.4, brick: 1.7, metal: 2.2, stone: 1.7 };
const LOOK: Record<MatId, { rough: number; metal: number; lift: number }> = {
  plaster: { rough: 0.95, metal: 0, lift: 1.25 }, concrete: { rough: 0.93, metal: 0, lift: 1.5 }, planks: { rough: 0.9, metal: 0, lift: 1.55 },
  corrugated: { rough: 0.55, metal: 0.35, lift: 1.9 }, roof: { rough: 0.9, metal: 0, lift: 0.8 }, brick: { rough: 0.94, metal: 0, lift: 1.05 }, metal: { rough: 0.6, metal: 0.3, lift: 1.5 }, stone: { rough: 0.94, metal: 0, lift: 1 },
};

/** `u` holds the place on the texture and which texture it is; -1 is plain paint. */
class Buf {
  p = new Floats(); n = new Floats(); u = new Floats(); c = new Floats(); i: number[] = [];
  /** the texture of what is added next */
  layer = -1;
  /** lamps that light each corner, on maps that get dark */
  l = new Floats();
  constructor(readonly lamps: Lamps | null = null) {}
}
const col = new THREE.Color(), NONE = new Buf();

function quad(b: Buf, v: number[][], n: number[], uv: number[][], shade: number[]) {
  const o = b.p.n / 3;
  for (let k = 0; k < 4; k++) { const q = v[k], s = shade[k]; b.p.push3(q[0], q[1], q[2]); b.n.push3(n[0], n[1], n[2]); b.u.push3(uv[k][0], uv[k][1], b.layer); b.c.push3(col.r * s, col.g * s, col.b * s); }
  b.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  if (b.lamps) { const [s, t] = b.lamps.pick(v, n[0], n[1], n[2]); for (let k = 0; k < 4; k++) b.l.push2(s, t); }
}
/** Takes over painted furniture. */
function pour(b: Buf, g: Geo) {
  const o = b.p.n / 3, n = g.pos.n / 3;
  b.p.room(n * 3).set(g.pos.a.subarray(0, n * 3), o * 3); b.n.room(n * 3).set(g.nor.a.subarray(0, n * 3), o * 3); b.c.room(n * 3).set(g.col.a.subarray(0, n * 3), o * 3);
  b.p.n = b.n.n = b.c.n = (o + n) * 3;
  for (let i = 0; i < n; i++) { b.u.push3(0, 0, -1); b.i.push(o + i); }
  if (!b.lamps) return;
  // Small enough to be lit as one: by what reaches the space above it.
  let x = 0, y = -1e9, z = 0;
  for (let i = o * 3; i < b.p.n; i += 3) { x += b.p.a[i]; y = Math.max(y, b.p.a[i + 1]); z += b.p.a[i + 2]; }
  x /= n; z /= n; y += 0.05;
  const [s, t] = b.lamps.pick([[x - 0.1, y, z + 0.1], [x + 0.1, y, z + 0.1], [x + 0.1, y, z - 0.1], [x - 0.1, y, z - 0.1]], 0, 1, 0);
  for (let i = 0; i < n; i++) b.l.push2(s, t);
}

/** One quad on the local +z face: painted-on windows of buildings nobody can enter. */
function pushFlat(buf: Buf, b: Box) {
  const { hx, hy, hz, c, s } = b, W = (x: number, y: number) => [b.x + x * c + hz * s, b.y + y, b.z - x * s + hz * c], k = 1 / SCALE[b.mat], u = (b.x + b.z) * 0.37;
  col.set(b.tint).multiplyScalar(LOOK[b.mat].lift);
  quad(buf, [W(-hx, -hy), W(hx, -hy), W(hx, hy), W(-hx, hy)], [s, 0, c], [[u, 0], [u + hx * 2 * k, 0], [u + hx * 2 * k, hy * 2 * k], [u, hy * 2 * k]], [0.75, 0.75, 1.1, 1.1]);
}

function pushBox(buf: Buf, b: Box, ground: number) {
  const { hx, hy, hz, c, s } = b, k = 1 / SCALE[b.mat];
  col.set(b.tint).multiplyScalar(LOOK[b.mat].lift);
  const W = (x: number, y: number, z: number) => [b.x + x * c + z * s, b.y + y, b.z - x * s + z * c];
  const N = (x: number, z: number) => [x * c + z * s, 0, -x * s + z * c];
  // Splash-back and damp darken walls near the ground.
  const sh = (y: number) => { const h = b.y + y - ground; return h < 0.05 ? 0.55 : h < 1.4 ? 0.62 + 0.38 * (h / 1.4) : 1; };
  const lo = sh(-hy), hi = sh(hy);
  const ou = (b.x + b.z) * 0.37, y0 = (b.y - hy) * k, y1 = (b.y + hy) * k;
  const side = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number, w: number) => {
    const u1 = ou + w * 2 * k;
    const uvs = [[ou, y0], [u1, y0], [u1, y1], [ou, y1]];
    // a mid row lets the grime gradient stay near the bottom of tall walls
    const cut = ground + 1.4 - b.y;
    if (cut > -hy + 0.2 && cut < hy - 0.2) {
      const ym = (b.y + cut) * k;
      quad(buf, [W(ax, -hy, az), W(bx, -hy, bz), W(bx, cut, bz), W(ax, cut, az)], N(nx, nz), [[ou, y0], [u1, y0], [u1, ym], [ou, ym]], [lo, lo, 1, 1]);
      quad(buf, [W(ax, cut, az), W(bx, cut, bz), W(bx, hy, bz), W(ax, hy, az)], N(nx, nz), [[ou, ym], [u1, ym], [u1, y1], [ou, y1]], [1, 1, hi, hi]);
    } else quad(buf, [W(ax, -hy, az), W(bx, -hy, bz), W(bx, hy, bz), W(ax, hy, az)], N(nx, nz), uvs, [lo, lo, hi, hi]);
  };
  side(-hx, hz, hx, hz, 0, 1, hx); side(hx, -hz, -hx, -hz, 0, -1, hx);
  side(hx, hz, hx, -hz, 1, 0, hz); side(-hx, -hz, -hx, hz, -1, 0, hz);
  const tu = [[0, 0], [hx * 2 * k, 0], [hx * 2 * k, hz * 2 * k], [0, hz * 2 * k]].map(([a, d]) => [a + ou, d + ou]);
  quad(buf, [W(-hx, hy, hz), W(hx, hy, hz), W(hx, hy, -hz), W(-hx, hy, -hz)], [0, 1, 0], tu, [hi, hi, hi, hi]);
  if (b.y - hy > ground + 0.4) quad(buf, [W(-hx, -hy, -hz), W(hx, -hy, -hz), W(hx, -hy, hz), W(-hx, -hy, hz)], [0, -1, 0], tu, [0.7, 0.7, 0.7, 0.7]);
}

function pushGable(all: Buf, layer: (m: MatId) => number, g: Gable) {
  const roof = all, wall = all, under = all, L = { roof: layer(g.mat), wall: layer(g.wall), under: layer("planks") };
  const c = Math.cos(g.yaw), s = Math.sin(g.yaw), hx = g.w / 2, hz = g.d / 2, len = Math.hypot(hz, g.h), t = 0.1;
  const W = (x: number, y: number, z: number) => [g.x + x * c + z * s, g.y + y, g.z - x * s + z * c];
  const N = (x: number, y: number, z: number) => [x * c + z * s, y, -x * s + z * c];
  const k = 1 / SCALE[g.mat];
  for (const e of [1, -1]) {
    const n = N(0, hz / len, (e * g.h) / len), nd = n.map((v) => -v);
    const u = g.w * k, v = len * k;
    col.set(g.tint).multiplyScalar(LOOK[g.mat].lift); all.layer = L.roof;
    quad(roof, e > 0 ? [W(-hx, t, hz), W(hx, t, hz), W(hx, g.h + t, 0), W(-hx, g.h + t, 0)] : [W(hx, t, -hz), W(-hx, t, -hz), W(-hx, g.h + t, 0), W(hx, g.h + t, 0)], n, [[0, 0], [u, 0], [u, v], [0, v]], [0.86, 0.86, 1, 1]);
    // eave edge
    quad(roof, e > 0 ? [W(-hx, -0.04, hz), W(hx, -0.04, hz), W(hx, t, hz), W(-hx, t, hz)] : [W(hx, -0.04, -hz), W(-hx, -0.04, -hz), W(-hx, t, -hz), W(hx, t, -hz)], N(0, 0, e), [[0, 0], [u, 0], [u, 0.1], [0, 0.1]], [0.6, 0.6, 0.7, 0.7]);
    col.set("#8a7a66"); all.layer = L.under;
    quad(under, e > 0 ? [W(hx, -0.04, hz), W(-hx, -0.04, hz), W(-hx, g.h - 0.04, 0), W(hx, g.h - 0.04, 0)] : [W(-hx, -0.04, -hz), W(hx, -0.04, -hz), W(hx, g.h - 0.04, 0), W(-hx, g.h - 0.04, 0)], nd, [[0, 0], [u, 0], [u, v], [0, v]], [0.7, 0.7, 0.5, 0.5]);
    // The end walls and what is left between the top of the walls and the eaves, closed right up to the roof and seen from both sides.
    const { ix, iz } = gableWalls(g), eh = g.h * (1 - iz / hz), w = 1 / SCALE[g.wall];
    col.set(g.wallTint).multiplyScalar(LOOK[g.wall].lift); all.layer = L.wall;
    const face = (pts: number[][], uv: number[][], nx: number, nz: number) => {
      for (const s of [1, -1]) {
        const o = wall.p.n / 3, q = s > 0 ? 0.95 : 0.7;
        const at = N(nx * s, 0, nz * s);
        pts.forEach((v, i) => { wall.p.push3(v[0], v[1], v[2]); wall.n.push3(at[0], at[1], at[2]); wall.u.push3(uv[i][0] * w, uv[i][1] * w, wall.layer); wall.c.push3(col.r * q, col.g * q, col.b * q); });
        if (wall.lamps) { const [a, b] = wall.lamps.pick([pts[0], pts[1], pts[pts.length - 2], pts[pts.length - 1]], at[0], at[1], at[2]); for (let i = 0; i < pts.length; i++) wall.l.push2(a, b); }
        for (let i = 1; i < pts.length - 1; i++) if (s > 0) wall.i.push(o, o + i, o + i + 1); else wall.i.push(o, o + i + 1, o + i);
      }
    };
    const end: [number, number][] = [[iz, 0], [-iz, 0], [-iz, eh], [0, g.h], [iz, eh]];
    face(end.map(([z, y]) => W(e * ix, y, e * z)), end.map(([z, y]) => [iz - z, y]), e, 0);
    face([W(-e * ix, 0, e * iz), W(e * ix, 0, e * iz), W(e * ix, eh, e * iz), W(-e * ix, eh, e * iz)], [[0, 0], [ix * 2, 0], [ix * 2, eh], [0, eh]], 0, e);
    // bargeboard
    col.set("#7d7466"); all.layer = L.under;
    for (const f of [1, -1]) {
      const a = W(e * hx, -0.06, f * hz), b = W(e * hx, g.h - 0.06, 0), d = W(e * hx, g.h + t, 0), h = W(e * hx, t, f * hz);
      quad(under, e * f > 0 ? [a, b, d, h] : [h, d, b, a], N(e, 0, 0), [[0, 0], [v, 0], [v, 0.1], [0, 0.1]], [1, 1, 1, 1]);
    }
  }
}

/** Milliseconds of work at a time, so menus keep moving while a map is put together. */
const SLICE = 10;

/** Rough stone slabs look like the boulders beside them. */
const skin = (m: MatId): TexName => (m === "stone" ? "boulder" : m);

/** Which building textures a map needs: those of the walls, and those of rocks and trees. */
export function surfacesOf(map: GameMap): { walls: TexName[]; nature: TexName[] } {
  const walls = new Set<TexName>(["planks"]), nature: TexName[] = [];
  for (const b of map.boxes) if (b.vis) walls.add(skin(b.mat));
  for (const g of map.gables) { walls.add(skin(g.mat)); walls.add(skin(g.wall)); }
  if (map.rocks.length) nature.push("boulder");
  if (map.trees.length) nature.push("bark");
  return { walls: [...walls].sort(), nature };
}

/**
 * One material for everything built: all wall textures sit in one stack and every corner says which it wants, so a
 * whole neighbourhood is one draw call instead of one per texture.
 */
function wallMaterial(tex: Textures, lamps: Lamps | null) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true }), names = tex.walls.names, normals = !!tex.walls.n;
  const look = names.map((n) => { const l = LOOK[n === "boulder" ? "stone" : (n as MatId)]; return new THREE.Vector2(l.rough, l.metal); });
  const is = (m: MatId) => { const i = names.indexOf(skin(m)); return i < 0 ? "false" : `abs(vT.z - ${i}.0) < 0.5`; };
  mat.onBeforeCompile = (s) => {
    s.uniforms.tWall = { value: tex.walls.d }; if (normals) s.uniforms.tWallN = { value: tex.walls.n }; s.uniforms.uLook = { value: look };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aTex; varying vec3 vT;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvT = aTex;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray tWall; ${normals ? "uniform sampler2DArray tWallN;" : ""} uniform vec2 uLook[${names.length}]; varying vec3 vT;
        ${normals ? `mat3 wallFrame(vec3 eye, vec3 N, vec2 uv) {
          vec3 q0 = dFdx(eye), q1 = dFdy(eye); vec2 a = dFdx(uv), b = dFdy(uv);
          vec3 p1 = cross(q1, N), p0 = cross(N, q0), T = p1*a.x + p0*b.x, B = p1*a.y + p0*b.y;
          float det = max(dot(T,T), dot(B,B)), k = det == 0.0 ? 0.0 : inversesqrt(det);
          return mat3(T*k, B*k, N);
        }` : ""}`)
      // The photographs are dark and stained. Evening them out lets the paint colour of each building show.
      .replace("#include <map_fragment>", `
        float layer = max(0.0, floor(vT.z + 0.5)); bool plain = vT.z < -0.5;
        vec4 wall = texture(tWall, vec3(vT.xy, layer));
        if (!plain) {
          diffuseColor *= wall;
          if (${is("plaster")}) diffuseColor.rgb = mix(vec3(0.40,0.39,0.37), diffuseColor.rgb*1.2, 0.42);
          else if (${is("concrete")}) diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3,0.5,0.2)))*vec3(1.03,1.0,0.95), diffuseColor.rgb, 0.3)*1.7+0.02;
        }
        vec2 finish = plain ? vec2(0.82, 0.08) : uLook[int(layer)];`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = finish.x;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = finish.y;");
    if (normals) s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_maps>", `
        vec3 bump = texture(tWallN, vec3(vT.xy, layer)).xyz*2.0 - 1.0; mat3 frame = wallFrame(-vViewPosition, normal, vT.xy);
        if (!plain) normal = normalize(frame*bump);`);
    noBulbs(s); if (lamps) lampLight(s, lamps);
  };
  mat.customProgramCacheKey = () => `walls-${!!lamps}-${normals}-${names}`;
  return mat;
}

/** Furniture and trim that nobody can make out from far away. */
const SMALL = new Set(["bed", "table", "shelf", "sofa", "barrel"]);

/**
 * Buildings, cut into squares so whole neighbourhoods behind the camera are skipped. Trim, frames and furniture
 * live in separate meshes that `update` switches off with distance.
 */
export function* makeStructures(map: GameMap, tex: Textures, detailRange: number, lamps: Lamps | null = null) {
  const AREA = map.size === "L" || map.size === "XL" ? 116 : 88, HALF = map.grid.half + 20;
  const group = new THREE.Group(), details: { mesh: THREE.Mesh; x: number; z: number; r: number }[] = [];
  const area = (x: number, z: number) => `${Math.floor((x + HALF) / AREA)},${Math.floor((z + HALF) / AREA)}`;
  const bufs = new Map<string, Buf>(), names = tex.walls.names, layer = (m: MatId) => names.indexOf(skin(m));
  const cell = (a: string, small = false) => { const k = `${a}|${small ? 1 : 0}`; let b = bufs.get(k); if (!b) bufs.set(k, (b = new Buf(lamps))); return b; };
  const get = (m: MatId, a: string, small = false) => { const b = cell(a, small); b.layer = layer(m); return b; };
  /** Where the corners of every light wooden thing are, so one can be folded away when it breaks. */
  const weak = new Map<number, { buf: Buf; from: number; to: number; at?: THREE.BufferAttribute; old?: Float32Array }[]>();
  // Hands back after a few milliseconds of work, however fast the device is.
  let due = performance.now() + SLICE, n = 0;
  const late = () => performance.now() > due, rested = () => { due = performance.now() + SLICE; };
  for (const b of map.boxes) {
    if (!b.vis) continue;
    if (++n % (lamps ? 25 : 200) === 0 && late()) { yield; rested(); }
    const small = !b.solid && b.hx * b.hy * b.hz < 0.4, buf = get(b.mat, area(b.x, b.z), small && !b.flat), from = buf.p.n;
    if (b.flat && !b.weak) { pushFlat(buf, b); continue; }
    pushBox(buf, b, map.height(b.x, b.z));
    if (b.weak) { let l = weak.get(b.weak); if (!l) weak.set(b.weak, (l = [])); l.push({ buf, from, to: buf.p.n }); }
  }
  for (const g of map.gables) { pushGable(cell(area(g.x, g.z)), layer, g); if (late()) { yield; rested(); } }

  const geo = new Geo();
  for (const p of map.props) {
    geo.clear().base.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z); prop(geo, p); pour(cell(area(p.x, p.z), SMALL.has(p.kind)), geo);
    if (late()) { yield; rested(); }
  }
  for (const l of map.ladders) {
    const h = l.y1 - l.y0, c = "#8b8f8c";
    // Local z points from the wall to whoever climbs.
    geo.clear().base.makeRotationY(Math.atan2(l.nx, l.nz)).setPosition(l.x, l.y0, l.z);
    for (const x of [-0.24, 0.24]) { geo.box(0.05, h, 0.035, c, x, h / 2, 0); for (let y = 0.5; y < h; y += 2.2) geo.box(0.035, 0.035, 0.14, "#6a6d6a", x, y, -0.07); }
    for (let y = 0.22; y < h - 0.05; y += 0.3) geo.cyl(0.015, 0.015, 0.46, "#a3a7a3", 0, y, 0, 0, 0, Math.PI / 2, 6);
    pour(cell(area(l.x, l.z)), geo);
  }

  const mat = wallMaterial(tex, lamps), where = new Map<Buf, THREE.BufferAttribute>();
  for (const [k, b] of bufs) {
    if (late()) { yield; rested(); }
    const small = k.endsWith("1"), g = new THREE.BufferGeometry(), at = b.p.done(3);
    where.set(b, at);
    g.setAttribute("position", at); g.setAttribute("normal", b.n.done(3)); g.setAttribute("aTex", b.u.done(3)); g.setAttribute("color", b.c.done(3));
    if (lamps) g.setAttribute("aLamp", new THREE.BufferAttribute(new Uint16Array(b.l.a.subarray(0, b.l.n)), 2));
    g.setIndex(b.i); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = !small; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    group.add(mesh);
    if (small) { const s = g.boundingSphere!; details.push({ mesh, x: s.center.x, z: s.center.z, r: s.radius }); }
  }
  // Only what can break is written to again. The scratch buffers go: the functions below would keep them all, as large as the map itself.
  const kept = new Set<THREE.BufferAttribute>();
  for (const l of weak.values()) for (const w of l) { w.at = where.get(w.buf)!; w.buf = NONE; kept.add(w.at); }
  for (const m of group.children) letGo((m as THREE.Mesh).geometry, kept);
  bufs.clear(); where.clear();

  let lx = 1e9, lz = 1e9, last = 1;
  const update = (x: number, z: number, zoom = 1) => {
    zoom = Math.round(Math.min(zoom, 4));
    if (zoom === last && Math.hypot(x - lx, z - lz) < 4) return;
    lx = x; lz = z; last = zoom;
    for (const d of details) d.mesh.visible = Math.hypot(d.x - x, d.z - z) - d.r < detailRange * zoom;
  };
  const setWeak = (id: number, gone: boolean) => {
    for (const w of weak.get(id) ?? []) {
      const a = w.at!.array as Float32Array;
      if (gone) { w.old ??= a.slice(w.from, w.to); for (let i = w.from; i < w.to; i++) a[i] = w.old[(i - w.from) % 3]; } else if (w.old) a.set(w.old, w.from);
      w.at!.addUpdateRange(w.from, w.to - w.from); w.at!.needsUpdate = true;
    }
  };
  return { group, update, setWeak };
}

export function prop(g: Geo, p: Prop) {
  const r = (i: number) => { const v = Math.sin(p.x * 12.9 + p.z * 78.2 + i * 37.7) * 43758.5; return v - Math.floor(v); };
  switch (p.kind) {
    case "sandbags": {
      const cols = ["#8d8262", "#9a8e6b", "#7f7557", "#a19472"], w = 0.62;
      for (let row = 0; row < 5; row++) {
        const n = Math.round(p.size / w) - (row % 2);
        for (let i = 0; i < n; i++) g.soft(w * 1.03, 0.25, 0.42, cols[Math.floor(r(row * 20 + i) * 4)], (i - (n - 1) / 2) * w, 0.1 + row * 0.205, (r(i + row * 7) - 0.5) * 0.07, 0, (r(i * 3 + row) - 0.5) * 0.16, 0, 0.55);
      }
      break;
    }
    case "barrel": {
      const c = ["#4f5d3c", "#6b3f2b", "#3d5361"][Math.floor(r(1) * 3)];
      g.cyl(0.3, 0.3, 0.9, c, 0, 0.45, 0, 0, 0, 0, 18, 0.35);
      for (const y of [0.02, 0.3, 0.6, 0.88]) g.cyl(0.318, 0.318, 0.035, c, 0, y, 0, 0, 0, 0, 18);
      g.cyl(0.05, 0.05, 0.03, "#2a2a28", 0.16, 0.915, 0);
      break;
    }
    case "hedgehog":
      for (let i = 0; i < 3; i++) for (const [a, b] of [[0.14, 0.02], [0.02, 0.14]]) g.add(new THREE.BoxGeometry(a, 1.75, b), "#4c4038", 0, 0.55, 0, i === 1 ? 0.95 : 0.6, (i * Math.PI * 2) / 3, i === 2 ? 0.7 : 0.35);
      break;
    case "truck": {
      const c = "#59633f", d = "#454d32", k = "#1c1d1a";
      // cargo canopy: arched canvas
      const arch: [number, number][] = [];
      for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; arch.push([Math.cos(a) * 1.1, 1.55 + Math.sin(a) * 0.55 + 0.35]); }
      const s = new THREE.Shape([new THREE.Vector2(1.1, 1.1), ...arch.map(([x, y]) => new THREE.Vector2(x, y)), new THREE.Vector2(-1.1, 1.1)]);
      const e = new THREE.ExtrudeGeometry(s, { depth: 4.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 });
      g.add(e, "#6c6b4c", -1.2, 0, 0, 0, Math.PI / 2, 0);
      for (let i = 0; i < 5; i++) g.box(0.04, 0.5, 2.26, d, -1.1 + i, 1.35, 0);
      g.box(4.4, 0.42, 2.24, c, 0.9, 1.0, 0, 0, 0, 0, 0.4);
      g.box(6.6, 0.2, 0.9, k, 0, 0.72, 0);
      g.soft(1.55, 1.35, 2.1, c, -2.05, 1.55, 0, 0, 0, 0, 0.12);
      g.soft(1.0, 0.75, 1.9, c, -3.1, 1.15, 0, 0, 0, 0, 0.14);
      g.box(0.05, 0.55, 1.75, "#23303a", -2.84, 1.86, 0, 0, 0, -0.12);
      for (const z of [-1, 1]) g.box(0.75, 0.48, 0.04, "#23303a", -2.05, 1.88, z * 1.045);
      for (const z of [-0.7, 0.7]) { g.cyl(0.11, 0.11, 0.06, "#cfcab8", -3.62, 1.2, z, 0, 0, Math.PI / 2, 12); }
      for (let i = 0; i < 5; i++) g.box(0.04, 0.4, 0.06, k, -3.61, 1.12, -0.3 + i * 0.15);
      g.box(0.16, 0.2, 2.1, d, -3.65, 0.72, 0);
      for (const x of [-2.75, 1.1, 2.3]) for (const z of [-1, 1]) {
        g.cyl(0.48, 0.48, 0.3, "#1b1b19", x, 0.48, z * 0.92, Math.PI / 2, 0, 0, 20);
        g.cyl(0.24, 0.24, 0.32, "#555c44", x, 0.48, z * 0.92, Math.PI / 2, 0, 0, 12);
        g.box(1.1, 0.06, 0.42, d, x, 1.02, z * 0.93);
      }
      break;
    }
    case "radar": {
      g.cyl(1.9, 2.1, 1.2, "#b9b6aa", 0, 0.6, 0, 0, 0, 0, 20, 0.35);
      g.cyl(0.5, 0.7, 2.6, "#d2d0c6", 0, 2.4, 0, 0, 0, 0, 14);
      g.box(1.3, 0.9, 0.9, "#c3c1b6", 0, 3.9, 0);
      const pts: THREE.Vector2[] = [];
      for (let i = 0; i <= 12; i++) { const x = (i / 12) * 3.2; pts.push(new THREE.Vector2(x, x * x * 0.1)); }
      for (let i = 12; i >= 0; i--) { const x = (i / 12) * 3.2; pts.push(new THREE.Vector2(x, x * x * 0.1 - 0.08)); }
      g.add(new THREE.LatheGeometry(pts, 32), "#dcdad0", 0, 4.6, 0.7, 0.95, 0, 0);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.28; g.add(new THREE.CylinderGeometry(0.03, 0.03, 2.7, 6), "#8f8d84", Math.cos(a) * 0.95, 4.6 + 1.05 * Math.cos(0.95) - Math.sin(a) * 0.78, 0.7 + 1.05 * Math.sin(0.95) + Math.sin(a) * 0.55, 0.95 - Math.sin(a) * 0.68, 0, Math.cos(a) * 0.72); }
      g.cyl(0.16, 0.12, 0.4, "#6b6a63", 0, 4.6 + 2.2 * Math.cos(0.95), 0.7 + 2.2 * Math.sin(0.95), 0.95);
      break;
    }
    case "mast": {
      const H = 18, w = 0.55, c1 = "#b4493a", c2 = "#d8d5ca";
      for (let i = 0; i < 9; i++) {
        const y = i * 2, c = Math.floor(i / 2) % 2 ? c2 : c1;
        for (const x of [-w, w]) for (const z of [-w, w]) g.box(0.07, 2, 0.07, c, x, y + 1, z);
        for (const s of [-1, 1]) {
          const dir = i % 2 ? 1 : -1, l = Math.hypot(2, w * 2), a = Math.atan2(w * 2, 2) * dir;
          g.box(0.04, l, 0.04, c, 0, y + 1, s * w, 0, 0, a); g.box(0.04, l, 0.04, c, s * w, y + 1, 0, a, 0, 0);
        }
      }
      for (const [y, x, z] of [[H - 1, 0.8, 0], [H - 2.5, -0.8, 0.2], [H - 4, 0, 0.8]]) g.cyl(0.35, 0.35, 0.2, "#dedcd2", x, y, z, Math.PI / 2, x * 1.6, 0, 16);
      g.cyl(0.02, 0.03, 3, "#8c8a82", 0, H + 1.5, 0, 0, 0, 0, 6);
      g.box(1.6, 0.4, 1.6, "#a9a69b", 0, 0.1, 0);
      break;
    }
    case "silo":
      g.cyl(2.3, 2.3, 8.2, "#a9aca4", 0, 4.1, 0, 0, 0, 0, 28, 0.3);
      for (let i = 0; i < 8; i++) g.cyl(2.35, 2.35, 0.08, "#888b84", 0, 0.6 + i, 0, 0, 0, 0, 28);
      g.add(new THREE.SphereGeometry(2.34, 28, 8, 0, 6.2832, 0, Math.PI / 2), "#8b5e4a", 0, 8.2, 0, 0, 0, 0, new THREE.Vector3(1, 0.62, 1));
      for (const x of [-0.22, 0.22]) g.box(0.05, 8.4, 0.05, "#6c6e68", x, 4.2, 2.45);
      for (let i = 0; i < 24; i++) g.box(0.44, 0.03, 0.03, "#6c6e68", 0, 0.4 + i * 0.34, 2.45);
      break;
    case "hay":
      g.cyl(0.72, 0.72, 1.25, "#b39a5a", 0, 0.7, 0, Math.PI / 2, 0, 0, 22, 0.35);
      for (const s of [-1, 1]) for (const q of [0.55, 0.36, 0.17]) g.add(new THREE.TorusGeometry(q, 0.02, 4, 18), "#8d7640", 0, 0.7, s * 0.63);
      break;
    case "bed":
      for (const x of [-0.98, 0.98]) { g.box(0.05, 0.85, 0.95, "#5a5f55", x, 0.42, 0); }
      g.box(1.95, 0.06, 0.92, "#4c5048", 0, 0.28, 0);
      g.soft(1.9, 0.18, 0.88, "#9b9a83", 0, 0.42, 0, 0, 0, 0, 0.2);
      g.soft(1.25, 0.1, 0.92, "#5d6446", 0.3, 0.51, 0, 0, 0, 0, 0.25);
      g.soft(0.36, 0.13, 0.6, "#cfcab8", -0.72, 0.55, 0, 0, 0, 0, 0.5);
      break;
    case "table":
      g.box(1.4, 0.06, 0.8, "#8a6b48", 0, 0.75, 0);
      for (const x of [-0.62, 0.62]) for (const z of [-0.32, 0.32]) g.box(0.07, 0.74, 0.07, "#6f5538", x, 0.37, z);
      g.box(0.3, 0.02, 0.22, "#c9c4b0", 0.2, 0.79, 0.1, 0, 0.4, 0);
      g.cyl(0.04, 0.035, 0.1, "#b7b2a2", -0.3, 0.83, -0.1);
      break;
    case "shelf":
      for (const x of [-0.78, 0.78]) g.box(0.05, 1.9, 0.48, "#6f7568", x, 0.95, 0);
      for (const y of [0.1, 0.65, 1.2, 1.8]) g.box(1.56, 0.04, 0.48, "#7c8274", 0, y, 0);
      for (let i = 0; i < 6; i++) g.box(0.24 + r(i) * 0.14, 0.18 + r(i + 9) * 0.18, 0.3, ["#7a5c3a", "#55603f", "#8b8671"][i % 3], -0.5 + (i % 3) * 0.48, (i < 3 ? 0.67 : 1.22) + 0.14, 0);
      break;
    case "lamp":
      g.cyl(0.06, 0.1, 5.8, "#5b5f58", 0, 2.9, 0, 0, 0, 0, 8);
      g.box(1.3, 0.07, 0.07, "#5b5f58", 0.55, 5.75, 0); g.soft(0.6, 0.12, 0.24, "#3f423c", 1.15, 5.68, 0, 0, 0, 0, 0.3); g.box(0.45, 0.02, 0.16, "#efe6c4", 1.15, 5.61, 0);
      break;
    case "car": {
      const c = new THREE.Color(p.size), k = "#1c1d1a", glass = "#1d272b";
      g.soft(4.15, 0.62, 1.72, c, 0, 0.62, 0, 0, 0, 0, 0.12); g.soft(2.25, 0.62, 1.5, c, 0.2, 1.1, 0, 0, 0, 0, 0.3);
      g.box(0.05, 0.42, 1.32, glass, -0.86, 1.13, 0, 0, 0, -0.5); g.box(0.05, 0.4, 1.3, glass, 1.26, 1.13, 0, 0, 0, 0.45);
      for (const z of [-1, 1]) { g.box(0.86, 0.34, 0.03, glass, -0.28, 1.16, z * 0.74); g.box(0.74, 0.34, 0.03, glass, 0.66, 1.16, z * 0.74); g.box(0.1, 0.12, 0.34, "#d6d2c0", -2.03, 0.72, z * 0.58); g.box(0.06, 0.1, 0.3, "#8a2f26", 2.06, 0.74, z * 0.6); }
      g.box(0.14, 0.16, 1.7, "#4a4d4a", -2.08, 0.44, 0); g.box(0.14, 0.16, 1.7, "#4a4d4a", 2.08, 0.44, 0); g.box(3.4, 0.2, 1.4, k, 0, 0.32, 0);
      // some have lost a wheel
      for (const [i, x, z] of [[0, -1.28, 1], [1, 1.28, 1], [2, -1.28, -1], [3, 1.28, -1]]) { if (r(i) < 0.14) continue; g.cyl(0.33, 0.33, 0.24, "#1b1b19", x, 0.33, z * 0.76, Math.PI / 2, 0, 0, 16); g.cyl(0.18, 0.18, 0.26, "#77797a", x, 0.33, z * 0.76, Math.PI / 2, 0, 0, 10); }
      break;
    }
    case "tank": {
      const c = "#5c6444", d = "#444b34", k = "#23241f";
      for (const z of [-1.25, 1.25]) {
        g.soft(6.1, 0.95, 0.62, k, 0, 0.52, z, 0, 0, 0, 0.35); g.box(6.2, 0.07, 0.72, d, 0, 1.06, z);
        for (let i = 0; i < 6; i++) g.cyl(0.36, 0.36, 0.66, "#585b48", -2.2 + i * 0.88, 0.42, z, Math.PI / 2, 0, 0, 14);
      }
      g.box(5.6, 0.62, 2.1, c, 0.1, 0.95, 0, 0, 0, 0, 0.3); g.box(1.3, 0.1, 2.1, c, -2.75, 1.05, 0, 0, 0, 0.42);
      g.soft(2.9, 0.78, 2.25, c, 0.4, 1.66, 0, 0, 0, 0, 0.3); g.cyl(0.36, 0.4, 0.22, d, 0.8, 2.12, 0.45); g.cyl(0.09, 0.11, 3.9, d, -2.9, 1.76, 0, 0, 0, Math.PI / 2, 12); g.cyl(0.15, 0.15, 0.5, d, -4.6, 1.76, 0, 0, 0, Math.PI / 2, 12);
      g.box(0.9, 0.3, 1.9, d, 2.25, 1.75, 0); for (const z of [-0.7, 0.7]) g.cyl(0.13, 0.13, 0.5, "#6b4a33", 2.95, 1.2, z, 0, 0, Math.PI / 2, 10);
      break;
    }
    case "logs":
      for (const [y, z] of [[0.22, -0.6], [0.22, -0.2], [0.22, 0.2], [0.22, 0.6], [0.56, -0.4], [0.56, 0], [0.56, 0.4], [0.9, -0.2], [0.9, 0.2]]) { g.cyl(0.2, 0.21, 4.2 + r(y * 9 + z) * 0.3, "#6d5640", 0, y, z, 0, 0, Math.PI / 2, 10); for (const s of [-1, 1]) g.cyl(0.18, 0.18, 0.02, "#c2a278", s * 2.24, y, z, 0, 0, Math.PI / 2, 10); }
      for (const x of [-1.5, 1.5]) for (const z of [-0.88, 0.88]) g.box(0.1, 1.2, 0.1, "#7d6244", x, 0.6, z);
      break;
    case "cooling": {
      // The waist of the tower lies high up, and it stands on slanted legs with air between them.
      const R = (y: number) => 8.6 * Math.sqrt(1 + ((y - 27) / 22.5) ** 2), out: THREE.Vector2[] = [], n = 14;
      for (let i = 0; i <= n; i++) { const y = 2.6 + (i / n) * 33.4; out.push(new THREE.Vector2(R(y), y)); }
      for (let i = n; i >= 0; i -= 2) { const y = 2.6 + (i / n) * 33.4; out.push(new THREE.Vector2(R(y) - 0.45, y)); }
      g.add(new THREE.LatheGeometry(out, 36), "#c9c6ba", 0, 0, 0, 0, 0, 0, 1, 0.25);
      for (const [y, c] of [[33.2, "#a8513f"], [35.6, "#8f8c83"]] as const) g.add(new THREE.CylinderGeometry(R(y + 0.5) + 0.06, R(y - 0.5) + 0.06, 1, 36, 1, true), c, 0, y, 0);
      for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; g.box(0.34, 3.1, 0.34, "#b5b1a6", Math.cos(a) * 12.8, 1.2, Math.sin(a) * 12.8, 0, -a, i % 2 ? 0.2 : -0.2); }
      g.cyl(13.4, 13.6, 0.7, "#8f8c83", 0, 0.1, 0, 0, 0, 0, 36);
      break;
    }
    case "dome": {
      const pts: THREE.Vector2[] = []; for (let i = 0; i <= 9; i++) { const a = (i / 9) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(0.001, Math.cos(a) * 10.6), 2 + Math.sin(a) * 6.4)); }
      g.cyl(10.6, 10.6, 2.2, "#c3c1b6", 0, 0.9, 0, 0, 0, 0, 36); g.cyl(10.85, 10.85, 0.4, "#b98b2f", 0, 1.9, 0, 0, 0, 0, 36); g.add(new THREE.LatheGeometry(pts, 36), "#dcdad0");
      for (let i = 0; i < 4; i++) for (let k = 0; k < 6; k++) { const a = ((k + 0.5) / 6) * (Math.PI / 2); g.box(1.8, 0.12, 0.16, "#a9a79c", Math.cos((i * Math.PI) / 2) * Math.cos(a) * 10.65, 2 + Math.sin(a) * 6.45, -Math.sin((i * Math.PI) / 2) * Math.cos(a) * 10.65, 0, (i * Math.PI) / 2, Math.PI / 2 + a * 0.85 - 0.1); }
      g.cyl(0.5, 0.7, 1, "#8f8c83", 0, 8.7, 0);
      break;
    }
    case "chimney":
      for (let i = 0; i < 8; i++) g.cyl(1.55 - i * 0.075, 1.625 - i * 0.075, 5, i > 3 && i % 2 ? "#a8432f" : "#d3d1c8", 0, 2.5 + i * 5, 0, 0, 0, 0, 20);
      g.cyl(1.9, 2.1, 1, "#8f8c83", 0, 0.3, 0, 0, 0, 0, 20); g.cyl(1.25, 1.25, 0.3, "#3a3a36", 0, 40, 0, 0, 0, 0, 20);
      break;
    case "airliner": {
      const skin = "#e2e0d6", trim = "#3d5566", dark = "#22292d";
      const hull = [[-15.4, 0.05, -0.35], [-15, 0.6, -0.3], [-14, 1.15, -0.15], [-12.2, 1.6, 0], [-10, 1.72, 0], [7, 1.72, 0], [11, 1.3, 0.35], [15, 0.3, 0.9]];
      for (let i = 1; i < hull.length; i++) { const [x0, r0, y0] = hull[i - 1], [x1, r1, y1] = hull[i], l = x1 - x0; g.add(new THREE.CylinderGeometry(r1, r0, Math.hypot(l, y1 - y0) + 0.02, 20, 1, true), skin, (x0 + x1) / 2, 3.2 + (y0 + y1) / 2, 0, 0, 0, -Math.PI / 2 + Math.atan2(y1 - y0, l)); }
      for (const s of [-1, 1]) {
        g.box(24, 0.28, 0.05, trim, -1, 3.0, s * 1.71); for (let i = 0; i < 22; i++) g.box(0.34, 0.42, 0.05, dark, -10.4 + i * 0.86, 3.62, s * 1.675, s * -0.24);
        g.box(0.95, 1.7, 0.06, "#c9c6ba", -11.4, 3.2, s * 1.62); g.box(0.9, 0.5, 0.9, dark, -13.5, 4.02, s * 0.5, s * 0.5, 0, 0.5);
        g.add(new THREE.BoxGeometry(4.6, 0.36, 7.4), "#c9c8be", 0.8, 2.25, s * 4.4, s * -0.05, s * 0.38, 0); g.add(new THREE.BoxGeometry(2.7, 0.24, 6.6), "#c9c8be", 3.4, 2.56, s * 10.6, s * -0.05, s * 0.38, 0); g.box(1.6, 1.3, 0.12, trim, 4.9, 3.3, s * 13.8, 0, 0, -0.3);
        g.cyl(0.78, 0.7, 3.2, "#b8b7ad", 0.4, 1.35, s * 5, 0, 0, Math.PI / 2, 18); g.cyl(0.66, 0.66, 0.1, dark, -1.2, 1.35, s * 5, 0, 0, Math.PI / 2, 18); g.box(1.8, 0.7, 0.2, "#b8b7ad", 0.6, 2.0, s * 5);
        g.add(new THREE.BoxGeometry(1.9, 0.18, 4.4), "#c9c8be", 14, 4.4, s * 2.3, 0, s * 0.32, 0); g.cyl(0.55, 0.55, 0.42, "#1b1b19", 2.4, 0.55, s * 1.9, Math.PI / 2, 0, 0, 16); g.cyl(0.12, 0.12, 1.6, "#8b8f8c", 2.4, 1.3, s * 1.6);
      }
      g.box(3, 5.2, 0.3, trim, 13.6, 7, 0, 0, 0, -0.38); g.box(1.7, 0.5, 0.32, "#b98b2f", 14.7, 8.6, 0, 0, 0, -0.38); g.cyl(0.4, 0.4, 0.4, "#1b1b19", -11.8, 0.4, 0, Math.PI / 2, 0, 0, 14); g.cyl(0.1, 0.1, 1.5, "#8b8f8c", -11.8, 1.1, 0);
      break;
    }
    case "missile": {
      const c = "#59633f", d = "#454d32", k = "#1c1d1a";
      g.box(7.4, 0.32, 2.1, d, 0, 0.95, 0); g.soft(1.7, 1.3, 2.3, c, -2.8, 1.75, 0, 0, 0, 0, 0.12); g.box(0.06, 0.55, 1.9, "#23303a", -3.66, 1.95, 0, 0, 0, -0.1); g.box(1, 0.9, 2.2, c, -1.4, 1.5, 0); g.box(0.2, 0.3, 2.3, d, -3.75, 0.85, 0);
      for (const x of [-2.7, -1.2, 1.3, 2.7]) for (const z of [-0.95, 0.95]) { g.cyl(0.55, 0.55, 0.4, k, x, 0.55, z, Math.PI / 2, 0, 0, 16); g.cyl(0.24, 0.24, 0.42, "#555c44", x, 0.55, z, Math.PI / 2, 0, 0, 10); }
      for (const z of [-0.56, 0.56]) for (const y of [0, 0.98]) { g.cyl(0.45, 0.45, 5, y ? c : d, 1.3, 1.75 + y, z, 0, 0, Math.PI / 2 - 0.09, 16); g.cyl(0.47, 0.47, 0.14, "#8a8d6a", -1.2, 1.54 + y, z, 0, 0, Math.PI / 2 - 0.09, 16); g.cyl(0.47, 0.47, 0.14, "#8a8d6a", 3.8, 1.97 + y, z, 0, 0, Math.PI / 2 - 0.09, 16); }
      for (const x of [-0.4, 3]) g.box(0.2, 1.9, 2.1, d, x, 1.95, 0);
      break;
    }
    case "sofa": {
      const c = new THREE.Color(p.size), d = c.clone().multiplyScalar(0.8);
      g.soft(1.9, 0.36, 0.84, d, 0, 0.24, 0, 0, 0, 0, 0.15); for (const x of [-0.4, 0.4]) g.soft(0.76, 0.18, 0.66, c, x, 0.46, 0.06, 0, 0, 0, 0.3);
      g.soft(1.9, 0.5, 0.22, c, 0, 0.58, -0.32, -0.12, 0, 0, 0.25); for (const x of [-0.9, 0.9]) g.soft(0.2, 0.36, 0.84, c, x, 0.46, 0, 0, 0, 0, 0.3);
      break;
    }
  }
}
