import { HARM, STEP_DT } from "./constants";
import type { World } from "./physics";
import type { ThrowKind } from "./protocol";
import { clamp } from "./rng";
import { heightOf } from "./physics";

export const THROWS: Record<ThrowKind, { name: string; fuse: number }> = { frag: { name: "Frag grenade", fuse: 3600 }, smoke: { name: "Smoke grenade", fuse: 1900 }, stone: { name: "Stone", fuse: 1900 } };
/** Radius in metres and damage right next to it. */
export const BOOMS = { frag: { r: 8.5, dmg: 175 * HARM }, fuelcan: { r: 7, dmg: 150 * HARM }, vehicle: { r: 9, dmg: 220 * HARM } } as const;
export const SMOKE_R = 6.2, SMOKE_MS = 24000, SMOKE_GROW_MS = 1800;
/** Metres per second of a throw without any swing, and with a full one. */
export const THROW_SPEED: [number, number] = [6, 21];
const SPEED = THROW_SPEED, R = 0.07;

export interface Nade { x: number; y: number; z: number; vx: number; vy: number; vz: number; bounced: number }

/** A grenade as it leaves the hand. Aiming level still throws a little upwards, as an arm does. */
export function throwFrom(w: World, p: { x: number; y: number; z: number; stance: number }, yaw: number, pitch: number, power: number, carry: { x: number; z: number } = { x: 0, z: 0 }): Nade {
  const v = SPEED[0] + (SPEED[1] - SPEED[0]) * clamp(power, 0, 1), a = clamp(pitch + 0.2, -1.4, 1.4), h = Math.cos(a), x = p.x, y = p.y + heightOf(p.stance) - 0.15, z = p.z;
  const rx = Math.cos(yaw), rz = -Math.sin(yaw), side = Math.max(0, w.raycast(x, y, z, rx, 0, rz, 0.34, false) - 0.12);
  return { x: x + rx * side, y, z: z + rz * side, vx: -Math.sin(yaw) * h * v + carry.x * 0.5, vy: Math.sin(a) * v, vz: -Math.cos(yaw) * h * v + carry.z * 0.5, bounced: 0 };
}

/** One 60 Hz step of flight, with bounces. */
export function nadeStep(w: World, n: Nade) {
  let left = STEP_DT;
  n.vy -= 14 * STEP_DT;
  for (let i = 0; i < 3 && left > 1e-5; i++) {
    const v = Math.hypot(n.vx, n.vy, n.vz);
    if (v < 0.05) { n.vx = n.vy = n.vz = 0; return; }
    const dx = n.vx / v, dy = n.vy / v, dz = n.vz / v, far = v * left, t = w.raycast(n.x, n.y, n.z, dx, dy, dz, far + R);
    if (t >= far + R) { n.x += dx * far; n.y += dy * far; n.z += dz * far; return; }
    const go = Math.max(0, t - R);
    n.x += dx * go; n.y += dy * go; n.z += dz * go; left -= go / v;
    const [nx, ny, nz] = w.normal(n.x + dx * R, n.y + dy * R, n.z + dz * R), vn = n.vx * nx + n.vy * ny + n.vz * nz;
    // Bounces lose most of their speed into the ground and some of it along.
    const back = vn > -1.2 && ny > 0.6 ? 1 : 1.38, drag = ny > 0.6 ? 0.78 : 0.88;
    n.vx = (n.vx - back * vn * nx) * drag; n.vy = (n.vy - back * vn * ny) * drag; n.vz = (n.vz - back * vn * nz) * drag;
    n.x += nx * 0.004; n.y += ny * 0.004; n.z += nz * 0.004; n.bounced++;
  }
}

/** Damage at a distance from a blast, before cover and armour. */
export const blastAt = (k: keyof typeof BOOMS, dist: number) => { const { r, dmg } = BOOMS[k]; return dist >= r ? 0 : dmg * Math.min(1, 1.15 * Math.pow(1 - dist / r, 1.15) + 0.06); };

/** How much of someone a blast can see: 0 behind a wall, 1 in the open. */
export function exposure(w: World, x: number, y: number, z: number, p: { x: number; y: number; z: number; stance: number }) {
  const h = heightOf(p.stance); let seen = 0;
  for (const f of [0.15, 0.55, 0.92]) {
    const dx = p.x - x, dy = p.y + h * f - y, dz = p.z - z, l = Math.hypot(dx, dy, dz) || 1;
    if (w.raycast(x, y, z, dx / l, dy / l, dz / l, l) >= l - 0.3) seen++;
  }
  return seen / 3;
}

/** Whether smoke hides one point from another. */
export function smoked(clouds: Iterable<{ x: number; y: number; z: number; r: number }>, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz || 1;
  for (const c of clouds) {
    const t = clamp(((c.x - ax) * dx + (c.y - ay) * dy + (c.z - az) * dz) / l2, 0, 1);
    if (Math.hypot(ax + dx * t - c.x, ay + dy * t - c.y, az + dz * t - c.z) < c.r * 0.85) return true;
  }
  return false;
}
