import { clamp, type Rng } from "./rng";

/** The plane that opens a battle royale: a straight line over the map at a steady speed, the same for everybody. */
export interface Flight {
  ax: number; az: number; bx: number; bz: number; y: number;
  /** room time (ms) over the first point, and how long it takes to the second. 0 ms means there is no plane. */
  from: number; ms: number;
}

/** From one side to the other, near the middle but never twice the same. It ends a little short, so the last to leave still reach land. */
export function planFlight(rng: Rng, radius: number, from: number, scale = 1): Flight {
  const a = rng.next() * Math.PI * 2, off = (rng.next() * 2 - 1) * radius * 0.3, half = Math.sqrt(radius * radius - off * off);
  const dx = Math.cos(a), dz = Math.sin(a), at = (d: number) => [dx * d - dz * off, dz * d + dx * off];
  const [ax, az] = at(-half * 0.97), [bx, bz] = at(half * 0.8), speed = radius > 1300 ? 62 : radius > 900 ? 46 : radius > 600 ? 38 : 24;
  return { ax, az, bx, bz, y: radius > 600 ? 345 : 230, from, ms: ((half * 1.77) / speed) * 1000 * scale };
}

/** Where the plane is at room time `t`. It comes in from beyond the map and flies on after the last jump. */
export function flightAt(f: Flight, t: number) {
  const k = clamp((t - f.from) / f.ms, -0.4, 1.8), dx = f.bx - f.ax, dz = f.bz - f.az, s = 1000 / f.ms;
  return { x: f.ax + dx * k, y: f.y, z: f.az + dz * k, yaw: Math.atan2(-dx, -dz), vx: dx * s, vz: dz * s, k };
}
