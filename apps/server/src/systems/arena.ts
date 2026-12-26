import { ARENA_MIN, ARENA_PAD, RANDOM_AREA, clamp, type Rng, type World, type ZoneCircle, type ZoneNow } from "@dropzone/shared";
import type { Combatant } from "./player";

const SPAWN_TRIES = 60;

export function arenaCircle(world: World, area: number, rng: Rng): ZoneCircle {
  const pois = world.map.pois, p = pois[area === RANDOM_AREA ? Math.floor(rng.next() * pois.length) : area] ?? pois[0];
  return { x: p.x, z: p.z, r: Math.max(ARENA_MIN, p.r + ARENA_PAD) };
}

/** The arena edge. It only moves when the host asked for it, closing over the last part of the match. */
export function arenaZone(c: ZoneCircle, shrink: boolean, elapsed: number, scale: number, seconds: number, dps: number): ZoneNow {
  if (!shrink) return { stage: 0, shrinking: false, endsIn: 0, ...c, next: c, dps };
  const wait = seconds * 0.25 * scale, close = seconds * 0.7 * scale, k = clamp((elapsed - wait) / close, 0, 1);
  const next = { ...c, r: 6 };
  return { stage: 0, shrinking: k > 0 && k < 1, endsIn: elapsed < wait ? wait - elapsed : Math.max(0, wait + close - elapsed), x: c.x, z: c.z, r: c.r + (next.r - c.r) * k, next, dps };
}

/** Open ground inside the circle, away from opponents and preferably out of their sight. */
export function spawnPoint(world: World, c: ZoneCircle, foes: Combatant[], rng: Rng): [number, number, number] {
  let best: [number, number, number] | null = null, top = -Infinity;
  for (let i = 0; i < SPAWN_TRIES; i++) {
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * c.r * 0.86;
    const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, y = world.map.height(x, z);
    if (y < 1 || world.raycast(x, y + 0.3, z, 0, 1, 0, 12, false) < 12) continue;
    // no cliffs
    if ([[2, 0], [-2, 0], [0, 2], [0, -2]].some(([u, v]) => Math.abs(world.map.height(x + u, z + v) - y) > 1.1)) continue;
    let free = true;
    for (let k = 0; k < 8 && free; k++) free = [0.5, 1.4].every((h) => world.raycast(x, y + h, z, Math.cos(k * 0.785), 0, Math.sin(k * 0.785), 1.2, false) >= 1.2);
    if (!free) continue;
    let near = 80, seen = 0;
    for (const f of foes) {
      const dx = f.move.x - x, dy = f.move.y - y, dz = f.move.z - z, l = Math.hypot(dx, dy, dz) || 1;
      near = Math.min(near, l);
      if (world.raycast(x, y + 1.5, z, dx / l, dy / l, dz / l, l) >= l - 0.5) seen++;
    }
    const score = near - seen * 25 + rng.next() * 12;
    if (score > top) { top = score; best = [x, y, z]; }
  }
  return best ?? [c.x, world.groundAt(c.x, c.z, 60), c.z];
}
