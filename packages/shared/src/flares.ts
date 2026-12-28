import { lerp } from "./rng";

/** A flare that was shot into the sky: where the shooter stood and when. */
export interface Flare { x: number; y: number; z: number; at: number }

/** Flares somebody can carry, how long one climbs, how long it burns after that, and how far its light reaches on the ground. */
export const MAX_FLARES = 1;
export const FLARE_RISE_MS = 1500, FLARE_BURN_MS = 20000, FLARE_REACH = 75;
const TOP = 62, LOW = 26;

/** Straight up, so it hangs over whoever fired it, then slowly down on its little parachute. `light` is 0 while it climbs and once it is out. */
export function flareAt(f: Flare, now: number): { y: number; light: number } | null {
  const t = now - f.at;
  if (t < 0 || t > FLARE_RISE_MS + FLARE_BURN_MS) return null;
  if (t < FLARE_RISE_MS) { const k = 1 - t / FLARE_RISE_MS; return { y: f.y + 1.8 + (TOP - 1.8) * (1 - k * k), light: 0 }; }
  const k = (t - FLARE_RISE_MS) / FLARE_BURN_MS;
  return { y: f.y + lerp(TOP, LOW, k), light: Math.min(1, (t - FLARE_RISE_MS) / 250, (1 - k) * 8) };
}
