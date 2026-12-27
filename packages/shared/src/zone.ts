import { clamp, lerp, type Rng } from "./rng";

export interface ZoneStage { wait: number; shrink: number; radius: number; dps: number }

/** Seconds and metres. Totals about 9 minutes; the last circle closes fully so a match always ends. */
export const ZONE_STAGES: ZoneStage[] = [
  { wait: 110, shrink: 45, radius: 155, dps: 1.5 },
  { wait: 65, shrink: 40, radius: 92, dps: 3 },
  { wait: 50, shrink: 35, radius: 50, dps: 6 },
  { wait: 40, shrink: 30, radius: 24, dps: 10 },
  { wait: 30, shrink: 25, radius: 9, dps: 16 },
  { wait: 20, shrink: 25, radius: 0, dps: 24 },
];
export const ZONE_START_RADIUS = 290;

export interface ZoneCircle { x: number; z: number; r: number }

/** Every circle sits fully inside the previous one. */
export function planZones(rng: Rng, mapRadius = ZONE_START_RADIUS): ZoneCircle[] {
  // Smaller maps get proportionally smaller circles.
  const k = mapRadius / ZONE_START_RADIUS, out: ZoneCircle[] = [{ x: 0, z: 0, r: mapRadius }];
  for (const s of ZONE_STAGES) {
    const p = out[out.length - 1];
    // The first circle stays near the centre so it never lands mostly on water.
    const r = s.radius * k, room = Math.min(p.r - r, 85 * k);
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * room;
    out.push({ x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, r });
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
