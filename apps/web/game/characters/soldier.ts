import * as THREE from "three";
import { FLAG, clamp, lerp, smoothstep, wrapAngle, type GunId, type WeaponId } from "@dropzone/shared";
import { gunMaterial, guns } from "../weapons/models";
import { roundedBox } from "../world/geo";

/**
 * The rig is flat: every bone is posed directly in model space (facing -z), with two-bone IK for limbs.
 * That keeps feet planted, hands on the weapon, and the whole character in one draw call.
 */
const B = { hips: 0, spine: 1, chest: 2, head: 3, uaR: 4, faR: 5, hR: 6, uaL: 7, faL: 8, hL: 9, thR: 10, shR: 11, fR: 12, thL: 13, shL: 14, fL: 15 } as const;
const REST: [number, number, number][] = [
  [0, 0.96, 0], [0, 1.1, 0], [0, 1.28, 0], [0, 1.55, 0],
  [0.2, 1.44, 0], [0.2, 1.155, 0], [0.2, 0.895, 0], [-0.2, 1.44, 0], [-0.2, 1.155, 0], [-0.2, 0.895, 0],
  [0.1, 0.92, 0], [0.1, 0.5, 0], [0.1, 0.095, 0], [-0.1, 0.92, 0], [-0.1, 0.5, 0], [-0.1, 0.095, 0],
];
const UA = 0.285, FA = 0.26, TH = 0.42, SH = 0.405;

const FATIGUES = ["#6b6a49", "#5c6468", "#7a6b4c", "#5b4c3c", "#4c5a3f", "#57565a"];
const VESTS = ["#4a4d36", "#3b4247", "#5c4f36", "#3f352b", "#333f2f", "#38383c"];
const BANDS = ["#d9813a", "#6f9fc2", "#a9bf5c", "#c9594a", "#c7b36b", "#9a86b8"];

const V = THREE.Vector3, Q = THREE.Quaternion;
interface Ring { y: number; rx: number; rz: number; x?: number; z?: number; b: number; b2?: number; w?: number }

class Skin {
  p: number[] = []; n: number[] = []; c: number[] = []; cam: number[] = []; uv: number[] = []; si: number[] = []; sw: number[] = [];
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color: string, bone: (v: THREE.Vector3) => [number, number, number], camo: number) {
    const s = g.index ? g.toNonIndexed() : g, v = new V(), nm = new THREE.Matrix3().getNormalMatrix(m), c = new THREE.Color(color);
    for (let i = 0; i < s.attributes.position.count; i++) {
      v.fromBufferAttribute(s.attributes.position, i).applyMatrix4(m);
      const [a, b, w] = bone(v);
      this.p.push(v.x, v.y, v.z); this.uv.push(Math.atan2(v.x - REST[a][0], v.z) * 0.45 + a * 0.3, v.y * 1.9);
      this.si.push(a, b, 0, 0); this.sw.push(1 - w, w, 0, 0);
      v.fromBufferAttribute(s.attributes.normal, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.c.push(c.r, c.g, c.b); this.cam.push(camo);
    }
  }
  loft(rings: Ring[], seg: number, color: string, camo: number) {
    const pos: number[] = [], idx: number[] = [], w = seg + 1;
    for (const r of rings) for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push((r.x ?? 0) + Math.sin(a) * r.rx, r.y, (r.z ?? 0) + Math.cos(a) * r.rz); }
    const up = rings[1].y > rings[0].y;
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(...(up ? [a, b, c, b, d, c] : [a, c, b, b, c, d])); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const n = g.attributes.normal, v = new V();
    for (let j = 0; j < rings.length; j++) { const a = j * w, b = a + seg; v.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
    const find = (q: THREE.Vector3): [number, number, number] => { let k = 0, d = 9; rings.forEach((r, i) => { const e = Math.abs(r.y - q.y); if (e < d) { d = e; k = i; } }); const r = rings[k]; return [r.b, r.b2 ?? r.b, r.w ?? 0]; };
    this.add(g, new THREE.Matrix4(), color, find, camo);
  }
  part(g: THREE.BufferGeometry, color: string, bone: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, camo = 0) {
    this.add(g, new THREE.Matrix4().compose(new V(x, y, z), new Q().setFromEuler(new THREE.Euler(rx, ry, rz)), new V(1, 1, 1)), color, () => [bone, bone, 0], camo);
  }
  soft(w: number, h: number, d: number, color: string, bone: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, r = 0.35, camo = 0) { this.part(roundedBox(w, h, d, r, 3), color, bone, x, y, z, rx, ry, rz, camo); }
}

const geoCache = new Map<number, THREE.BufferGeometry>();
function bodyGeo(slot: number) {
  const hit = geoCache.get(slot);
  if (hit) return hit;
  const s = new Skin(), cloth = FATIGUES[slot % 6], vest = VESTS[slot % 6], band = BANDS[slot % 6], strap = "#2b2c24", boot = "#2e2720", glove = "#2a2b27", dark = "#1f201d";
  // jacket and trousers seat
  s.loft([
    { y: 0.84, rx: 0.13, rz: 0.1, b: B.hips }, { y: 0.9, rx: 0.168, rz: 0.122, b: B.hips }, { y: 0.98, rx: 0.168, rz: 0.118, b: B.hips }, { y: 1.04, rx: 0.155, rz: 0.108, b: B.hips, b2: B.spine, w: 0.5 },
    { y: 1.12, rx: 0.155, rz: 0.108, b: B.spine }, { y: 1.2, rx: 0.165, rz: 0.115, b: B.spine, b2: B.chest, w: 0.5 }, { y: 1.29, rx: 0.18, rz: 0.122, b: B.chest }, { y: 1.38, rx: 0.19, rz: 0.12, b: B.chest },
    { y: 1.45, rx: 0.17, rz: 0.1, b: B.chest }, { y: 1.49, rx: 0.11, rz: 0.08, b: B.chest }, { y: 1.52, rx: 0.07, rz: 0.07, b: B.chest },
  ], 18, cloth, 1);
  s.loft([{ y: 1.005, rx: 0.172, rz: 0.124, b: B.hips }, { y: 1.03, rx: 0.174, rz: 0.126, b: B.hips }, { y: 1.05, rx: 0.17, rz: 0.122, b: B.hips }], 18, strap, 0);
  // plate carrier
  s.loft([
    { y: 1.09, rx: 0.165, rz: 0.12, b: B.spine }, { y: 1.095, rx: 0.188, rz: 0.142, b: B.spine }, { y: 1.2, rx: 0.196, rz: 0.15, b: B.spine, b2: B.chest, w: 0.5 },
    { y: 1.3, rx: 0.2, rz: 0.152, b: B.chest }, { y: 1.39, rx: 0.182, rz: 0.142, b: B.chest }, { y: 1.41, rx: 0.15, rz: 0.12, b: B.chest },
  ], 18, vest, 0.35);
  s.soft(0.27, 0.27, 0.05, vest, B.chest, 0, 1.28, -0.145, -0.04, 0, 0, 0.15, 0.35); s.soft(0.27, 0.3, 0.05, vest, B.chest, 0, 1.28, 0.14, 0, 0, 0, 0.15, 0.35);
  for (const x of [-0.12, 0.12]) s.soft(0.065, 0.05, 0.25, vest, B.chest, x, 1.455, 0, 0, 0, x > 0 ? -0.28 : 0.28, 0.2, 0.35);
  for (const x of [-0.092, 0, 0.092]) { s.soft(0.078, 0.13, 0.05, vest, B.spine, x, 1.17, -0.178, 0, 0, 0, 0.25, 0.35); s.soft(0.08, 0.04, 0.056, strap, B.spine, x, 1.225, -0.179, 0, 0, 0, 0.25); }
  s.soft(0.05, 0.11, 0.035, dark, B.chest, 0.1, 1.36, -0.165, 0, 0, 0, 0.2); s.soft(0.09, 0.05, 0.03, strap, B.chest, -0.07, 1.35, -0.165, 0, 0, 0, 0.2);
  // pack
  s.soft(0.31, 0.38, 0.17, vest, B.chest, 0, 1.27, 0.245, 0.05, 0, 0, 0.35, 0.6); s.soft(0.24, 0.19, 0.07, vest, B.chest, 0, 1.19, 0.34, 0.05, 0, 0, 0.35, 0.6);
  for (const x of [-0.08, 0.08]) s.soft(0.025, 0.39, 0.175, strap, B.chest, x, 1.27, 0.25, 0.05, 0, 0, 0.3);
  s.part(new THREE.CapsuleGeometry(0.055, 0.26, 4, 10), cloth, B.chest, 0, 1.49, 0.235, 0, 0, Math.PI / 2, 1);
  // belt kit
  s.soft(0.1, 0.12, 0.07, vest, B.hips, -0.175, 0.95, 0.03, 0, 0, 0, 0.3, 0.35); s.soft(0.12, 0.11, 0.07, vest, B.hips, 0.06, 0.96, 0.135, 0, 0, 0, 0.3, 0.35);
  // neck, balaclava, helmet
  s.loft([{ y: 1.46, rx: 0.082, rz: 0.08, b: B.chest, b2: B.head, w: 0.3 }, { y: 1.52, rx: 0.069, rz: 0.072, b: B.head }, { y: 1.57, rx: 0.066, rz: 0.074, b: B.head }], 12, "#34362e", 0);
  s.part(new THREE.SphereGeometry(1, 18, 14).scale(0.079, 0.112, 0.096), "#34362e", B.head, 0, 1.655, -0.008);
  s.soft(0.118, 0.042, 0.03, "#b98d6c", B.head, 0, 1.672, -0.088, 0, 0, 0, 0.4);
  s.soft(0.135, 0.05, 0.04, dark, B.head, 0, 1.674, -0.092, -0.05, 0, 0, 0.5); s.soft(0.12, 0.034, 0.02, "#46362a", B.head, 0, 1.674, -0.109, -0.05, 0, 0, 0.5);
  s.part(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.112, 0.118, 0.132), vest, B.head, 0, 1.692, 0.004, 0.06, 0, 0, 0.8);
  for (const x of [-1, 1]) { s.soft(0.03, 0.085, 0.09, vest, B.head, x * 0.099, 1.655, 0.018, 0, 0, 0, 0.35, 0.4); s.soft(0.012, 0.09, 0.012, strap, B.head, x * 0.078, 1.605, -0.03, 0.3, 0, x * 0.2, 0.3); }
  s.soft(0.04, 0.035, 0.022, dark, B.head, 0, 1.765, -0.118, -0.35, 0, 0, 0.2);
  s.loft([{ y: 1.722, rx: 0.1165, rz: 0.1365, z: 0.004, b: B.head }, { y: 1.748, rx: 0.109, rz: 0.128, z: 0.004, b: B.head }], 20, band, 0);
  // limbs
  for (const [side, ua, fa, h, th, sh, f] of [[1, B.uaR, B.faR, B.hR, B.thR, B.shR, B.fR], [-1, B.uaL, B.faL, B.hL, B.thL, B.shL, B.fL]] as const) {
    const x = side * 0.2, lx = side * 0.1;
    s.loft([
      { y: 1.5, rx: 0.036, rz: 0.042, x: x - side * 0.02, b: ua }, { y: 1.485, rx: 0.0696, rz: 0.072, x: x - side * 0.01, b: ua }, { y: 1.44, rx: 0.084, rz: 0.084, x, b: ua }, { y: 1.36, rx: 0.0744, rz: 0.0768, x, b: ua }, { y: 1.27, rx: 0.066, rz: 0.0696, x, b: ua },
      { y: 1.2, rx: 0.0612, rz: 0.0636, x, b: ua, b2: fa, w: 0.22 }, { y: 1.155, rx: 0.06, rz: 0.0636, x, b: ua, b2: fa, w: 0.5 }, { y: 1.11, rx: 0.0588, rz: 0.06, x, b: ua, b2: fa, w: 0.8 },
      { y: 1.04, rx: 0.0552, rz: 0.0576, x, b: fa }, { y: 0.95, rx: 0.0456, rz: 0.0492, x, b: fa }, { y: 0.915, rx: 0.048, rz: 0.0516, x, b: fa }, { y: 0.9, rx: 0.036, rz: 0.036, x, b: fa },
    ], 12, cloth, 1);
    s.loft([{ y: 1.39, rx: 0.0798, rz: 0.0822, x, b: ua }, { y: 1.35, rx: 0.0786, rz: 0.0816, x, b: ua }, { y: 1.315, rx: 0.0744, rz: 0.078, x, b: ua }], 12, band, 0);
    s.soft(0.085, 0.09, 0.03, vest, fa, x, 1.15, 0.048, 0, 0, 0, 0.5);
    s.loft([{ y: 0.93, rx: 0.036, rz: 0.038, x, b: h }, { y: 0.895, rx: 0.034, rz: 0.037, x, b: h }], 10, glove, 0);
    s.soft(0.042, 0.1, 0.085, glove, h, x, 0.845, -0.004, 0, 0, 0, 0.45); s.soft(0.038, 0.06, 0.07, glove, h, x - side * 0.012, 0.79, -0.012, 0, 0, side * 0.5, 0.5);
    s.soft(0.028, 0.07, 0.03, glove, h, x - side * 0.02, 0.85, -0.05, 0.4, 0, 0, 0.5);
    s.loft([
      { y: 0.95, rx: 0.0812, rz: 0.0986, x: lx * 0.85, b: th }, { y: 0.88, rx: 0.1021, rz: 0.116, x: lx * 0.95, b: th }, { y: 0.78, rx: 0.0986, rz: 0.109, x: lx, b: th }, { y: 0.66, rx: 0.087, rz: 0.094, x: lx, b: th },
      { y: 0.56, rx: 0.0766, rz: 0.0824, x: lx, b: th, b2: sh, w: 0.2 }, { y: 0.5, rx: 0.0731, rz: 0.08, x: lx, b: th, b2: sh, w: 0.5 }, { y: 0.44, rx: 0.0719, rz: 0.0766, x: lx, b: th, b2: sh, w: 0.82 },
      { y: 0.36, rx: 0.0731, rz: 0.08, x: lx, z: 0.008, b: sh }, { y: 0.27, rx: 0.0673, rz: 0.0719, x: lx, z: 0.006, b: sh }, { y: 0.22, rx: 0.0719, rz: 0.0766, x: lx, b: sh }, { y: 0.205, rx: 0.0522, rz: 0.058, x: lx, b: sh },
    ], 14, cloth, 1);
    s.soft(0.1, 0.13, 0.045, vest, sh, lx, 0.49, -0.066, 0, 0, 0, 0.55, 0.2);
    s.soft(0.045, 0.15, 0.12, cloth, th, lx + side * 0.082, 0.72, 0.01, 0, 0, 0, 0.3, 1);
    s.loft([{ y: 0.26, rx: 0.052, rz: 0.057, x: lx, b: sh }, { y: 0.18, rx: 0.052, rz: 0.057, x: lx, b: sh }, { y: 0.11, rx: 0.05, rz: 0.06, x: lx, b: sh, b2: f, w: 0.6 }, { y: 0.06, rx: 0.048, rz: 0.062, x: lx, b: f }], 12, boot, 0);
    s.soft(0.1, 0.085, 0.27, boot, f, lx, 0.052, -0.052, 0, 0, 0, 0.5); s.soft(0.108, 0.028, 0.285, dark, f, lx, 0.014, -0.052, 0, 0, 0, 0.3);
  }
  // holster
  s.soft(0.05, 0.17, 0.08, dark, B.thR, 0.195, 0.8, -0.01, 0.1, 0, 0, 0.25);

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(s.n, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(s.uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(s.c, 3)); g.setAttribute("aCamo", new THREE.Float32BufferAttribute(s.cam, 1));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(s.si, 4)); g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(s.sw, 4));
  geoCache.set(slot, g);
  return g;
}

let bodyMat: THREE.MeshStandardMaterial | null = null;
function material() {
  if (bodyMat) return bodyMat;
  const S = 256, cv = document.createElement("canvas"); cv.width = cv.height = S;
  const c = cv.getContext("2d")!;
  c.fillStyle = "#d2d2d2"; c.fillRect(0, 0, S, S);
  let seed = 41; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const [col, n, sz] of [["#a4a39a", 30, 22], ["#ece7d6", 24, 16], ["#7f8076", 26, 13]] as const) {
    c.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const x = r() * S, y = r() * S, a0 = r() * 6;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { c.beginPath(); for (let k = 0; k < 9; k++) { const a = a0 + (k / 9) * 6.283, d = sz * (0.55 + 0.6 * Math.abs(Math.sin(k * 2.3 + i))); c.lineTo(x + ox + Math.cos(a) * d * 1.35, y + oy + Math.sin(a) * d * 0.75); } c.fill(); }
    }
  }
  // weave
  const im = c.getImageData(0, 0, S, S);
  for (let i = 0; i < im.data.length; i += 4) { const x = (i / 4) % S, y = Math.floor(i / 4 / S), k = 0.92 + 0.08 * ((x + y) % 2) + (r() - 0.5) * 0.07; im.data[i] *= k; im.data[i + 1] *= k; im.data[i + 2] *= k; }
  c.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  bodyMat = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.88, metalness: 0.02 });
  bodyMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aCamo; varying float vCamo;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCamo = aCamo;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vCamo;").replace("#include <map_fragment>", "diffuseColor.rgb *= mix(vec3(0.9), texture2D(map, vMapUv).rgb*1.25, vCamo);");
  };
  return bodyMat;
}

let chuteGeo: THREE.BufferGeometry | null = null;
function parachute(slot: number) {
  if (!chuteGeo) {
    const cells = 14, rows = 6, w = 6.4, d = 2.5, p: number[] = [], c: number[] = [], idx: number[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cells * 4; i++) {
      const u = i / (cells * 4) - 0.5, v = j / rows - 0.5, a = u * 1.75, puff = Math.abs(Math.sin(u * cells * Math.PI)) * 0.13;
      const R = w / 1.75 + puff + 0.22 * Math.cos(v * 2.6);
      p.push(Math.sin(a) * R, Math.cos(a) * R - 0.4, v * d);
      const k = Math.floor((u + 0.5) * cells * 0.999), m = k % 5 === 0 ? 1 : 0;
      c.push(m, m, m);
    }
    const W = cells * 4 + 1;
    for (let j = 0; j < rows; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
    chuteGeo = new THREE.BufferGeometry();
    chuteGeo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); chuteGeo.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); chuteGeo.setIndex(idx); chuteGeo.computeVertexNormals();
  }
  const g = new THREE.Group();
  const col = new THREE.Color(BANDS[slot % 6]);
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, color: "#7c7a5c" });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uBand = { value: col };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 color; varying float vB;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvB = color.r;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vB; uniform vec3 uBand;").replace("#include <color_fragment>", "diffuseColor.rgb = mix(diffuseColor.rgb, uBand*0.8, smoothstep(0.4,0.6,vB));");
  };
  const canopy = new THREE.Mesh(chuteGeo, mat); canopy.castShadow = true;
  const lp: number[] = [];
  for (let i = 0; i <= 8; i++) for (const v of [-1, 1]) { const a = (i / 8 - 0.5) * 1.72, R = 6.4 / 1.75; lp.push(Math.sin(a) * R, Math.cos(a) * R - 0.35, v * 1.1, (i < 4 ? -1 : 1) * 0.2, 0.05, 0); }
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(lp, 3)), new THREE.LineBasicMaterial({ color: "#2b2b26" }));
  g.add(canopy, lines);
  g.position.y = 1.75;
  return g;
}

let spotParts: [THREE.PlaneGeometry, THREE.MeshBasicMaterial] | null = null;
function contactShadow() {
  if (spotParts) return spotParts;
  const cv = document.createElement("canvas"); cv.width = cv.height = 64;
  const c = cv.getContext("2d")!, g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, "rgba(0,0,0,0.62)"); g.addColorStop(0.5, "rgba(0,0,0,0.34)"); g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  return (spotParts = [new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })]);
}

export interface Pose {
  /** world velocity */
  vx: number; vz: number; vy: number;
  yaw: number; pitch: number; flags: number;
  /** 0 standing, 1 crouched, 2 lying down, and everything between while changing */
  stance: number;
  /** slope of the ground under someone lying down */
  tilt?: number;
  weapon: WeaponId; alive: boolean;
}

const t1 = new V(), t2 = new V(), t3 = new V(), t4 = new V(), mtx = new THREE.Matrix4(), q1 = new Q(), q2 = new Q(), q3 = new Q(), AXIS = new V(1, 0, 0), eul = new THREE.Euler();
const E = (x: number, y: number, z: number, o: THREE.EulerOrder = "YXZ") => q1.setFromEuler(eul.set(x, y, z, o));

/** weapons whose recoil takes a moment to settle */
const SLOW = new Set<WeaponId>(["fists", "shotgun", "scout", "sniper", "magnum"]);

export class Soldier {
  readonly group = new THREE.Group();
  /** tilts the whole body for falling and dying */
  private body = new THREE.Group();
  private mesh: THREE.SkinnedMesh;
  private bones: THREE.Bone[];
  private gun = new THREE.Mesh(new THREE.BufferGeometry(), gunMaterial);
  private chute: THREE.Group | null = null;
  private weapon: WeaponId = "fists";
  private phase = 0; private aim = 0; private run = 0; private ground = 1; private legYaw = 0; private dead = 0; private kick = 0; private clock = Math.random() * 10;
  private reload = 0; private heal = 0; private lean = 0; private strafe = 0; private busyAim = 0; private chuteOpen = 0; private vault = 0;
  /** fires on each footfall */
  onStep: (() => void) | null = null;
  readonly muzzle = new THREE.Vector3();

  private spot: THREE.Mesh | null = null;

  constructor(readonly slot: number, shadows = true, spot = false) {
    this.bones = REST.map(([x, y, z]) => { const b = new THREE.Bone(); b.position.set(x, y, z); return b; });
    this.mesh = new THREE.SkinnedMesh(bodyGeo(slot), material());
    this.mesh.add(...this.bones);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.gun.castShadow = shadows; this.mesh.receiveShadow = true;
    this.gun.visible = false; this.gun.frustumCulled = false;
    this.body.add(this.mesh, this.gun);
    this.group.add(this.body);
    if (spot) { this.spot = new THREE.Mesh(...contactShadow()); this.spot.rotation.x = -Math.PI / 2; this.spot.position.y = 0.05; this.group.add(this.spot); }
  }

  /** Call when this character fires. */
  shoot() { this.kick = 1; this.busyAim = 0.6; }

  private set(b: number, p: THREE.Vector3, q: THREE.Quaternion) { this.bones[b].position.copy(p); this.bones[b].quaternion.copy(q); }

  /** Places a two-segment limb. `pole` is where the joint bends to; `sign` is -1 for knees, 1 for elbows. */
  private limb(a: number, b: number, root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, sign: number) {
    const d = t1.copy(target).sub(root);
    let len = d.length();
    const max = (l1 + l2) * 0.998;
    if (len > max) { target.copy(root).addScaledVector(d, max / len); d.multiplyScalar(max / len); len = max; }
    d.divideScalar(len || 1);
    const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const side = t2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    const mid = t3.copy(root).addScaledVector(d, x).addScaledVector(side, h);
    const zAxis = t4.copy(side).multiplyScalar(sign);
    this.set(a, root, this.basis(mid.clone().sub(root).normalize().negate(), zAxis, q2));
    this.set(b, mid, this.basis(target.clone().sub(mid).normalize().negate(), zAxis, q2));
  }
  private basis(y: THREE.Vector3, zHint: THREE.Vector3, out: THREE.Quaternion) {
    const x = new V().crossVectors(y, zHint).normalize(), z = new V().crossVectors(x, y);
    return out.setFromRotationMatrix(mtx.makeBasis(x, y, z));
  }

  update(dt: number, s: Pose) {
    dt = Math.min(dt, 0.1);
    this.clock += dt;
    const ease = (v: number, to: number, r: number) => lerp(v, to, 1 - Math.exp(-r * dt));
    const f = s.flags, falling = !!(f & FLAG.FREEFALL), chute = !!(f & FLAG.CHUTE), gnd = !!(f & FLAG.GROUND);
    if (s.weapon !== this.weapon) {
      this.weapon = s.weapon;
      this.gun.visible = s.weapon !== "fists";
      if (s.weapon !== "fists") this.gun.geometry = guns()[s.weapon].geo;
    }
    const armed = this.weapon !== "fists", model = armed ? guns()[this.weapon as GunId] : null;
    const speed = Math.hypot(s.vx, s.vz), sprint = f & FLAG.SPRINT && speed > 4.8 ? 1 : 0;
    this.busyAim = Math.max(0, this.busyAim - dt);
    this.aim = ease(this.aim, f & FLAG.AIM || this.busyAim > 0 ? 1 : 0, 14);
    this.run = ease(this.run, sprint, 8);
    this.ground = ease(this.ground, gnd ? 1 : 0, gnd ? 18 : 10);
    this.reload = ease(this.reload, f & FLAG.RELOAD ? 1 : 0, 9);
    this.heal = ease(this.heal, f & FLAG.HEAL ? 1 : 0, 7);
    this.kick = Math.max(0, this.kick - dt * (SLOW.has(this.weapon) ? 3.4 : 9));
    this.dead = s.alive ? 0 : Math.min(1, this.dead + dt * 1.7);
    this.group.rotation.y = s.yaw;
    if (this.spot) this.spot.visible = gnd;

    // movement relative to facing: x right, z back
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), rx = s.vx * c - s.vz * n, rz = s.vx * n + s.vz * c;
    const moving = speed > 0.25 ? 1 : 0;
    let dir = moving ? Math.atan2(-rx, -rz) : 0, back = 1;
    if (Math.abs(dir) > 1.75) { dir = wrapAngle(dir + Math.PI); back = -1; }
    const pr = clamp(s.stance - 1, 0, 1), up = 1 - pr;
    if (pr > 0.4) dir = 0;
    this.legYaw += wrapAngle(dir - this.legYaw) * (1 - Math.exp(-10 * dt));
    this.lean = ease(this.lean, (-rz / 7) * 0.24 * up, 7); this.strafe = ease(this.strafe, (rx / 7) * 0.12 * up, 7);
    this.vault = ease(this.vault, f & FLAG.VAULT ? 1 : 0, 12);

    const cyc = speed < 2.4 ? lerp(1.15, 0.86, speed / 2.4) : lerp(0.86, 0.56, (speed - 2.4) / 4.4);
    const before = this.phase;
    if (moving && gnd) this.phase += (dt / cyc) * back;
    if (moving && gnd && Math.floor(before * 2) !== Math.floor(this.phase * 2)) this.onStep?.();

    const cr = Math.max(Math.min(1, s.stance) * up, this.vault * 0.85), amp = moving * this.ground * clamp(speed / 2, 0, 1), duty = lerp(0.62, 0.42, clamp((speed - 1.5) / 4.5, 0, 1));
    const stride = Math.min(speed * cyc * duty, lerp(1.0, 0.78, cr));
    const breathe = Math.sin(this.clock * 1.7) * 0.006;
    const bob = amp * (0.022 + 0.022 * this.run) * -Math.cos(this.phase * Math.PI * 4);
    const hips = new V(this.strafe * 0.12, 0.925 - cr * 0.36 - this.run * 0.03 + bob - (1 - this.ground) * 0.03, cr * 0.1);

    // Lying down turns the whole figure face down: its own "up" then points ahead and its front at the ground.
    const slope = (s.tilt ?? 0) * pr;
    this.body.rotation.set(-Math.PI / 2 * pr + slope, 0, 0);
    this.body.position.set(0, 0.19 * pr, 1.15 * pr).applyAxisAngle(AXIS, slope);
    if (this.dead > 0) { const k = this.dead, fall = k * k * (3 - 2 * k) * up; this.body.rotation.x += fall * 1.5; this.body.rotation.y = fall * 0.35; this.body.position.y += 0.13 * fall; }
    const inv = q3.copy(this.body.quaternion).invert();
    /** a point given relative to the feet, in the turned frame of the body */
    const flat = (x: number, y: number, z: number) => new V(x, y, z).sub(this.body.position).applyQuaternion(inv);

    // torso
    const stance = armed ? -0.42 * Math.max(this.aim, 0.55) * (1 - this.run * 0.6) : 0;
    const hipsQ = new Q().copy(E(-this.lean * 0.4, this.legYaw * 0.72, -this.strafe * 0.3));
    const tw = amp * Math.sin(this.phase * Math.PI * 2) * lerp(0.06, 0.16, this.run);
    const spineQ = new Q().copy(E(-this.lean * 0.9 - cr * 0.38 - this.run * 0.07 + pr * 0.14, this.legYaw * 0.3 + stance * 0.5 * up + tw * 0.4, -this.strafe + tw * pr));
    const pit = s.pitch * lerp(0.25, 0.55, this.aim) * lerp(1, 0.2, pr);
    const chestQ = new Q().copy(E(-this.lean * 1.05 - cr * 0.34 - this.run * 0.1 + pit + breathe - this.heal * 0.12 + pr * 0.24, stance * up + tw, -this.strafe * 1.1));
    const spine = new V(0, 0.14, 0).applyQuaternion(hipsQ).add(hips);
    const chest = new V(0, 0.18, 0).applyQuaternion(spineQ).add(spine);
    const at = (x: number, y: number, z: number) => new V(x, y - 1.28, z).applyQuaternion(chestQ).add(chest);
    this.set(B.hips, hips, hipsQ); this.set(B.spine, spine, spineQ); this.set(B.chest, chest, chestQ);
    const headP = at(0, 1.525, 0), headQ = new Q().copy(E(s.pitch * 0.75 - this.heal * 0.35 + pr * 1.25, stance * 0.12, -this.strafe * 0.3 + (armed ? -0.09 * this.aim : 0)));
    this.set(B.head, headP, headQ);

    // legs
    for (const [side, th, sh, ft] of [[1, B.thR, B.shR, B.fR], [-1, B.thL, B.shL, B.fL]] as const) {
      const root = new V(side * 0.1, -0.04, 0).applyQuaternion(hipsQ).add(hips);
      let ph = (this.phase + (side > 0 ? 0 : 0.5)) % 1; if (ph < 0) ph += 1;
      let along: number, lift: number, toe = 0;
      if (ph < duty) { along = lerp(0.5, -0.5, ph / duty); lift = 0; toe = ph > duty * 0.7 ? (-(ph / duty - 0.7) / 0.3) * 0.5 : 0; }
      else { const u = (ph - duty) / (1 - duty); along = lerp(-0.5, 0.5, smoothstep(0, 1, u)); lift = Math.sin(u * Math.PI) * lerp(0.1, 0.34, clamp((speed - 1.5) / 5, 0, 1)); toe = lerp(-0.75, 0.22, u); }
      const d = along * stride * amp, sy = Math.sin(this.legYaw), cy = Math.cos(this.legYaw);
      const wide = lerp(0.025, 0.055, cr), stag = (1 - amp) * (side > 0 ? 0.11 : -0.09) * (0.6 + cr);
      const foot = new V(side * (0.1 + wide * (1 - amp * 0.6)) - sy * d, 0.095 + lift * amp, -cy * d + stag + 0.02);
      if (this.ground < 0.98) foot.lerp(new V(side * 0.12, hips.y - 0.68 - side * 0.06, side * 0.16 + 0.04), (1 - this.ground) * 0.9);
      if (pr > 0) {
        // crawling: one knee at a time is drawn up to the side
        const pull = amp * Math.max(0, Math.sin((this.phase + (side > 0 ? 0 : 0.5)) * Math.PI * 2));
        foot.lerp(new V(side * (0.17 + pull * 0.1), 0.1 + pull * 0.26, 0.04), pr); toe = lerp(toe, -0.95, pr);
      }
      const pole = new V(-sy + side * (0.12 + cr * 0.35 + pr * 1.6), 0, -cy);
      this.limb(th, sh, root, foot, TH, SH, pole, -1);
      this.set(ft, foot, q2.setFromEuler(eul.set(toe * Math.max(amp, pr) + (1 - this.ground) * -0.5, this.legYaw - side * 0.14 * (1 - amp), 0, "YXZ")));
    }

    // weapon and arms
    const shR = at(0.19, 1.43, 0), shL = at(-0.19, 1.43, 0);
    const handR = new V(), handL = new V(), sw = Math.sin(this.phase * Math.PI * 2) * amp;
    if (armed && model) {
      const pistol = this.weapon === "pistol" || this.weapon === "magnum";
      const eye = at(0, 1.64, -0.02);
      const aimQ = new Q().copy(E(s.pitch + this.kick * 0.05, 0, 0));
      const aimP = (pistol ? new V(0.035, -0.085, -0.46) : new V(0.095, -0.135, -0.27)).add(new V(0, 0, this.kick * 0.035)).applyQuaternion(aimQ).add(eye);
      const lowQ = new Q().setFromEuler(eul.set(lerp(-0.5, 0.35, this.run) + sw * 0.03, lerp(pistol ? 0.15 : 0.62, pistol ? 0.3 : 1.05, this.run), lerp(0.1, 0.45, this.run), "YXZ"));
      const lowP = at(pistol ? 0.1 : 0.15, lerp(1.17, 1.21, this.run), pistol ? -0.3 : -0.24).add(new V(sw * 0.025 * (1 + this.run), Math.abs(sw) * 0.012, 0));
      const k = smoothstep(0, 1, this.aim * (1 - this.heal) * (1 - this.reload * 0.45));
      const gp = lowP.lerp(aimP, k), gq = lowQ.slerp(aimQ, k);
      if (this.reload > 0.01) gq.multiply(q2.setFromEuler(eul.set(0.3 * this.reload, 0, -0.35 * this.reload)));
      if (pr > 0) {
        const lie = smoothstep(0.15, 1, pr), aimed = Math.max(this.aim, 0.6) * (1 - moving * 0.5);
        gp.lerp(flat(lerp(0.2, 0.06, aimed) + sw * 0.05, lerp(0.16, 0.32, aimed) + clamp(s.pitch, -0.3, 0.5) * 0.12, (pistol ? -0.92 : -0.72) + this.kick * 0.04), lie);
        gq.slerp(new Q().copy(inv).multiply(E(clamp(s.pitch, -0.5, 0.7) * aimed + this.kick * 0.05, (1 - aimed) * 0.5, 0)), lie);
        if (this.reload > 0.01) gq.multiply(q2.setFromEuler(eul.set(0, 0, -0.4 * this.reload * lie)));
      }
      this.gun.position.copy(gp); this.gun.quaternion.copy(gq);
      this.muzzle.copy(model.muzzle).applyQuaternion(gq).add(gp);
      handR.set(0.012, -0.035, 0.035).applyQuaternion(gq).add(gp);
      handL.copy(model.fore).add(t1.set(-0.022, -0.02, 0.03)).applyQuaternion(gq).add(gp);
      if (this.reload > 0.01) {
        const cycle = (Math.sin(this.clock * 6.2) + 1) / 2, m = model.mag.clone().applyQuaternion(gq).add(gp), belt = at(-0.08, 1.08, -0.2);
        handL.lerp(m.lerp(belt, smoothstep(0.35, 0.85, cycle)), this.reload);
      }
      if (this.heal > 0.01) handL.lerp(at(0.16, 1.28 + Math.sin(this.clock * 5) * 0.05, -0.26), this.heal);
    } else {
      const guard = this.aim;
      const idle = 0.02 * Math.sin(this.clock * 1.7);
      for (const [h, side] of [[handR, 1], [handL, -1]] as const) {
        const sgn = sw * side * -1;
        const run = clamp(speed / 6, 0, 1), relax = at(side * (0.27 - run * 0.05), lerp(0.94, 1.12, run) + Math.abs(sgn) * run * 0.09 + idle * 0.3, -0.04 - run * 0.14 - sgn * lerp(0.16, 0.3, run));
        const up = at(side * 0.12, 1.42, side > 0 ? -0.26 - Math.sin(this.kick * Math.PI) * 0.32 : -0.34);
        h.copy(relax).lerp(up, guard);
        if (pr > 0) h.lerp(flat(side * 0.24, 0.07, -0.72 + sw * side * 0.16), pr);
        if (this.heal > 0.01) h.lerp(at(side * 0.06, 1.25 + side * Math.sin(this.clock * 5) * 0.04, -0.28), this.heal);
      }
    }
    if (chute) { handR.set(0.2, 2.02, -0.08); handL.set(-0.2, 2.02, -0.08); }
    if (falling) { const w = Math.sin(this.clock * 9) * 0.03; handR.set(0.62, 1.62 + w, -0.12); handL.set(-0.62, 1.62 - w, -0.12); }
    if (this.dead > 0) { const k = smoothstep(0.1, 0.8, this.dead); handR.lerp(at(0.55, 1.32, 0.12), k); handL.lerp(at(-0.42, 1.62, 0.1), k); }
    if (falling || chute || this.dead > 0.25) this.gun.visible = armed && this.dead > 0 && this.dead < 0.3;
    else this.gun.visible = armed;
    this.limb(B.uaR, B.faR, shR, handR, UA, FA, new V(lerp(0.55, 0.9, pr), lerp(-0.8, -0.35, pr), lerp(0.35, -0.5, pr)), 1);
    this.set(B.hR, handR, armed && !chute && !falling ? q2.copy(this.gun.quaternion).multiply(q1.setFromEuler(eul.set(-1.15, 0, 0))) : this.bones[B.faR].quaternion);
    this.limb(B.uaL, B.faL, shL, handL, UA, FA, new V(lerp(-0.6, -0.9, pr), lerp(-0.8, -0.35, pr), lerp(0.15, -0.5, pr)), 1);
    this.set(B.hL, handL, this.bones[B.faL].quaternion);

    if (falling) { this.body.rotation.x = -1.25; this.body.position.set(0, 0.75, 0.75); }
    this.chuteOpen = chute ? Math.min(1, this.chuteOpen + dt * 2.2) : Math.max(0, this.chuteOpen - dt * 2.5);
    if (this.chuteOpen > 0 && s.alive) {
      if (!this.chute) { this.chute = parachute(this.slot); this.group.add(this.chute); }
      const o = this.chuteOpen;
      this.chute.visible = true;
      if (chute) { this.chute.scale.set(0.25 + 0.75 * o, 0.5 + 0.5 * o, 0.3 + 0.7 * o); this.chute.rotation.set(this.lean * 0.5 + Math.sin(this.clock * 1.3) * 0.03, 0, this.strafe * -1.5 + Math.sin(this.clock) * 0.04); this.chute.position.y = 1.75; }
      else { this.chute.scale.set(o, o * 0.5, o); this.chute.rotation.x = 1.2 * (1 - o); this.chute.position.y = 1.75 * o; }
    } else if (this.chute) this.chute.visible = false;
  }
  /** World position of the muzzle after update(). */
  muzzleWorld(out: THREE.Vector3) { this.group.updateMatrixWorld(true); return this.body.localToWorld(out.copy(this.muzzle)); }
  dispose() { this.mesh.skeleton.dispose(); this.group.removeFromParent(); }
}
