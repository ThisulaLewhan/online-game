import { BTN, driveSpeed, wrapAngle, type World } from "@dropzone/shared";
import type { Vehicle } from "../systems/vehicles";
import type { Leg, Spot } from "./nav";

/** A drive of one bot: where it wants to be, the course over the island, and how it is going. */
export interface Trip {
  to: Spot; legs: Leg[] | null; leg: number; since: number;
  /** backing away from something until then, and with the wheel to which side */
  back: number; side: number; slow: number; fails: number;
}
export const newTrip = (to: Spot, now: number): Trip => ({ to: { x: to.x, y: to.y, z: to.z }, legs: null, leg: 0, since: now, back: 0, side: 1, slow: 0, fails: 0 });

/** How hard it brakes for something it sees coming, in metres per second squared. */
const BRAKE = 9;

/** Free metres ahead of a vehicle in one direction, for its whole width. */
function room(w: World, v: Vehicle, yaw: number, most: number) {
  const d = v.drive, fx = -Math.sin(yaw), fz = -Math.cos(yaw), hx = v.def.half[0], keep = w.skip; let free = most; w.skip = v.hull;
  for (const o of [-hx - 0.35, -hx * 0.5, 0, hx * 0.5, hx + 0.35]) {
    const x = d.x - fz * o, z = d.z + fx * o;
    // Along the slope of the ground, or every hill would look like a wall.
    const rise = Math.max(-0.5, Math.min(0.5, (w.map.height(x + fx * 8, z + fz * 8) - w.map.height(x, z)) / 8)), up = d.air || d.y - w.map.height(d.x, d.z) > 0.5 ? 0 : rise, l = Math.hypot(1, up);
    free = Math.min(free, w.raycast(x, d.y + 0.85, z, fx / l, up / l, fz / l, most, false));
  }
  w.skip = keep; return free - v.def.half[2];
}

/**
 * The buttons for this moment, and whether the trip is over: `there` once it stands at the end, `lost` when it does not get on.
 * `people` are those it must not run over.
 */
export function steer(w: World, v: Vehicle, t: Trip, brisk: number, people: readonly Spot[], now: number): { bt: number; there: boolean; lost: boolean } {
  const d = v.drive, speed = driveSpeed(d), legs = t.legs!, out = (bt: number, there = false, lost = false) => ({ bt, there, lost });
  while (t.leg < legs.length - 1 && Math.hypot(legs[t.leg].x - d.x, legs[t.leg].z - d.z) < 5 + Math.abs(speed) * 0.25) t.leg++;
  const end = legs[legs.length - 1], left = Math.hypot(end.x - d.x, end.z - d.z), last = t.leg >= legs.length - 1;
  if (last && left < 9) return out(Math.abs(speed) > 0.8 ? BTN.JUMP | (speed > 1 ? BTN.BACK : 0) : 0, Math.abs(speed) < 2.5);
  // A point further along the course the faster it goes, which rounds off the corners of the net.
  // Between trees it keeps closely to the course, and slows down for that.
  let narrow = false; for (let k = t.leg, s = 0; k < legs.length && s < 6 + Math.abs(speed) * 1.2; k++) { if (legs[k].tight) narrow = true; if (k > 0) s += Math.hypot(legs[k].x - legs[k - 1].x, legs[k].z - legs[k - 1].z); }
  const ahead = (narrow ? 5 : 7) + Math.abs(speed) * (narrow ? 0.4 : 0.55); let look = ahead, at = legs[t.leg], px = d.x, pz = d.z;
  for (let k = t.leg; k < legs.length; k++) { const l = Math.hypot(legs[k].x - px, legs[k].z - pz); at = legs[k]; if (l >= look) break; look -= l; px = legs[k].x; pz = legs[k].z; }
  let off = wrapAngle(Math.atan2(-(at.x - d.x), -(at.z - d.z)) - d.yaw);
  if (now < t.back) return out(BTN.BACK | (t.side > 0 ? BTN.RIGHT : BTN.LEFT));
  // How sharply the course bends within the distance it needs to slow down.
  let bend = 0, far = 0, was = Math.atan2(-(legs[t.leg].x - d.x), -(legs[t.leg].z - d.z)); px = legs[t.leg].x; pz = legs[t.leg].z; far = Math.hypot(px - d.x, pz - d.z);
  let most = v.def.top * brisk; if (narrow) most = Math.min(most, 6 + 3 * brisk);
  for (let k = t.leg + 1; k < legs.length && far < 45; k++) {
    const dir = Math.atan2(-(legs[k].x - px), -(legs[k].z - pz)), l = Math.hypot(legs[k].x - px, legs[k].z - pz); bend = bend * 0.5 + wrapAngle(dir - was);
    // Radius of the corner from its angle, and the speed the tyres hold there.
    const r = 7 / Math.max(0.05, Math.abs(bend)); if (Math.abs(bend) > 0.5) most = Math.min(most, Math.sqrt(v.def.grip * 0.6 * r + 2 * BRAKE * 0.7 * Math.max(0, far - 5)));
    was = dir; far += l; px = legs[k].x; pz = legs[k].z;
  }
  if (last || left < 40) most = Math.min(most, Math.sqrt(2 * BRAKE * 0.6 * Math.max(1, left - 6)) + 1);
  if (Math.abs(off) > 0.35) most = Math.min(most, Math.abs(off) > 1 ? 5 : 9);
  // Trees, rocks and other vehicles are not on the course. It goes around on the side with more room.
  const sight = 9 + Math.max(0, speed) * 1.5, free = room(w, v, d.yaw + Math.max(-0.35, Math.min(0.35, off)), sight);
  if (free < sight - v.def.half[2] - 0.5) {
    const base = d.yaw + Math.max(-0.35, Math.min(0.35, off)); let best = free, turn = 0;
    for (const a of [0.22, -0.22, 0.45, -0.45, 0.75, -0.75]) { const f = room(w, v, base + a, sight) - Math.abs(a) * 2; if (f > best + 1.5) { best = f; turn = a; } }
    off = wrapAngle(base + turn - d.yaw); most = Math.min(most, Math.sqrt(2 * BRAKE * Math.max(0.3, best - 1)) + 1.5);
  }
  const alone = most;
  for (const q of people) {
    const x = q.x - d.x, z = q.z - d.z, on = -Math.sin(d.yaw) * x - Math.cos(d.yaw) * z, by = Math.abs(Math.cos(d.yaw) * x - Math.sin(d.yaw) * z);
    if (on > 0 && on < sight && by < v.def.half[0] + 1 && Math.abs(q.y - d.y) < 2.5) most = Math.min(most, Math.sqrt(2 * BRAKE * Math.max(0, on - v.def.half[2] - 2)));
  }
  let bt = 0;
  // The wheel turns by itself for as long as a key is held, so it lets go when it points the right way.
  const want = Math.max(-v.def.turn, Math.min(v.def.turn, Math.atan2(2 * v.def.base * Math.sin(off), ahead) * 1.6));
  if (want > d.steer + 0.03) bt |= BTN.LEFT; else if (want < d.steer - 0.03) bt |= BTN.RIGHT;
  if (speed < most - 0.4) bt |= BTN.FWD; else if (speed > most + 1.5) bt |= BTN.BACK;
  // It does not move although it wants to: back a little, with the wheel the other way.
  if (Math.abs(speed) > 1.2 || (most < 1.5 && alone > most)) t.slow = 0; else t.slow ||= now;
  if (t.slow && now - t.slow > 1100) { t.slow = 0; t.back = now + 1100 + t.fails * 350; t.side = off >= 0 ? 1 : -1; if (++t.fails > 5) return out(BTN.JUMP, false, true); }
  return out(bt);
}
