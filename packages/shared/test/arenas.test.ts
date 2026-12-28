import { describe, expect, it } from "vitest";
import { ARENA_IDS, MODES, STAND_HEIGHT, edgeOf, getWorld, insideOf, mapsOf, type ArenaId, type GameModeId } from "../src";

const STEP = 0.25, R = 0.35;
/** Every place that can be walked to from a point, going up at most `up` at once. */
function flood(id: ArenaId, from: [number, number, number], up: number) {
  // Doors are no obstacle: they open.
  const w = getWorld(id, "A").fork(); w.map.doors.forEach((_, i) => w.setDoor(i, 1));
  const seen = new Map<string, [number, number, number]>(), todo = [from, ...w.map.ladders.map((l): [number, number, number] => [l.x - l.nx * 0.8, l.y1, l.z - l.nz * 0.8])];
  const key = (x: number, y: number, z: number) => `${Math.round(x / STEP)},${Math.round(z / STEP)},${Math.round(y / 1.5)}`;
  while (todo.length) {
    const [x, y, z] = todo.pop()!;
    for (const [dx, dz] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]]) {
      const nx = x + dx, nz = z + dz, ny = w.groundAt(nx, nz, y + up, 0.1);
      if (ny - y > up || !w.clear(nx, nz, R, Math.max(ny, y) + 0.45, Math.max(ny, y) + STAND_HEIGHT - 0.1)) continue;
      const k = key(nx, ny, nz);
      if (seen.has(k)) continue;
      seen.set(k, [nx, ny, nz]); todo.push([nx, ny, nz]);
    }
  }
  return [...seen.values()];
}
const near = (all: [number, number, number][], x: number, y: number, z: number, r = 1.3) => all.some((p) => Math.hypot(p[0] - x, p[2] - z) < r && Math.abs(p[1] - y) < 1.2);

describe.each(ARENA_IDS)("the arena %s", (id: ArenaId) => {
  const w = getWorld(id, "A"), m = w.map, edge = edgeOf(id), spawns = m.spawns!, holds = m.holds!;
  it("has room to stand at every start, six of them in the base of each team", () => {
    const bad = spawns.filter((s) => !w.clear(s.x, s.z, R, s.y + 0.3, s.y + STAND_HEIGHT) || Math.abs(w.groundAt(s.x, s.z, s.y + 0.5, 0.1) - s.y) > 0.3 || insideOf(edge, s.x, s.z) < 0.6);
    expect(bad.map((s) => `${s.x},${s.z}`)).toEqual([]);
    for (const t of [0, 1]) expect(spawns.filter((s) => s.team === t).length).toBeGreaterThanOrEqual(6);
  });
  it("gives both sides the same ground", () => {
    for (const s of spawns) expect(spawns.some((q) => Math.abs(q.x + s.x) < 0.01 && Math.abs(q.z + s.z) < 0.01 && Math.abs(q.y - s.y) < 0.4 && (s.team < 0 ? q.team < 0 : q.team === 1 - s.team))).toBe(true);
    for (const h of holds) expect(holds.some((q) => Math.abs(q[0] + h[0]) < 0.01 && Math.abs(q[2] + h[2]) < 0.01)).toBe(true);
  });
  it("can be walked from any start to every other place that matters", () => {
    const s = spawns[0], all = flood(id, [s.x, s.y, s.z], 0.55), away: string[] = [];
    for (const q of spawns) if (!near(all, q.x, q.y, q.z)) away.push(`start ${q.x},${q.z}`);
    for (const q of holds) if (!near(all, ...q, 3)) away.push(`hold ${q[0]},${q[2]}`);
    for (const q of m.lootSpots) if (!near(all, q.x, q.y, q.z, 2.2)) away.push(`loot ${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}`);
    expect(away).toEqual([]);
  });
  it("holds everybody in, even with climbing", () => {
    const s = spawns[0], out = flood(id, [s.x, s.y, s.z], 2.2).filter(([x, , z]) => insideOf(edge, x, z) < -0.7);
    expect(out.slice(0, 5)).toEqual([]);
  });
  // The long range is for rifles with scopes, and everybody there is alone.
  if (id !== "range") it("does not show one base to the other", () => {
    const [a, b] = [0, 1].map((t) => spawns.filter((s) => s.team === t));
    const seen = a.flatMap((p) => b.map((q) => { const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, l = Math.hypot(dx, dy, dz); return w.raycast(p.x, p.y + 1.6, p.z, dx / l, dy / l, dz / l, l) >= l - 0.5 ? `${p.x},${p.z} sees ${q.x},${q.z}` : ""; })).filter(Boolean);
    expect(seen).toEqual([]);
  });
});
it("every mode has maps that hold what it needs", () => {
  for (const mode of Object.keys(MODES) as GameModeId[]) for (const id of mapsOf(mode)) {
    expect(MODES[mode].royale).toBe(!(ARENA_IDS as readonly string[]).includes(id) && mode !== "waves");
    if (!MODES[mode].royale && mode !== "waves") expect([...mapsOf(mode)].sort()).toEqual([...ARENA_IDS].sort());
    if (mode === "hold") expect(getWorld(id, "A").map.holds!.length).toBeGreaterThanOrEqual(4);
  }
});
