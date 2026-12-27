import { type GameMap } from "@dropzone/shared";
import { isTouch } from "@/lib/device";
import { themeOf } from "@/game/world/themes";

const cache = new Map<string, HTMLCanvasElement[]>();
/** Colour of the open sea, past the edge of the drawing. */
export const SEA = "rgb(36,72,92)";
const hex = (tint: number, k: number, grey = 0) => { const m = ((tint >> 16) + ((tint >> 8) & 255) + (tint & 255)) / 3, f = (v: number) => Math.max(0, Math.min(255, Math.round((v + (m - v) * grey) * k))); return `rgb(${f(tint >> 16)},${f((tint >> 8) & 255)},${f(tint & 255)})`; };

/**
 * Relief picture of the whole map, drawn once from the same data the world is built from. Comes in several sizes, each
 * half the one before. Shrinking the large one well enough takes the browser longer than a frame, and the small map
 * is redrawn many times a second, so it has to start from a picture that is already about the right size.
 */
export function mapImage(map: GameMap): HTMLCanvasElement[] {
  const have = cache.get(map.key);
  if (have) return have;
  const { chart, beach } = themeOf(map), { span, half, cell, n: N } = map.grid, touch = isTouch(), large = map.size === "L" || map.size === "XL";
  const S = large ? (touch ? 2048 : 3072) : touch ? 1400 : 2048, k = S / span, p = (v: number) => (v + half) * k;

  // The ground is worked out on a coarser picture and stretched; everything with an edge is drawn at full size.
  const T = touch ? 800 : 1200, m = span / T, H = new Float32Array((T + 1) * (T + 1));
  for (let y = 0; y <= T; y++) for (let x = 0; x <= T; x++) H[y * (T + 1) + x] = map.height(x * m - half, y * m - half);
  const base = document.createElement("canvas"); base.width = base.height = T;
  const bc = base.getContext("2d")!, im = bc.createImageData(T, T), out = im.data, step = large ? 6 : 4;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const j = y * (T + 1) + x, h = H[j], hx = H[j + 1], hy = H[j + T + 1], i = (y * T + x) * 4, grain = ((x * 374761 + y * 668265) ^ (x * y * 31)) % 7 - 3;
    let r, g, b;
    if (h < 0) {
      // Pale and green over the shallows, then a little darker with every step down.
      const d = Math.min(1, -h / 8), s = Math.exp(h * 1.1), rim = Math.floor(-h / 2) !== Math.floor(-hx / 2) || Math.floor(-h / 2) !== Math.floor(-hy / 2) ? 7 : 0;
      r = 62 - 26 * d + 74 * s + rim; g = 108 - 36 * d + 62 * s + rim; b = 124 - 32 * d + 34 * s + rim;
    } else {
      const gx = (hx - h) / m, gz = (hy - h) / m, l = Math.hypot(gx, gz, 1), steep = Math.min(1, Math.max(0, (Math.hypot(gx, gz) - 0.42) / 0.5));
      const lit = 0.5 + 0.66 * Math.max(0, (gx * 0.55 + gz * 0.5 + 0.76) / l), f = map.forest[Math.round((y * m) / cell) * N + Math.round((x * m) / cell)] ?? 0, up = Math.min(1, Math.max(0, (h - 24 * map.lift) / (16 * map.lift)));
      const of = (c: number) => { const low = chart.ground[c] + (chart.forest[c] - chart.ground[c]) * f * 0.8; return low + (chart.high[c] - low) * up; };
      [r, g, b] = [of(0), of(1), of(2)];
      const sand = Math.min(1, Math.max(0, (beach - h) / 0.9)); r += (214 - r) * sand; g += (196 - g) * sand; b += (150 - b) * sand;
      r += (128 - r) * steep * 0.6; g += (119 - g) * steep * 0.6; b += (104 - b) * steep * 0.6;
      // height lines, every fifth one stronger
      const a = Math.floor(h / step), line = a !== Math.floor(hx / step) || a !== Math.floor(hy / step) ? (Math.max(a, Math.floor(hx / step), Math.floor(hy / step)) % 5 ? 0.92 : 0.8) : 1;
      const q = lit * line; r = r * q + grain; g = g * q + grain; b = b * q + grain;
    }
    out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
  }
  bc.putImageData(im, 0, 0);
  const cv = document.createElement("canvas"); cv.width = cv.height = S;
  const c = cv.getContext("2d")!; c.imageSmoothingQuality = "high"; c.drawImage(base, 0, 0, S, S);
  c.lineCap = c.lineJoin = "round";
  const path = (r: [number, number][]) => { c.beginPath(); r.forEach(([x, z], i) => (i ? c.lineTo(p(x), p(z)) : c.moveTo(p(x), p(z)))); c.stroke(); };

  // open ground first: tall grass, then the ways across it
  c.fillStyle = "rgba(196,200,104,0.3)"; for (const t of map.tall) c.fillRect(p(t.x) - 0.9 * k, p(t.z) - 0.9 * k, 1.8 * k, 1.8 * k);
  const roads = map.roads.filter((r) => r.length > 2), streets = map.roads.filter((r) => r.length === 2);
  c.strokeStyle = "rgba(58,48,32,0.65)"; c.lineWidth = 1.3 * k; c.setLineDash([3 * k, 2.6 * k]); map.trails.forEach(path); c.setLineDash([]);
  for (const [col, w] of [["rgba(46,40,28,0.75)", 6], [chart.road, 4]] as const) { c.strokeStyle = col; c.lineWidth = w * k; roads.forEach(path); }
  for (const [col, w] of [["rgba(40,40,40,0.8)", 10.4], [chart.road, 9]] as const) { c.strokeStyle = col; c.lineWidth = w * k; streets.forEach(path); }
  if (streets.length) { c.strokeStyle = "rgba(236,232,214,0.4)"; c.lineWidth = 0.35 * k; c.setLineDash([3 * k, 4 * k]); streets.forEach(path); c.setLineDash([]); }

  // Everything that stands up throws a shadow towards the lower right, longer the taller it is.
  const dot = (x: number, z: number, r: number) => { c.moveTo(p(x) + r * k, p(z)); c.arc(p(x), p(z), r * k, 0, 7); };
  const dots = <T,>(col: string, list: T[], at: (t: T) => [number, number, number]) => { c.fillStyle = col; c.beginPath(); for (const t of list) dot(...at(t)); c.fill(); };
  dots("rgba(20,26,14,0.35)", map.rocks, (r) => [r.x + 0.5, r.z + 0.5, Math.max(r.sx, r.sz)]); dots("#8f8c82", map.rocks, (r) => [r.x, r.z, Math.max(r.sx, r.sz) * 0.9]); dots("#b4b0a4", map.rocks, (r) => [r.x - r.sx * 0.22, r.z - r.sx * 0.22, r.sx * 0.45]);
  dots("rgba(58,78,38,0.75)", map.bushes, (b) => [b.x, b.z, b.scale * 0.8]);
  const crown = [2.1, 2.7, 2], leaf = chart.forest;
  for (let i = 0; i < map.trees.length; i += 400) {
    const some = map.trees.slice(i, i + 400);
    dots("rgba(16,22,12,0.4)", some, (t) => [t.x + 1.1, t.z + 1.1, crown[t.kind] * t.scale]);
    dots(`rgb(${leaf.map((v) => Math.round(v * 0.66))})`, some, (t) => [t.x, t.z, crown[t.kind] * t.scale]);
    dots(`rgb(${leaf.map((v) => Math.round(v * 0.98))})`, some, (t) => [t.x - 0.5 * t.scale, t.z - 0.5 * t.scale, crown[t.kind] * t.scale * 0.52]);
  }

  const boxes = map.boxes.filter((b) => b.vis && !b.flat && b.hx * b.hz > 0.2 && Math.max(b.hx, b.hz) > 0.5).sort((a, b) => a.y + a.hy - b.y - b.hy);
  const rect = (x: number, z: number, yaw: number, x0: number, z0: number, w: number, d: number) => { c.save(); c.translate(p(x), p(z)); c.rotate(-yaw); c.fillRect(x0 * k, z0 * k, w * k, d * k); c.restore(); };
  c.fillStyle = "rgba(14,16,12,0.3)";
  for (const b of boxes) { const s = Math.min(5, (b.y + b.hy - map.height(b.x, b.z)) * 0.32); if (s > 0.4 && b.hx * b.hz > 1) rect(b.x + s, b.z + s, b.yaw, -b.hx, -b.hz, b.hx * 2, b.hz * 2); }
  for (const b of boxes) { c.fillStyle = hex(b.tint, b.mat === "brick" ? 0.62 : 0.84, 0.25); rect(b.x, b.z, b.yaw, -b.hx, -b.hz, b.hx * 2, b.hz * 2); }
  for (const g of map.gables) {
    // the side of a roof that faces the light is the brighter one
    const near = Math.sin(g.yaw) + Math.cos(g.yaw) > 0 ? 1 : -1, red = g.mat === "roof" ? 0x9a5a44 : g.tint;
    for (const s of [-1, 1]) { c.fillStyle = hex(red, s === -near ? 1.02 : 0.7, 0.12); rect(g.x, g.z, g.yaw, -g.w / 2, s < 0 ? -g.d / 2 : 0, g.w, g.d / 2); }
    c.save(); c.translate(p(g.x), p(g.z)); c.rotate(-g.yaw); c.strokeStyle = "rgba(24,22,18,0.8)"; c.lineWidth = Math.max(1, 0.25 * k); c.strokeRect((-g.w / 2) * k, (-g.d / 2) * k, g.w * k, g.d * k); c.restore();
  }
  c.lineCap = "butt"; for (const [col, w] of [["#26261f", 2.4], ["#d9d3bf", -1]] as const) for (const b of map.bridges) { c.strokeStyle = col; c.lineWidth = (b.w + w) * k; path([[b.ax, b.az], [b.bx, b.bz]]); }
  // Two maps are enough to keep: the one in play and the next.
  if (cache.size > 1) cache.delete(cache.keys().next().value!);
  const sizes = [cv];
  for (let s = S / 2; s >= 300; s /= 2) {
    const less = document.createElement("canvas"); less.width = less.height = Math.round(s);
    less.getContext("2d")!.drawImage(sizes[sizes.length - 1], 0, 0, less.width, less.height); sizes.push(less);
  }
  cache.set(map.key, sizes);
  return sizes;
}
