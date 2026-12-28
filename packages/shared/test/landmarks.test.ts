import { describe, expect, it } from "vitest";
import { Builder, World, buildMap, makeRng, sampleGrid, type GameMap, type MapId, type MapSize } from "../src";
import { LANDMARKS, type LandmarkId } from "../src/landmarks";

const NAMES = Object.values(LANDMARKS).map((l) => l.name);
const MAPS: [MapId, MapSize][] = (["island", "valley", "desert", "urban", "mountain"] as const).flatMap((id): [MapId, MapSize][] => [[id, "S"], [id, "L"]]);

describe("places that stand only once", () => {
  it.each([...MAPS, ["island", "XL"] as [MapId, MapSize]])("on %s %s", (id, size) => {
    const m = buildMap(id, size), big = m.pois.filter((p) => p.big), rich = m.lootSpots.filter((s) => s.rich);
    expect(new Set(big.map((p) => p.name)).size).toBe(big.length);
    if (size === "S") expect(big.length).toBeGreaterThan(0); else expect(big.map((p) => p.name).sort()).toEqual([...NAMES].sort());
    for (const p of big) {
      const here = rich.filter((s) => Math.hypot(s.x - p.x, s.z - p.z) < p.r + 4);
      expect(here.length, `${p.name} loot`).toBeGreaterThan(8);
      // A road leads up to it, and it stands on dry, level ground.
      expect(m.roads.some((r) => r.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < p.r + 6)), `${p.name} road`).toBe(true);
      const y = m.height(p.x, p.z); for (let a = 0; a < 6.28; a += 0.4) expect(Math.abs(m.height(p.x + Math.cos(a) * p.r * 0.5, p.z + Math.sin(a) * p.r * 0.5) - y), `${p.name} ground`).toBeLessThan(0.3);
      for (const q of m.pois) if (q !== p) expect(Math.hypot(q.x - p.x, q.z - p.z), `${p.name} and ${q.name}`).toBeGreaterThan(q.r + 30);
    }
    // Vehicles stand at a road, and there are many more places than vehicles.
    const lonely = m.parks.filter((p) => { for (let a = 0; a < 6.28; a += 0.3) for (const d of [0, 4, 8, 10]) if (sampleGrid(m.grid, m.road, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d) > 0.03) return false; return true; });
    expect(lonely.length).toBe(0);
  });
});

/** Everything somebody can walk, climb or drop to from the gate, with all doors open. */
function reach(id: LandmarkId) {
  const base = buildMap("urban", "S"), l = LANDMARKS[id];
  const map: GameMap = { ...base, boxes: [], cyls: [], gables: [], props: [], trees: [], rocks: [], bushes: [], tall: [], lootSpots: [], doors: [], ladders: [], parks: [], bridges: [], height: () => 0, top: 0, radius: 400 };
  l.build(new Builder(map, makeRng(5), 0, 0, 0, 0));
  const world = new World({ ...map, boxes: map.boxes.filter((b) => b.door === undefined), doors: [] }), G = 0.36, seen = new Set<string>(), key = (x: number, y: number, z: number) => `${x},${Math.round(y * 2)},${z}`;
  const todo: [number, number, number][] = [], push = (i: number, y: number, k: number) => { const n = key(i, y, k); if (!seen.has(n)) { seen.add(n); todo.push([i, y, k]); } };
  push(0, 0, Math.round((-l.gate - 4) / G));
  while (todo.length) {
    const [i, y, k] = todo.pop()!;
    for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = (i + a) * G, z = (k + c) * G; if (Math.abs(x) > l.hx + 8 || Math.abs(z) > l.hz + 10) continue;
      const g = world.groundAt(x, z, y + 0.45, 0.2); if (world.clear(x, z, 0.28, g + 0.5, g + 1.7)) push(i + a, g, k + c);
    }
    for (const q of map.ladders) if (Math.abs(y - q.y0) < 1 && Math.hypot(q.x - i * G, q.z - k * G) < 1.3) for (const d of [0.9, 1.3, 1.7]) { const x = Math.round((q.x - q.nx * d) / G), z = Math.round((q.z - q.nz * d) / G), g = world.groundAt(x * G, z * G, q.y1 + 0.6, 0.2); if (Math.abs(g - q.y1) < 1.3) push(x, g, z); }
  }
  const lost = map.lootSpots.filter((s) => { const i = Math.round(s.x / G), k = Math.round(s.z / G); for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) for (const d of [0, 0.5, -0.5]) if (seen.has(key(i + a, s.y + d, k + c))) return false; return true; });
  return { all: map.lootSpots.length, lost: lost.map((s) => `${s.x.toFixed(1)} ${s.y.toFixed(1)} ${s.z.toFixed(1)}`) };
}
it.each(Object.keys(LANDMARKS) as LandmarkId[])("lets people reach everything in %s", (id) => {
  const { all, lost } = reach(id);
  expect(all).toBeGreaterThan(10);
  expect(lost, `${lost.length} of ${all}`).toEqual([]);
});
