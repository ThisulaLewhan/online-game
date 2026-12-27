import { type GameMap } from "@dropzone/shared";
import { isTouch } from "@/lib/device";
import { themeOf } from "@/game/world/themes";

const cache = new Map<string, HTMLCanvasElement>();
/** Colour past the edge of the drawing. */
export const mapSea = (map: GameMap) => { const { chart, water } = themeOf(map); return water ? "#223c4e" : `rgb(${chart.ground.map((v) => Math.round(v * 0.8))})`; };
/** Shaded relief map, drawn once from the same data the world is built from. */
export function mapImage(map: GameMap) {
  const have = cache.get(map.key);
  if (have) return have;
  const { chart, water, beach } = themeOf(map), { span, half, cell, n: N } = map.grid;
  // The ground is worked out on a coarser picture and stretched; everything with an edge is drawn at full size.
  const T = 800, t = T / span, S = map.size === "L" ? (isTouch() ? 1536 : 2400) : 1024, k = S / span;
  const base = document.createElement("canvas"); base.width = base.height = T;
  const bc = base.getContext("2d")!, im = bc.createImageData(T, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const wx = x / t - half, wz = y / t - half, h = map.height(wx, wz), i = (y * T + x) * 4;
    let r, g, b;
    if (h < 0 && water) { const d = Math.min(1, -h / 8); r = 74 - 40 * d; g = 108 - 48 * d; b = 116 - 38 * d; }
    else {
      const gx = map.height(wx + cell / 2, wz) - map.height(wx - cell / 2, wz), gz = map.height(wx, wz + cell / 2) - map.height(wx, wz - cell / 2);
      const lit = 1 + (gx * 0.5 - gz * 0.42) * (1 / cell), f = map.forest[Math.round((wz + half) / cell) * N + Math.round((wx + half) / cell)] ?? 0;
      [r, g, b] = h < beach - 0.8 ? [186, 173, 134] : chart.ground.map((v, j) => { const low = v + (chart.forest[j] - v) * f, t = Math.min(1, Math.max(0, (h - 24 * map.lift) / (16 * map.lift))); return low + (chart.high[j] - low) * t; });
      r *= lit; g *= lit; b *= lit;
    }
    im.data.set([r, g, b, 255], i);
  }
  bc.putImageData(im, 0, 0);
  const cv = document.createElement("canvas"); cv.width = cv.height = S;
  const c = cv.getContext("2d")!; c.imageSmoothingQuality = "high"; c.drawImage(base, 0, 0, S, S);
  const p = (v: number) => (v + half) * k;
  c.lineCap = c.lineJoin = "round";
  for (const [col, w] of [["#5d5641", 4.6], [chart.road, 3.1]] as const) { c.strokeStyle = col; c.lineWidth = w * k; for (const r of map.roads.filter((r) => r.length > 2)) { c.beginPath(); r.forEach(([x, z], i) => (i ? c.lineTo(p(x), p(z)) : c.moveTo(p(x), p(z)))); c.stroke(); } }
  c.strokeStyle = chart.road; c.lineWidth = 9 * k; for (const [a, b] of map.roads.filter((r) => r.length === 2)) { c.beginPath(); c.moveTo(p(a[0]), p(a[1])); c.lineTo(p(b[0]), p(b[1])); c.stroke(); }
  c.strokeStyle = "rgba(60,52,36,0.6)"; c.lineWidth = 1.2 * k; c.setLineDash([3 * k, 3 * k]); for (const r of map.trails) { c.beginPath(); r.forEach(([x, z], i) => (i ? c.lineTo(p(x), p(z)) : c.moveTo(p(x), p(z)))); c.stroke(); } c.setLineDash([]);
  c.fillStyle = "rgba(150,170,80,0.28)"; for (const t of map.tall) c.fillRect(p(t.x) - 0.8 * k, p(t.z) - 0.8 * k, 1.6 * k, 1.6 * k);
  c.fillStyle = "rgba(48,64,34,0.55)"; for (const t of map.trees) { c.beginPath(); c.arc(p(t.x), p(t.z), 1.3 * k, 0, 7); c.fill(); }
  for (const b of map.boxes) {
    if (!b.vis || b.flat || b.hx * b.hz < 0.8) continue;
    c.save(); c.translate(p(b.x), p(b.z)); c.rotate(-b.yaw); c.fillStyle = "#37372f"; c.fillRect(-b.hx * k, -b.hz * k, b.hx * 2 * k, b.hz * 2 * k); c.restore();
  }
  for (const g of map.gables) { c.save(); c.translate(p(g.x), p(g.z)); c.rotate(-g.yaw); c.fillStyle = "#4a453b"; c.strokeStyle = "#26261f"; c.lineWidth = 1.5; c.fillRect((-g.w / 2) * k, (-g.d / 2) * k, g.w * k, g.d * k); c.strokeRect((-g.w / 2) * k, (-g.d / 2) * k, g.w * k, g.d * k); c.restore(); }
  for (const [col, w] of [["#26261f", map.bridges[0]?.w + 2.4], ["#d9d3bf", map.bridges[0]?.w - 1]] as const) for (const b of map.bridges) { c.lineCap = "butt"; c.strokeStyle = col; c.lineWidth = w * k; c.beginPath(); c.moveTo(p(b.ax), p(b.az)); c.lineTo(p(b.bx), p(b.bz)); c.stroke(); }
  // Two maps are enough to keep: the one in play and the next.
  if (cache.size > 1) cache.delete(cache.keys().next().value!);
  cache.set(map.key, cv);
  return cv;
}
