import { HARM } from "./constants";
import { clamp, lerp, type Rng } from "./rng";

export interface ZoneStage { wait: number; shrink: number; radius: number; dps: number }

/** Seconds and metres. Totals about 10 minutes; the last circle closes fully so a match always ends. */
export const ZONE_STAGES: ZoneStage[] = [
  { wait: 110, shrink: 65, radius: 155, dps: 1.5 * HARM },
  { wait: 65, shrink: 50, radius: 92, dps: 3 * HARM },
  { wait: 50, shrink: 40, radius: 50, dps: 6 * HARM },
  { wait: 40, shrink: 30, radius: 24, dps: 10 * HARM },
  { wait: 30, shrink: 25, radius: 9, dps: 16 * HARM },
  { wait: 20, shrink: 25, radius: 0, dps: 24 * HARM },
];
/** How long the whole schedule takes at its normal pace. */
export const ZONE_SECONDS = ZONE_STAGES.reduce((a, s) => a + s.wait + s.shrink, 0);
export const ZONE_START_RADIUS = 290;

export interface ZoneCircle { x: number; z: number; r: number }

/**
 * Picks where the match will end first, anywhere on the map that `land` accepts, then lays the circles around it.
 * Every circle sits fully inside the previous one and still holds the final spot, and where it goes is random.
 */
export function planZones(rng: Rng, mapRadius = ZONE_START_RADIUS, land: (x: number, z: number) => boolean = () => true): ZoneCircle[] {
  // Circles keep their proportion to the size of the map.
  const k = mapRadius / ZONE_START_RADIUS, out: ZoneCircle[] = [{ x: 0, z: 0, r: mapRadius }];
  const inside = (c: ZoneCircle, room: number) => { const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * room; return { x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d }; };
  let end = { x: 0, z: 0 };
  for (let i = 0; i < 80; i++) { const e = inside(out[0], mapRadius * 0.78); if (land(e.x, e.z)) { end = e; break; } }
  for (const s of ZONE_STAGES) {
    const p = out[out.length - 1], r = s.radius * k, room = p.r - r;
    let c: { x: number; z: number } | null = null;
    for (let i = 0; i < 40 && !c; i++) { const t = inside(p, room); if (Math.hypot(t.x - end.x, t.z - end.z) <= r) c = t; }
    if (!c) { const dx = end.x - p.x, dz = end.z - p.z, l = Math.hypot(dx, dz) || 1, d = Math.min(l, room); c = { x: p.x + (dx / l) * d, z: p.z + (dz / l) * d }; }
    out.push({ ...c, r });
  }
  return out;
}

export interface ZoneNow { stage: number; shrinking: boolean; endsIn: number; x: number; z: number; r: number; next: ZoneCircle; dps: number }

export function zoneAt(plan: ZoneCircle[], elapsed: number, scale: number): ZoneNow {
  let t = Math.max(0, elapsed);
  for (let i = 0; i < ZONE_STAGES.length; i++) {
    const s = ZONE_STAGES[i], cur = plan[i], next = plan[i + 1];
    const wait = s.wait * scale, shrink = s.shrink * scale;
    if (t < wait) return { stage: i, shrinking: false, endsIn: wait - t, ...cur, next, dps: s.dps };
    t -= wait;
    if (t < shrink) {
      const k = clamp(t / shrink, 0, 1);
      return {
        stage: i, shrinking: true, endsIn: shrink - t, next, dps: s.dps,
        x: lerp(cur.x, next.x, k), z: lerp(cur.z, next.z, k), r: lerp(cur.r, next.r, k),
      };
    }
    t -= shrink;
  }
  const last = plan[plan.length - 1];
  return { stage: ZONE_STAGES.length - 1, shrinking: false, endsIn: 0, ...last, next: last, dps: ZONE_STAGES[ZONE_STAGES.length - 1].dps };
}
