import { STEP_HEIGHT, WATER_LEVEL, type WeaponDef, type World } from "@dropzone/shared";
import { view } from "./leaves";
import type { Spot } from "./nav";

/** A place to keep watch from: which way, how low, and how good it is. */
export interface Post extends Spot { yaw: number; low: number; score: number }

const WAYS = 10, EYE = 1.15;
/**
 * How good a place is to wait in: it looks out over one side, has something solid or thick at its back, and lies high or hidden.
 * `toward` is what is worth watching, if anything is.
 */
export function watch(w: World, at: Spot, toward: { x: number; z: number } | null): Post | null {
  const y = w.groundAt(at.x, at.z, at.y + STEP_HEIGHT, 0.12); if (y < WATER_LEVEL + 0.2 || Math.abs(y - at.y) > 1.5) return null;
  const open: number[] = []; let fall = 0; const spin = Math.random() * 0.6;
  for (let i = 0; i < WAYS; i++) {
    const a = spin + (i / WAYS) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a); let v = 0;
    for (const [d, worth] of [[28, 0.45], [70, 0.55]]) { const x = at.x + dx * d, z = at.z + dz * d, g = w.map.height(x, z); fall += y - g; if (g > WATER_LEVEL) v += worth * view(w, at.x, y + EYE, at.z, x, g + 1.2, z, 1); }
    open.push(v);
  }
  const all = open.reduce((s, v) => s + v, 0); let best = 0, yaw = 0;
  open.forEach((v, i) => {
    const a = spin + (i / WAYS) * Math.PI * 2, front = v + 0.8 * (open[(i + 1) % WAYS] + open[(i + WAYS - 1) % WAYS]);
    const right = toward ? Math.cos(a) * (toward.x - at.x) + Math.sin(a) * (toward.z - at.z) : 0, k = front * (toward ? 1 + 0.6 * (right / (Math.hypot(toward.x - at.x, toward.z - at.z) || 1)) : 1);
    if (k > best) { best = k; yaw = Math.atan2(-Math.cos(a), -Math.sin(a)); }
  });
  if (best < 0.7) return null;
  const low = w.hidden(at, 1) ? 1 : w.hidden(at, 2) ? 2 : 1, hid = w.hidden(at, low), roof = w.raycast(at.x, y + 1.2, at.z, 0, 1, 0, 5) < 5;
  // What it sees counts, and what sees it from every other side counts against it.
  return { x: at.x, y, z: at.z, yaw, low, score: best - Math.max(0, all - best) * 0.22 + (hid ? 0.8 : 0) + (roof ? 0.7 : 0) + Math.max(-0.8, Math.min(1.2, fall / (WAYS * 2) / 6)) };
}

/** How well a gun does at a distance, compared to the others. */
export function suits(w: WeaponDef, d: number) {
  if (!w.ammo) return 0;
  if (w.cls === "sniper") return d > 40 ? 1.3 : d > 18 ? 0.65 : 0.25;
  if (w.cls === "dmr") return d > 25 ? 1.15 : 0.6;
  if (w.cls === "shotgun") return d < 9 ? 1.35 : d < 16 ? 0.6 : 0.05;
  if (w.cls === "smg") return d < 14 ? 1.15 : d < 28 ? 0.8 : 0.4;
  return w.cls === "pistol" ? (d < 14 ? 0.5 : 0.25) : d < 60 ? 0.95 : 0.7;
}

/** How well two guns together do near, further off and far away. `rounds` tells how many each has, since one that is soon empty is worth less. */
export function kit(guns: { w: WeaponDef; rounds: number }[]) {
  let sum = 0;
  for (const [d, much] of [[8, 0.3], [30, 0.4], [70, 0.3]]) sum += much * guns.reduce((best, g) => Math.max(best, g.rounds > 0 ? suits(g.w, d) * Math.min(1, 0.35 + (0.65 * g.rounds) / (g.w.mag * 1.5)) : 0), 0);
  return sum;
}

/** What somebody can tell about an opponent who has not noticed them. */
export interface Chance {
  /** metres to them, how fast they go, and how much of them the leaves leave to see */
  d: number; speed: number; clear: number;
  /** they are reloading, healing or helping somebody up; they are fighting somebody else; they look the other way; they come nearer */
  busy: boolean; fights: boolean; away: boolean; nears: boolean;
}
/** How good the chance is to shoot now, from about 0 to 1.5. `calm` is how far off the aim is, in radians. */
export function worthIt(q: Chance, calm: number) {
  const hit = Math.min(1, 0.32 / q.d / (calm * (1 + Math.min(1.2, q.speed * 0.16))));
  return hit * (0.6 + 0.4 * q.clear) + (q.speed < 0.6 ? 0.2 : 0) + (q.busy ? 0.3 : 0) + (q.fights ? 0.25 : 0) + (q.away ? 0.1 : 0) - (q.nears && q.d > 15 ? 0.15 : 0);
}
