import { CELL, GRID_N, MAP_HALF, MAP_SIZE, type GameMap } from "@dropzone/shared";

let cached: HTMLCanvasElement | null = null;
/** Shaded relief map, drawn once from the same data the world is built from. */
export function mapImage(map: GameMap) {
  if (cached) return cached;
  const S = 1024, k = S / MAP_SIZE, cv = document.createElement("canvas"); cv.width = cv.height = S;
  const c = cv.getContext("2d")!, im = c.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const wx = x / k - MAP_HALF, wz = y / k - MAP_HALF, h = map.height(wx, wz), i = (y * S + x) * 4;
    let r, g, b;
    if (h < 0) { const d = Math.min(1, -h / 8); r = 74 - 40 * d; g = 108 - 48 * d; b = 116 - 38 * d; }
    else {
      const gx = map.height(wx + CELL / 2, wz) - map.height(wx - CELL / 2, wz), gz = map.height(wx, wz + CELL / 2) - map.height(wx, wz - CELL / 2);
      const lit = 1 + (gx * 0.5 - gz * 0.42) * 0.42, f = map.forest[Math.round((wz + MAP_HALF) / CELL) * GRID_N + Math.round((wx + MAP_HALF) / CELL)] ?? 0;
      [r, g, b] = h < 2.1 ? [186, 173, 134] : [132 - 42 * f, 136 - 32 * f, 90 - 24 * f];
      r *= lit; g *= lit; b *= lit;
    }
    im.data.set([r, g, b, 255], i);
  }
  c.putImageData(im, 0, 0);
  const p = (v: number) => (v + MAP_HALF) * k;
  c.lineCap = c.lineJoin = "round";
  for (const [col, w] of [["#5d5641", 8], ["#cdbf98", 5.5]] as const) { c.strokeStyle = col; c.lineWidth = w; for (const r of map.roads) { c.beginPath(); r.forEach(([x, z], i) => (i ? c.lineTo(p(x), p(z)) : c.moveTo(p(x), p(z)))); c.stroke(); } }
  c.fillStyle = "rgba(48,64,34,0.55)"; for (const t of map.trees) { c.beginPath(); c.arc(p(t.x), p(t.z), 2.2, 0, 7); c.fill(); }
  for (const b of map.boxes) {
    if (!b.vis || b.hx * b.hz < 0.8) continue;
    c.save(); c.translate(p(b.x), p(b.z)); c.rotate(-b.yaw); c.fillStyle = "#37372f"; c.fillRect(-b.hx * k, -b.hz * k, b.hx * 2 * k, b.hz * 2 * k); c.restore();
  }
  for (const g of map.gables) { c.save(); c.translate(p(g.x), p(g.z)); c.rotate(-g.yaw); c.fillStyle = "#4a453b"; c.strokeStyle = "#26261f"; c.lineWidth = 1.5; c.fillRect((-g.w / 2) * k, (-g.d / 2) * k, g.w * k, g.d * k); c.strokeRect((-g.w / 2) * k, (-g.d / 2) * k, g.w * k, g.d * k); c.restore(); }
  return (cached = cv);
}
