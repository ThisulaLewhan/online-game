import { BRIDGE_W, bridge } from "./buildings";
import { GRID } from "./constants";
import { Builder, sampleGrid, type Box, type GameMap, type Grid } from "./map";
import { mapKey, type Layout } from "./maps";
import { makeRng, lerp, smoothstep } from "./rng";

type Pt = [number, number];
/** A way across the strait: from a road on one side to a road on the other, with the bridge between points `i0` and `i1`. */
interface Way { x: number; pts: Pt[]; i0: number; i1: number; cost: number }

/** Moves everything on a map. */
function shift(m: GameMap, dx: number, dz: number) {
  for (const l of [m.boxes, m.cyls, m.gables, m.props, m.trees, m.rocks, m.bushes, m.tall, m.pois, m.sites, m.lootSpots, m.doors, m.ladders, m.parks] as { x: number; z: number }[][]) for (const o of l) { o.x += dx; o.z += dz; }
  for (const l of [m.roads, m.trails]) for (const r of l) for (const p of r) { p[0] += dx; p[1] += dz; }
  for (const b of m.bridges) { b.ax += dx; b.bx += dx; b.az += dz; b.bz += dz; }
}

/**
 * Lays two finished maps side by side in one and builds two bridges over the water between them. Neither changes, apart from
 * the ground right under the new roads.
 */
export function joinIsle(south: GameMap, north: GameMap, atS: Pt, atN: Pt, lay: Layout): GameMap {
  const { span, n } = GRID.XL, grid: Grid = { span, half: span / 2, n, cell: span / (n - 1) }, { half, cell } = grid;
  const heights = new Float32Array(n * n).fill(-9), layer = () => new Float32Array(n * n), road = layer(), pad = layer(), forest = layer();
  for (const [m, [ox, oz]] of [[south, atS], [north, atN]] as const) {
    // Both use the same distance between samples, so every one of them lands on another.
    const g = m.grid, cx = Math.round((ox - g.half + half) / cell), cz = Math.round((oz - g.half + half) / cell);
    for (let iz = Math.max(0, -cz); iz < g.n && iz + cz < n; iz++) for (let ix = Math.max(0, -cx); ix < g.n && ix + cx < n; ix++) {
      const from = iz * g.n + ix, to = (iz + cz) * n + ix + cx;
      heights[to] = Math.max(heights[to], m.heights[from]); road[to] = Math.max(road[to], m.road[from]); pad[to] = Math.max(pad[to], m.pad[from]); forest[to] = Math.max(forest[to], m.forest[from]);
    }
    shift(m, ox, oz);
  }
  const doors = south.doors.length, both = <K extends "boxes" | "cyls" | "gables" | "props" | "trees" | "rocks" | "bushes" | "tall" | "pois" | "sites" | "lootSpots" | "doors" | "ladders" | "parks" | "roads" | "trails" | "bridges">(k: K) => [...south[k], ...north[k]] as GameMap[K];
  for (const b of north.boxes) if (b.door !== undefined) b.door += doors;
  const map: GameMap = {
    ...south, size: "XL", key: mapKey(south.id, "XL"), grid, radius: lay.radius, heights, road, pad, forest, height: (x, z) => sampleGrid(grid, heights, x, z),
    boxes: both("boxes"), cyls: both("cyls"), gables: both("gables"), props: both("props"), trees: both("trees"), rocks: both("rocks"), bushes: both("bushes"), tall: both("tall"), pois: both("pois"),
    sites: both("sites"), lootSpots: both("lootSpots"), doors: both("doors"), ladders: both("ladders"), parks: both("parks"), roads: both("roads"), trails: both("trails"), bridges: both("bridges"),
  };

  const near = new Map<number, Box[]>(), key = (x: number, z: number) => Math.floor(x / 16) * 4096 + Math.floor(z / 16);
  for (const b of map.boxes) { const r = Math.hypot(b.hx, b.hz) + 8; for (let x = Math.floor((b.x - r) / 16); x <= (b.x + r) / 16; x++) for (let z = Math.floor((b.z - r) / 16); z <= (b.z + r) / 16; z++) { const k = x * 4096 + z, l = near.get(k); if (l) l.push(b); else near.set(k, [b]); } }
  const built = (x: number, z: number) => (near.get(key(x, z)) ?? []).some((b) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.c - dz * b.s) < b.hx + 6 && Math.abs(dx * b.s + dz * b.c) < b.hz + 6; });
  /** From a bridgehead straight on for a bit, then in a curve to the nearest road of `m`. `dir` is -1 to the north. */
  const approach = (m: GameMap, x: number, z: number, dir: 1 | -1): Pt[] | null => {
    let best: Pt[] | null = null, least = 420;
    for (const r of m.roads) for (let i = 0; i < r.length; i += 6) {
      const [qx, qz] = r[i], d = Math.hypot(qx - x, qz - z);
      if (d > least || d < 40 || (qz - z) * dir < 24) continue;
      const k = Math.ceil(d / 2), bend = z + dir * Math.min(90, d * 0.5), pts = Array.from({ length: k + 1 }, (_, j): Pt => { const t = j / k, u = 1 - t; return [u * u * x + 2 * u * t * x + t * t * qx, u * u * z + 2 * u * t * bend + t * t * qz]; });
      if (pts.some(([a, b], j) => map.height(a, b) < (j < 4 ? 0.4 : 1.6) || (j && Math.abs(map.height(a, b) - map.height(...pts[j - 1])) > 1.3) || built(a, b))) continue;
      best = pts; least = d;
    }
    return best;
  };
  const ways: Way[] = [], N0 = atN[1], S0 = atS[1] - 250;
  for (let x = -1000; x <= 1000; x += 8) {
    let z = N0, shoreN: number | null = null;
    // The last land of the north and the first of the south along this line.
    for (; z < S0; z += 2) { const wet = map.height(x, z) < 0; if (wet && shoreN === null) shoreN = z; if (!wet && shoreN !== null) { if (z - shoreN > 45) break; shoreN = null; } }
    if (shoreN === null || z >= S0 || z - shoreN > 260) continue;
    const a = shoreN - 14, b = z + 14, up = approach(north, x, a, -1), down = approach(south, x, b, 1);
    if (!up || !down || map.height(x, a) > 11 || map.height(x, b) > 11) continue;
    const k = Math.round((b - a) / 2), mid = Array.from({ length: k - 1 }, (_, j): Pt => [x, lerp(a, b, (j + 1) / k)]), i0 = up.length - 1;
    ways.push({ x, pts: [...up.reverse(), ...mid, ...down], i0, i1: i0 + k, cost: b - a + (up.length + down.length) * 0.8 });
  }
  ways.sort((p, q) => p.cost - q.cost);
  let pair: Way[] = ways.slice(0, 1), least = Infinity;
  for (const p of ways) for (const q of ways) { const c = p.cost + q.cost; if (q.x - p.x > 560 && c < least) { least = c; pair = [p, q]; } }

  const around = (x: number, z: number, R: number, f: (k: number, d: number, x: number, z: number) => void) => {
    for (let iz = Math.ceil((z - R + half) / cell); iz <= (z + R + half) / cell; iz++) for (let ix = Math.ceil((x - R + half) / cell); ix <= (x + R + half) / cell; ix++) { const px = ix * cell - half, pz = iz * cell - half, d = Math.hypot(px - x, pz - z); if (d <= R) f(iz * n + ix, d, px, pz); }
  };
  const rng = makeRng(lay.radius), lane: Pt[] = [];
  pair.forEach(({ pts, i0, i1 }, w) => {
    const ys = pts.map(([x, z]) => Math.max(2.4, map.height(x, z))), last = pts.length - 1;
    for (let pass = 0; pass < 14; pass++) for (let i = 1; i < last; i++) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
    const y = Math.max(4.4, ys[i0], ys[i1]);
    for (let i = i0; i <= i1; i++) ys[i] = y;
    const ramp = (i: number, from: number) => { ys[i] = Math.min(ys[from] + 0.3, Math.max(ys[from] - 0.3, ys[i])); };
    for (let i = i0 - 1; i >= 0; i--) ramp(i, i + 1);
    for (let i = i1 + 1; i <= last; i++) ramp(i, i - 1);
    const best = new Map<number, [number, number]>();
    pts.forEach(([x, z], i) => { if (i > i0 + 1 && i < i1 - 1) return; lane.push([x, z]); around(x, z, 11, (k, d) => { if (d < (best.get(k)?.[0] ?? 1e9)) best.set(k, [d, ys[i]]); }); });
    for (const [k, [d, to]] of best) { heights[k] = lerp(heights[k], to, (1 - smoothstep(3.6, 11, d)) * (1 - pad[k])); road[k] = Math.max(road[k], (1 - smoothstep(1.6, 4.4, d)) * smoothstep(0.2, 1.2, heights[k])); }
    const [ax, az] = pts[i0], [, bz] = pts[i1];
    // The ground ends just under the deck, and nothing rises through it.
    for (let i = i0 + 3; i <= i1 - 3; i++) around(pts[i][0], pts[i][1], 7, (k) => { heights[k] = Math.min(heights[k], y - 1.2); });
    around(ax, az, 9, (k, _, x, z) => { if (Math.abs(x - ax) < 7) heights[k] = z > az + 5 ? Math.min(heights[k], y - 0.3) : y - 0.03; });
    around(ax, bz, 9, (k, _, x, z) => { if (Math.abs(x - ax) < 7) heights[k] = z < bz - 5 ? Math.min(heights[k], y - 0.3) : y - 0.03; });
    map.roads.push(pts); map.bridges.push({ ax, az, bx: ax, bz, y, w: BRIDGE_W });
    bridge(new Builder(map, rng, ax, y, az, -Math.PI / 2), bz - az, y + 10, w === 0);
  });
  // Nothing grows on the new roads, and what stands beside them follows the ground.
  const cells = new Set(lane.map(([x, z]) => key(x, z))), close = (x: number, z: number, r: number) => { for (const dx of [-16, 0, 16]) for (const dz of [-16, 0, 16]) if (cells.has(key(x + dx, z + dz))) return lane.some(([a, b]) => Math.abs(a - x) < r && Math.hypot(a - x, b - z) < r); return false; };
  const clear = (o: { x: number; z: number }) => !close(o.x, o.z, 5.5);
  map.cyls = map.cyls.filter(clear); map.trees = map.trees.filter(clear); map.rocks = map.rocks.filter(clear); map.bushes = map.bushes.filter(clear); map.tall = map.tall.filter(clear); map.parks = map.parks.filter(clear);
  for (const c of map.cyls) if (!c.rock && close(c.x, c.z, 14)) { const y = map.height(c.x, c.z); c.y1 += y - 1 - c.y0; c.y0 = y - 1; }
  for (const l of [map.trees, map.bushes, map.tall]) for (const o of l) if (close(o.x, o.z, 14)) o.y = map.height(o.x, o.z);
  return map;
}
