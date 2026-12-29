import type { Box, GameMap } from "./map";
import type { MapSize } from "./maps";
import type { MoveState, World } from "./physics";
import { WATER_LEVEL } from "./constants";
import { MODES, rulesOf, type MatchSettings } from "./modes";
import { makeRng } from "./rng";

/** A tall mast from which a team calls one dead player back into a royale. It works once in a match. `until` is the room time its red light goes out, 0 as long as nobody has used it. */
export interface RecallTower { x: number; y: number; z: number; until: number }

/** How many stand on a map of each size. */
export const RECALL_TOWERS: Record<MapSize, number> = { S: 2, L: 3, XL: 5, A: 0 };
/** Metres to the top, half the width of the mast, and of the slab it stands on. */
export const TOWER = { h: 64, half: 0.85, slab: 2.2, step: 0.4 };
/** How close to its button somebody has to stand, and how long the light blinks after it was pressed. */
export const RECALL_REACH = 2.2, RECALL_GLOW_MS = 30000;
/** Where the button sits on the mast, on its +z side. */
export const buttonOf = (t: { x: number; y: number; z: number }) => ({ x: t.x, y: t.y + TOWER.step + 1.2, z: t.z + TOWER.half + 0.16 });
/** How far from the tower, and how high above the ground, those who come back hang from their parachutes. */
export const RECALL_RING = 26, RECALL_HEIGHT = 95;

/** Whether a match can have recall at all: a royale in which somebody has team mates. */
export const mayRecall = (s: Pick<MatchSettings, "mode" | "squad">) => MODES[s.mode].royale && rulesOf(s).teams;
export const hasRecall = (s: Pick<MatchSettings, "mode" | "squad" | "recall">) => s.recall && mayRecall(s);

/** Whether somebody can press the button: near it and on its side of the mast. */
export const atButton = (m: Pick<MoveState, "x" | "y" | "z">, t: { x: number; y: number; z: number }, slack = 0) => { const b = buttonOf(t); return Math.hypot(m.x - b.x, m.z - b.z) < RECALL_REACH + slack && m.z > b.z - 0.2 - slack && Math.abs(m.y - t.y) < 1.8; };

/** Whom a tower brings back: of all the dead of a team, whoever has been dead the longest. */
export const nextBack = <T extends { fell: number }>(dead: T[]): T | undefined => dead.reduce<T | undefined>((a, b) => (a && a.fell <= b.fell ? a : b), undefined);

/** The mast and its slab as things to bump into and hide behind. */
export function towerBoxes(t: RecallTower): Box[] {
  const box = (half: number, y0: number, y1: number): Box => ({ x: t.x, y: (y0 + y1) / 2, z: t.z, hx: half, hy: (y1 - y0) / 2, hz: half, yaw: 0, c: 1, s: 0, mat: "metal", tint: 0, vis: false, solid: true });
  return [box(TOWER.slab, t.y - 1.5, t.y + TOWER.step), box(TOWER.half, t.y, t.y + TOWER.h)];
}

const known = new WeakMap<GameMap, RecallTower[]>();
/**
 * Where the towers of a map stand: on open level ground off the roads, as far from each other as the map allows, and
 * always in the same places. They are no part of the map itself. `world` is the untouched map.
 */
export function recallTowers(world: World): RecallTower[] {
  const map = world.map, n = RECALL_TOWERS[map.size], old = known.get(map);
  if (old) return old;
  const rng = makeRng(4127), spots: RecallTower[] = [], out: RecallTower[] = [], lim = map.radius * 0.72;
  const near = (x: number, z: number, line: [number, number][], d: number) => line.some(([bx, bz], i) => {
    if (!i) return false;
    const [ax, az] = line[i - 1], dx = bx - ax, dz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(ax + dx * k - x, az + dz * k - z) < d;
  });
  for (let i = 0; n && i < 4000 && spots.length < 260; i++) {
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * lim, x = Math.cos(a) * d, z = Math.sin(a) * d, y = map.height(x, z);
    const around = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => map.height(x + Math.cos(k * 0.785) * 3.2, z + Math.sin(k * 0.785) * 3.2));
    if (Math.min(y, ...around) < WATER_LEVEL + 1 || Math.max(...around) - Math.min(...around) > 1.1 || map.roads.some((r) => near(x, z, r, 8))) continue;
    if (!world.clear(x, z, 4.5, y + 0.7, y + 9) || world.raycast(x, y + 1.5, z, 0, 1, 0, 80, false) < 80) continue;
    // Nothing to pick up and no parked car under the slab.
    if (map.lootSpots.some((p) => Math.hypot(p.x - x, p.z - z) < 5) || map.parks.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue;
    spots.push({ x, y, z, until: 0 });
  }
  // Every spot is tried as the first one, each next goes where it is farthest from the others, and the widest set wins.
  let most = -1;
  for (const first of spots) {
    const set = [first]; let gap = Infinity;
    while (set.length < Math.min(n, spots.length)) {
      let best = spots[0], far = -1;
      for (const s of spots) { const d = Math.min(...set.map((q) => Math.hypot(q.x - s.x, q.z - s.z))); if (d > far) { far = d; best = s; } }
      set.push(best); gap = Math.min(gap, far);
    }
    if (gap > most) { most = gap; out.splice(0, out.length, ...set); }
  }
  // On the largest map one stands near the middle, on the island in the centre, in place of the one closest to it.
  if (map.size === "XL" && out.length) {
    const far = (t: RecallTower) => Math.hypot(t.x, t.z), least = (list: RecallTower[]) => list.reduce((a, b) => (far(b) < far(a) ? b : a));
    out[out.indexOf(least(out))] = least(spots);
  }
  known.set(map, out);
  return out;
}
