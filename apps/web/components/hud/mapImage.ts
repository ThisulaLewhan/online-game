import { CELL, GRID_N, MAP_HALF, MAP_SIZE, type GameMap, type MapId } from "@dropzone/shared";
import { THEMES } from "@/game/world/themes";

const cache = new Map<MapId, HTMLCanvasElement>();
/** Colour past the edge of the drawing. */
export const mapSea = (map: GameMap) => { const { chart, water } = THEMES[map.id]; return water ? "#223c4e" : `rgb(${chart.ground.map((v) => Math.round(v * 0.8))})`; };
/** Shaded relief map, drawn once from the same data the world is built from. */
export function mapImage(map: GameMap) {
  const have = cache.get(map.id);
  if (have) return have;
  const { chart, water, beach } = THEMES[map.id];
  const S = 1024, k = S / MAP_SIZE, cv = document.createElement("canvas"); cv.width = cv.height = S;
  const c = cv.getContext("2d")!, im = c.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const wx = x / k - MAP_HALF, wz = y / k - MAP_HALF, h = map.height(wx, wz), i = (y * S + x) * 4;
    let r, g, b;
    if (h < 0 && water) { const d = Math.min(1, -h / 8); r = 74 - 40 * d; g = 108 - 48 * d; b = 116 - 38 * d; }
    else {
      const gx = map.height(wx + CELL / 2, wz) - map.height(wx - CELL / 2, wz), gz = map.height(wx, wz + CELL / 2) - map.height(wx, wz - CELL / 2);
      const lit = 1 + (gx * 0.5 - gz * 0.42) * 0.42, f = map.forest[Math.round((wz + MAP_HALF) / CELL) * GRID_N + Math.round((wx + MAP_HALF) / CELL)] ?? 0;
      [r, g, b] = h < beach - 0.8 ? [186, 173, 134] : chart.ground.map((v, j) => { const low = v + (chart.forest[j] - v) * f, t = Math.min(1, Math.max(0, (h - 24) / 16)); return low + (chart.high[j] - low) * t; });
      r *= lit; g *= lit; b *= lit;
    }
    im.data.set([r, g, b, 255], i);
  }
  c.putImageData(im, 0, 0);
  const p = (v: number) => (v + MAP_HALF) * k;
  c.lineCap = c.lineJoin = "round";
  for (const [col, w] of [["#5d5641", 8], [chart.road, 5.5]] as const) { c.strokeStyle = col; c.lineWidth = w; for (const r of map.roads) { c.beginPath(); r.forEach(([x, z], i) => (i ? c.lineTo(p(x), p(z)) : c.moveTo(p(x), p(z)))); c.stroke(); } }
  c.strokeStyle = "rgba(60,52,36,0.6)"; c.lineWidth = 2; c.setLineDash([5, 5]); for (const r of map.trails) { c.beginPath(); r.forEach(([x, z], i) => (i ? c.lineTo(p(x), p(z)) : c.moveTo(p(x), p(z)))); c.stroke(); } c.setLineDash([]);
  c.fillStyle = "rgba(150,170,80,0.28)"; for (const t of map.tall) c.fillRect(p(t.x) - 1.4, p(t.z) - 1.4, 2.8, 2.8);
  c.fillStyle = "rgba(48,64,34,0.55)"; for (const t of map.trees) { c.beginPath(); c.arc(p(t.x), p(t.z), 2.2, 0, 7); c.fill(); }
  for (const b of map.boxes) {
    if (!b.vis || b.flat || b.hx * b.hz < 0.8) continue;
    c.save(); c.translate(p(b.x), p(b.z)); c.rotate(-b.yaw); c.fillStyle = "#37372f"; c.fillRect(-b.hx * k, -b.hz * k, b.hx * 2 * k, b.hz * 2 * k); c.restore();
  }
  for (const g of map.gables) { c.save(); c.translate(p(g.x), p(g.z)); c.rotate(-g.yaw); c.fillStyle = "#4a453b"; c.strokeStyle = "#26261f"; c.lineWidth = 1.5; c.fillRect((-g.w / 2) * k, (-g.d / 2) * k, g.w * k, g.d * k); c.strokeRect((-g.w / 2) * k, (-g.d / 2) * k, g.w * k, g.d * k); c.restore(); }
  cache.set(map.id, cv);
  return cv;
}
