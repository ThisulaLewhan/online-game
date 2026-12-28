import type { Rng, Spawn, World } from "@dropzone/shared";
import type { Combatant } from "./player";

/** The place to start that is furthest from opponents, preferably out of their sight. A team starts from its own base. */
export function spawnPoint(world: World, team: number, foes: Combatant[], crew: Combatant[], rng: Rng): [number, number, number] {
  let best: Spawn | null = null, top = -Infinity;
  for (const s of world.map.spawns ?? []) {
    if (team >= 0 && s.team !== team) continue;
    let near = 80, seen = 0;
    for (const f of foes) {
      const dx = f.move.x - s.x, dy = f.move.y - s.y, dz = f.move.z - s.z, l = Math.hypot(dx, dy, dz) || 1;
      near = Math.min(near, l);
      if (world.raycast(s.x, s.y + 1.5, s.z, dx / l, dy / l, dz / l, l) >= l - 0.5) seen++;
    }
    // A place somebody stands on is the last choice, however many opponents can see the free ones.
    const here = (q: Combatant) => Math.hypot(q.move.x - s.x, q.move.z - s.z) < 1.5 && Math.abs(q.move.y - s.y) < 2;
    const taken = crew.some(here) || foes.some(here), score = near - seen * 25 - (taken ? 1000 : 0) + rng.next() * 12;
    if (score > top) { top = score; best = s; }
  }
  return [best!.x, best!.y, best!.z];
}
