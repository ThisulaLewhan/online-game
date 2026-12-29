/** Names on the map: which of them fit, and where each one goes. */
export interface Named { text: string; /** place on the canvas, in its pixels */ x: number; y: number; /** how large the place is there */ r: number; size: number; /** always written, even when it is tight */ must?: boolean; tone: "big" | "site" | "town" | "recall" }
export interface Label extends Named { /** middle of the text */ tx: number; ty: number; w: number }

/**
 * Takes the names in the order they matter. Each looks for room above, below, on, and beside its place, clear of every name before it.
 * One that finds none is left out: zooming in makes room for it.
 */
export function placeLabels(list: Named[], width: (text: string, size: number) => number, gap = 4): Label[] {
  const out: Label[] = [], boxes: [number, number, number, number][] = [];
  for (const n of list) {
    const w = width(n.text, n.size), h = n.size, off = Math.max(n.r * 0.72, h * 0.8), side = w / 2 + Math.max(n.r * 0.5, h * 0.6);
    const spots: [number, number][] = [[0, -off], [0, off], [0, 0], [side, 0], [-side, 0], [0, -off - h * 1.1], [0, off + h * 1.1]];
    let best: [number, number] | null = null, least = Infinity;
    for (const [dx, dy] of spots) {
      const x0 = n.x + dx - w / 2 - gap, x1 = x0 + w + gap * 2, y0 = n.y + dy - h / 2 - gap / 2, y1 = y0 + h + gap;
      let over = 0;
      for (const [a, b, c, d] of boxes) over += Math.max(0, Math.min(x1, c) - Math.max(x0, a)) * Math.max(0, Math.min(y1, d) - Math.max(y0, b));
      if (over < least) { least = over; best = [dx, dy]; }
      if (!over) break;
    }
    if (!best || (least > 0 && !n.must)) continue;
    const tx = n.x + best[0], ty = n.y + best[1];
    boxes.push([tx - w / 2, ty - h / 2, tx + w / 2, ty + h / 2]);
    out.push({ ...n, tx, ty, w });
  }
  return out;
}
