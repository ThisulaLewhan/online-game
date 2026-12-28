import * as THREE from "three";
import { lerp } from "@dropzone/shared";

export type TexName = "grass" | "forest" | "dirt" | "rock" | "sand" | "boulder" | "plaster" | "concrete" | "planks" | "corrugated" | "roof" | "brick" | "metal" | "bark";
export const TERRAIN_LAYERS: TexName[] = ["grass", "forest", "dirt", "rock", "sand"];

export interface Textures {
  d: Record<string, THREE.Texture>;
  n: Record<string, THREE.Texture>;
  terrainD: THREE.DataArrayTexture;
  /** null when the quality tier does not use it */
  terrainN: THREE.DataArrayTexture | null;
  /** building surfaces, one on top of the other in the order of `names`. They belong to the map and go with it. */
  walls: { names: TexName[]; d: THREE.DataArrayTexture; n: THREE.DataArrayTexture | null };
}

const image = (url: string) => new Promise<HTMLImageElement>((ok, bad) => {
  const i = new Image();
  // Unpacked away from the page, or the first upload would stop it.
  i.onload = () => i.decode().then(() => ok(i), () => ok(i));
  i.onerror = () => bad(new Error(`Could not load ${url}`));
  i.src = url;
});

/** Ground layers are shared by every map. Building surfaces are fetched the first time a map uses them. */
const arrays = new Map<string, Promise<THREE.DataArrayTexture>>(), surfaces = new Map<string, Promise<THREE.Texture>>();

export async function loadTextures(progress: (f: number) => void, S: number, normals: boolean, groundNormals: boolean, { walls, nature }: { walls: TexName[]; nature: TexName[] }): Promise<Textures> {
  let done = 0;
  const jobs: Promise<unknown>[] = [], track = <T,>(p: Promise<T>) => { jobs.push(p.then(() => progress(++done / jobs.length))); return p; };
  const terrainD = track(ground("d", S)), terrainN = groundNormals ? track(ground("n", S)) : null, wallD = track(stack(walls, "d", 512)), wallN = normals ? track(stack(walls, "n", 512)) : null;
  const d: Textures["d"] = {}, n: Textures["n"] = {}, load = [];
  for (const name of nature) {
    load.push(track(surface(name, "d")).then((t) => { d[name] = t; }));
    if (normals) load.push(track(surface(name, "n")).then((t) => { n[name] = t; }));
  }
  await Promise.all(jobs); await Promise.all(load);
  return { d, n, terrainD: await terrainD, terrainN: await terrainN, walls: { names: walls, d: await wallD, n: await wallN } };
}

/** Starts the downloads nearly every map needs, before it is known what the map is made of. */
export function earlyTextures(S: number, normals: boolean, groundNormals: boolean, arena: boolean) {
  const quiet = (p: Promise<unknown>) => void p.catch(() => { /* reported by loadTextures */ });
  quiet(ground("d", S)); if (groundNormals) quiet(ground("n", S));
  for (const name of (arena ? ["planks", "concrete", "bark"] : ["planks", "concrete", "bark", "boulder", "plaster", "roof", "brick", "corrugated", "metal"]) as TexName[]) for (const suffix of normals ? ["d", "n"] as const : ["d"] as const) if (!asked.has(name + suffix)) quiet(picture(name, suffix));
}
/** Lets the page draw and answer taps between two pieces of work. */
export const breathe = () => new Promise<void>((r) => { const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler; if (s?.yield) void s.yield().then(r); else setTimeout(r, 0); });

function remember<T>(store: Map<string, Promise<T>>, k: string, make: () => Promise<T>) {
  let p = store.get(k);
  // A failed download must not be remembered, or one hiccup would break the map until the next reload.
  if (!p) { p = make(); store.set(k, p); p.catch(() => store.delete(k)); }
  return p;
}
/** pictures on their way, shared by whoever asks for them while they are */
const pictures = new Map<string, Promise<HTMLImageElement>>(), asked = new Set<string>();
const picture = (name: string, suffix: "d" | "n") => remember(pictures, name + suffix, () => { asked.add(name + suffix); return image(`/textures/${name}_${suffix}.webp`); });
const ground = (suffix: "d" | "n", S: number) => remember(arrays, `${suffix}${S}`, () => stack(TERRAIN_LAYERS, suffix, S));
/** Several pictures of one size as a single texture with layers. */
async function stack(names: TexName[], suffix: "d" | "n", S: number) {
  const imgs = await Promise.all(names.map((l) => picture(l, suffix)));
  for (const l of names) pictures.delete(l + suffix);
  const data = new Uint8Array(S * S * 4 * imgs.length);
  const cv = document.createElement("canvas"); cv.width = cv.height = S;
  const cx = cv.getContext("2d", { willReadFrequently: true })!;
  for (const [i, im] of imgs.entries()) { cx.drawImage(im, 0, 0, S, S); data.set(cx.getImageData(0, 0, S, S).data, i * S * S * 4); await breathe(); }
  const t = new THREE.DataArrayTexture(data, S, S, imgs.length);
  t.format = THREE.RGBAFormat;
  t.colorSpace = suffix === "d" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
const surface = (name: string, suffix: "d" | "n") => remember(surfaces, name + suffix, async () => {
  const t = new THREE.Texture(await picture(name, suffix));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (suffix === "d") t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
});

/** Top-down masks. R: road, G: contact shade, B: no grass. */
export function groundMask(map: import("@dropzone/shared").GameMap, size: number, R: number) {
  const cv = document.createElement("canvas"); cv.width = cv.height = R;
  const c = cv.getContext("2d")!, k = R / size, h = size / 2;
  c.fillStyle = "#000"; c.fillRect(0, 0, R, R);
  c.globalCompositeOperation = "lighter";
  c.lineCap = c.lineJoin = "round";
  const streets = map.roads.filter((r) => r.length === 2), roads = map.roads.filter((r) => r.length > 2);
  for (const [w, a] of [[8.5, 0.3], [6.5, 0.35], [4.6, 0.35]]) {
    c.strokeStyle = `rgba(255,0,0,${a})`; c.lineWidth = w * k;
    const all = new Path2D();
    for (const r of roads) r.forEach(([x, z], i) => (i ? all.lineTo((x + h) * k, (z + h) * k) : all.moveTo((x + h) * k, (z + h) * k)));
    c.stroke(all);
  }
  c.strokeStyle = "rgb(0,0,255)"; c.lineWidth = 5.4 * k;
  for (const r of roads) { c.beginPath(); r.forEach(([x, z], i) => (i ? c.lineTo((x + h) * k, (z + h) * k) : c.moveTo((x + h) * k, (z + h) * k))); c.stroke(); }
  c.strokeStyle = "rgba(255,0,0,0.62)"; c.lineWidth = 1.5 * k;
  for (const r of map.trails) { c.beginPath(); r.forEach(([x, z], i) => (i ? c.lineTo((x + h) * k, (z + h) * k) : c.moveTo((x + h) * k, (z + h) * k))); c.stroke(); }
  // City streets are straight, paved from edge to edge.
  c.lineCap = "butt"; c.strokeStyle = "rgb(255,0,255)"; c.lineWidth = 9.2 * k;
  for (const [a, b] of streets) { c.beginPath(); c.moveTo((a[0] + h) * k, (a[1] + h) * k); c.lineTo((b[0] + h) * k, (b[1] + h) * k); c.stroke(); }
  // A road that takes a bridge leaves no trace on the river bed.
  c.globalCompositeOperation = "source-over"; c.strokeStyle = "#000"; c.lineWidth = 13 * k;
  for (const b of map.bridges) { const l = Math.hypot(b.bx - b.ax, b.bz - b.az), t = Math.min(0.4, 7 / l); c.beginPath(); c.moveTo((lerp(b.ax, b.bx, t) + h) * k, (lerp(b.az, b.bz, t) + h) * k); c.lineTo((lerp(b.bx, b.ax, t) + h) * k, (lerp(b.bz, b.az, t) + h) * k); c.stroke(); }
  c.globalCompositeOperation = "lighter";
  // Nor on tarmac and other paving laid flat on the ground.
  c.fillStyle = "rgb(0,0,255)";
  for (const b of map.boxes) if (!b.solid && b.vis && b.hy < 0.2 && b.hx * b.hz > 12) { const x = [-1, 1, 1, -1], z = [-1, -1, 1, 1]; c.beginPath(); for (let i = 0; i < 4; i++) { const u = x[i] * b.hx, v = z[i] * b.hz; c[i ? "lineTo" : "moveTo"]((b.x + u * b.c + v * b.s + h) * k, (b.z - u * b.s + v * b.c + h) * k); } c.fill(); }
  // Nothing grows on the floor of a cave.
  c.strokeStyle = "rgb(0,0,255)"; c.lineWidth = 5.4 * k;
  for (const s of map.sites) if (s.kind === "cave") {
    c.beginPath();
    for (const [i, [x, z]] of [[-7.6, 0], [4.4, 0], [4.4, -6.6], [4.4, 5.4], [-0.8, 5.4], [-0.8, 0]].entries()) { const q: [number, number] = [(s.x + x * Math.cos(s.yaw) + z * Math.sin(s.yaw) + h) * k, (s.z - x * Math.sin(s.yaw) + z * Math.cos(s.yaw) + h) * k]; if (i) c.lineTo(...q); else c.moveTo(...q); }
    c.stroke();
  }
  const blob = (x: number, z: number, r: number, a: number) => {
    const px = (x + h) * k, pz = (z + h) * k; if (r * k < 0.7) return;
    const g = c.createRadialGradient(px, pz, 0, px, pz, r * k);
    g.addColorStop(0, `rgba(0,255,0,${a})`); g.addColorStop(1, "rgba(0,255,0,0)");
    c.fillStyle = g; c.fillRect(px - r * k, pz - r * k, r * k * 2, r * k * 2);
  };
  for (const t of map.trees) blob(t.x, t.z, (t.kind === 1 ? 4.2 : 3) * t.scale, 0.5);
  for (const r of map.rocks) blob(r.x, r.z, Math.max(r.sx, r.sz) * 1.7, 0.6);
  for (const b of map.boxes) {
    if (!b.solid || b.soft || b.y - b.hy > map.height(b.x, b.z) + 1.2) continue;
    c.save();
    c.translate((b.x + h) * k, (b.z + h) * k); c.rotate(-b.yaw);
    for (const [g, a] of [[1.1, 0.16], [0.6, 0.2], [0.25, 0.25]]) { c.fillStyle = `rgba(0,255,0,${a})`; c.fillRect((-b.hx - g) * k, (-b.hz - g) * k, (b.hx + g) * 2 * k, (b.hz + g) * 2 * k); }
    c.fillStyle = "rgb(0,0,255)"; c.fillRect((-b.hx - 0.25) * k, (-b.hz - 0.25) * k, (b.hx + 0.25) * 2 * k, (b.hz + 0.25) * 2 * k);
    c.restore();
  }
  const t = new THREE.CanvasTexture(cv);
  t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  return t;
}

export function heightTexture(map: import("@dropzone/shared").GameMap, n: number) {
  const half = new Uint16Array(n * n);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(map.heights[i]);
  const t = new THREE.DataTexture(half, n, n, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** Leaf-cluster and pine-branch cards, painted once at load. */
export function foliageTexture(kind: "pine" | "leaf" | "palm" | "blade" | "shrub" | "fern") {
  const S = 256, W = kind === "blade" ? S * 2 : S, cv = document.createElement("canvas"); cv.width = W; cv.height = S;
  const c = cv.getContext("2d")!;
  let seed = kind === "pine" ? 3 : 8;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // Opaque base in leaf colour keeps mip levels from fringing dark.
  if (kind === "blade") {
    // tall grass: root at the bottom edge, seed heads at the top
    /** A pointed seed head on the end of a stem that leans by `lean`: little husks, wide in the middle. */
    const head = (x: number, y: number, lean: number, long: number, wide: number, g: number) => {
      for (let j = 0; j < 9; j++) {
        const t = j / 8, k = Math.sin(Math.PI * (0.12 + t * 0.8)) * wide, v = g * (0.78 + r() * 0.34);
        c.fillStyle = `rgb(${v},${v * 0.92},${v * 0.74})`;
        for (const s of [-1, 1]) { c.beginPath(); c.ellipse(x + lean * 0.16 * t + s * k * 0.45, y + 8 - long * t, k * 0.55, long * 0.11, s * 0.5, 0, 7); c.fill(); }
      }
    };
    for (let i = 0; i < 120; i++) {
      const x = 14 + r() * (S - 28), l = S * (0.5 + r() * 0.46), lean = (r() - 0.5) * 70, w = 2.4 + r() * 3, g = 120 + r() * 100;
      c.fillStyle = `rgb(${g},${g},${g})`; c.beginPath(); c.moveTo(x - w, S); c.quadraticCurveTo(x + lean * 0.2, S - l * 0.6, x + lean, S - l); c.quadraticCurveTo(x + lean * 0.2 + w, S - l * 0.55, x + w, S); c.fill();
      if (r() < 0.2) head(x + lean, Math.max(24, S - l), lean, 26, 4.5, g + 12);
    }
    // beside it a taller, thinner kind: fewer stems, plumes and small flowers at the top
    for (let i = 0; i < 86; i++) {
      const x = S + 16 + r() * (S - 32), l = S * (0.55 + r() * 0.36), lean = (r() - 0.5) * 46, w = 1.8 + r() * 2, g = 105 + r() * 90, tx = Math.min(W - 12, Math.max(S + 12, x + lean));
      c.fillStyle = `rgb(${g},${g},${g * 0.94})`; c.beginPath(); c.moveTo(x - w, S); c.quadraticCurveTo(x, S - l * 0.6, tx, S - l); c.quadraticCurveTo(x + w, S - l * 0.55, x + w, S); c.fill();
      if (i % 3 === 0) head(tx, Math.max(44, S - l + 14), lean, 46, 6, g + 25);
      else if (i % 7 === 0) { c.fillStyle = "rgb(250,240,205)"; for (let q = 0; q < 5; q++) { c.beginPath(); c.arc(tx + Math.cos(q * 1.257) * 4.5, S - l + Math.sin(q * 1.257) * 4.5, 3.4, 0, 7); c.fill(); } }
    }
  } else if (kind === "shrub") {
    // twigs from the bottom edge with narrow leaves on both sides, some in blossom
    for (let i = 0; i < 11; i++) {
      const x0 = S / 2 + (r() - 0.5) * 40, a = -Math.PI / 2 + (r() - 0.5) * 1.25, l = S * (0.62 + r() * 0.32), n = 20;
      c.strokeStyle = "rgb(84,66,44)"; c.lineWidth = 3; c.beginPath(); c.moveTo(x0, S); c.lineTo(x0 + Math.cos(a) * l, S + Math.sin(a) * l); c.stroke();
      for (let j = 4; j <= n; j++) for (const s of [-1, 1]) {
        const t = j / n, x = x0 + Math.cos(a) * l * t, y = S + Math.sin(a) * l * t, b = a + s * (0.7 + r() * 0.5), q = 17 + r() * 14, g = 82 + r() * 74, ex = x + Math.cos(b) * q, ey = y + Math.sin(b) * q;
        c.fillStyle = `rgb(${g * 0.66},${g},${g * 0.45})`; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + ex) / 2 - Math.sin(b) * 6, (y + ey) / 2 + Math.cos(b) * 6, ex, ey); c.quadraticCurveTo((x + ex) / 2 + Math.sin(b) * 6, (y + ey) / 2 - Math.cos(b) * 6, x, y); c.fill();
        if (i % 3 === 0 && j > 13 && r() < 0.4) { c.fillStyle = "rgb(236,214,196)"; c.beginPath(); c.arc(ex, ey, 4.5, 0, 7); c.fill(); }
      }
    }
  } else if (kind === "fern") {
    c.strokeStyle = "rgb(96,92,48)"; c.lineWidth = 4; c.beginPath(); c.moveTo(S / 2, S); c.lineTo(S / 2, 6); c.stroke();
    for (let i = 0; i < 30; i++) for (const s of [-1, 1]) {
      const t = i / 30, y = S - 20 - t * (S - 30), l = S * 0.46 * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.82)) + 4, g = 88 + r() * 58 + t * 24;
      c.fillStyle = `rgb(${g * 0.68},${g},${g * 0.4})`; c.beginPath(); c.moveTo(S / 2, y - 4); c.quadraticCurveTo(S / 2 + s * l * 0.6, y - 14, S / 2 + s * l, y - 18 - l * 0.1); c.quadraticCurveTo(S / 2 + s * l * 0.5, y + 3, S / 2, y + 4); c.fill();
    }
  } else if (kind === "palm") {
    c.strokeStyle = "rgb(120,112,60)"; c.lineWidth = 5; c.beginPath(); c.moveTo(S / 2, S); c.lineTo(S / 2, 8); c.stroke();
    for (let i = 0; i < 44; i++) for (const s of [-1, 1]) {
      const t = i / 44, y = S - 14 - t * (S - 30), l = S * 0.44 * Math.sin(Math.PI * (0.16 + t * 0.8)), g = 92 + r() * 60;
      c.strokeStyle = `rgb(${g * 0.84},${g},${g * 0.46})`; c.lineWidth = 4.2; c.beginPath(); c.moveTo(S / 2, y); c.quadraticCurveTo(S / 2 + s * l * 0.6, y - 10, S / 2 + s * l, y - 34 + r() * 12); c.stroke();
    }
  } else if (kind === "pine") {
    const needle = (x: number, y: number, a: number, l: number) => {
      const g = 62 + r() * 58; c.strokeStyle = `rgb(${g * 0.62},${g},${g * 0.5})`; c.lineWidth = 1.7 + r() * 1.3;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
    };
    const twig = (x0: number, y0: number, a: number, len: number, d: number) => {
      c.strokeStyle = "rgb(74,58,40)"; c.lineWidth = d ? 2 : 4;
      const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      const n = Math.floor(len / 2.1);
      for (let i = 0; i < n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; for (const s of [-1, 1]) needle(x, y, a + s * (0.75 + r() * 0.5), (d ? 13 : 17) * (1 - t * 0.45) + r() * 5); }
      if (d < 1) for (let i = 1; i < 9; i++) { const t = i / 9.5; for (const s of [-1, 1]) twig(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, a + s * (0.7 + r() * 0.2), len * 0.46 * (1 - t * 0.72), d + 1); }
    };
    // branch root at the bottom centre, tip at the top
    twig(S / 2, S - 4, -Math.PI / 2, S - 26, 0);
  } else {
    for (let i = 0; i < 260; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * S * 0.4, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
      const l = 9 + r() * 10, g = 74 + r() * 74 - (d / S) * 20;
      c.save(); c.translate(x, y); c.rotate(r() * 6.283);
      c.fillStyle = `rgb(${g * 0.72},${g},${g * 0.38})`;
      c.beginPath(); c.moveTo(-l, 0); c.quadraticCurveTo(0, -l * 0.62, l, 0); c.quadraticCurveTo(0, l * 0.62, -l, 0); c.fill();
      c.strokeStyle = "rgba(30,40,12,0.35)"; c.lineWidth = 1; c.beginPath(); c.moveTo(-l, 0); c.lineTo(l, 0); c.stroke();
      c.restore();
    }
  }
  const px = c.getImageData(0, 0, W, S), D = px.data;
  const fill = { pine: [48, 74, 38], leaf: [70, 96, 36], palm: [92, 108, 52], blade: [150, 150, 150], shrub: [66, 98, 44], fern: [70, 104, 42] }[kind];
  for (let i = 0; i < D.length; i += 4) if (D[i + 3] < 8) { D[i] = fill[0]; D[i + 1] = fill[1]; D[i + 2] = fill[2]; D[i + 3] = 0; }
  // Uploaded as raw data: a canvas would premultiply and lose the colour under transparent texels.
  const t = new THREE.DataTexture(new Uint8Array(D.buffer), W, S, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export const noiseGLSL = /* glsl */ `
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+17.7; a*=0.5; } return s; }
`;
