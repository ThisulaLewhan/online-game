import { STEP_DT } from "./constants";
import type { Box } from "./map";
import { sampleGrid } from "./map";
import { BTN } from "./protocol";
import { clamp } from "./rng";
import type { World } from "./physics";

/** How long the alarm of a parked car goes on after a shot. */
export const ALARM_MS = 15000;
export type VehicleKind = "jeep" | "buggy" | "bike";
export interface VehicleDef {
  id: VehicleKind;
  name: string;
  /** seats as [right, up, back] from the middle of the vehicle at road level; the first one drives */
  seats: [number, number, number][];
  /** half width, height of the body, half length */
  half: [number, number, number];
  base: number; track: number;
  /** metres per second, and per second squared */
  top: number; reverse: number; accel: number; brake: number;
  /** sideways hold of the tyres, and the sharpest steering angle */
  grip: number; turn: number;
  /** share of the top speed left away from roads */
  rough: number;
  hp: number;
  /** percent of the tank burned per second at full throttle */
  burn: number;
}
export const VEHICLES: Record<VehicleKind, VehicleDef> = {
  jeep: { id: "jeep", name: "Four-seat jeep", seats: [[-0.42, 0.42, -0.1], [0.42, 0.42, -0.1], [-0.42, 0.5, 0.95], [0.42, 0.5, 0.95]], half: [0.95, 1.05, 2.05], base: 2.6, track: 1.6, top: 25, reverse: 8, accel: 7.5, brake: 17, grip: 9.5, turn: 0.56, rough: 0.7, hp: 900, burn: 1.7 },
  buggy: { id: "buggy", name: "Two-seat buggy", seats: [[-0.36, 0.3, 0.15], [0.36, 0.3, 0.15]], half: [0.9, 0.85, 1.65], base: 2.2, track: 1.6, top: 29, reverse: 8, accel: 10, brake: 18, grip: 10.5, turn: 0.6, rough: 0.82, hp: 620, burn: 1.6 },
  bike: { id: "bike", name: "Motorcycle", seats: [[0, 0.42, 0.12], [0, 0.52, 0.72]], half: [0.32, 0.85, 1.05], base: 1.45, track: 0.4, top: 33, reverse: 3, accel: 12, brake: 17, grip: 11, turn: 0.62, rough: 0.72, hp: 320, burn: 1.25 },
};
export const VEHICLE_IDS = Object.keys(VEHICLES) as VehicleKind[];

export interface DriveState { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; vx: number; vy: number; vz: number; steer: number; air: boolean; /** speed lost against something in the last step */ hit: number }
export const newDrive = (x: number, y: number, z: number, yaw: number): DriveState => ({ x, y, z, yaw, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, steer: 0, air: false, hit: 0 });
export const driveSpeed = (d: { vx: number; vz: number; yaw: number }) => -Math.sin(d.yaw) * d.vx - Math.cos(d.yaw) * d.vz;

/** The box other things bump into. Kept low, so whoever sits inside can be seen and hit. */
export function setHull(b: Box, d: { x: number; y: number; z: number; yaw: number }, def: VehicleDef) {
  const [hx, h, hz] = def.half;
  b.x = d.x; b.y = d.y + 0.25 + (h - 0.25) / 2; b.z = d.z; b.hx = hx; b.hy = (h - 0.25) / 2; b.hz = hz;
  b.yaw = d.yaw; b.c = Math.cos(d.yaw); b.s = Math.sin(d.yaw);
  return b;
}
export const newHull = (): Box => ({ x: 0, y: -99, z: 0, hx: 1, hy: 1, hz: 1, yaw: 0, c: 1, s: 0, mat: "metal", tint: 0, vis: false, solid: true });

/** Where somebody in a seat has their feet. */
export function seatAt(d: { x: number; y: number; z: number; yaw: number; pitch: number; roll?: number }, def: VehicleDef, seat: number): [number, number, number] {
  const [lx, ly, lz] = def.seats[seat] ?? def.seats[0], c = Math.cos(d.yaw), s = Math.sin(d.yaw);
  return [d.x + lx * c + lz * s, d.y + ly - lz * Math.sin(d.pitch) + lx * Math.sin(d.roll ?? 0), d.z - lx * s + lz * c];
}

const G = 18;
/** Speed at which a vehicle goes through fences, crates and other light wood. */
const RAM = 2.5;
/** Below this level the engine is under water. */
export const SUNK = -1.15;
/**
 * One fixed step of a vehicle. Shared by the server and the driver's browser, like walking is. `power` is false when
 * the tank is empty or the engine is gone; then it rolls to a stop.
 */
export function driveStep(w: World, d: DriveState, def: VehicleDef, buttons: number, power: boolean, self: Box) {
  const dt = STEP_DT, keep = w.skip;
  w.skip = self;
  d.hit = 0;
  // An engine under water is no use to anyone.
  if (d.y < SUNK) power = false;
  const gas = power && buttons & BTN.FWD ? 1 : 0, back = buttons & BTN.BACK ? 1 : 0, turn = (buttons & BTN.LEFT ? 1 : 0) - (buttons & BTN.RIGHT ? 1 : 0), hand = !!(buttons & BTN.JUMP);
  let fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), v = d.vx * fx + d.vz * fz, side = d.vx * -fz + d.vz * fx;
  const wade = d.y < -0.45, road = d.y - w.map.height(d.x, d.z) > 0.12 || sampleGrid(w.map.grid, w.map.road, d.x, d.z) > 0.3, top = def.top * (wade ? 0.25 : road ? 1 : def.rough);

  const goal = (turn * def.turn) / (1 + Math.pow(Math.abs(v) / 10, 1.5));
  d.steer += clamp(goal - d.steer, -2.4 * dt, 2.4 * dt);
  if (!d.air) {
    const idle = !gas && !back;
    if (gas) v += (v < -0.3 ? def.brake : def.accel * Math.max(0, 1 - Math.max(0, v) / top)) * dt;
    if (back) v = v > 0.3 ? Math.max(0, v - def.brake * dt) : power ? Math.max(-def.reverse, v - def.accel * 0.5 * dt) : v;
    // Slopes pull; a standing vehicle holds on all but the steepest.
    const pull = -G * 0.5 * Math.sin(d.pitch);
    if (!idle || Math.abs(v) > 0.6 || Math.abs(d.pitch) > 0.42) v += pull * dt;
    const slow = (idle ? 2.2 : 0) + (hand ? 13 : 0) + (v > top ? 7 : 0) + (wade ? Math.abs(v) * 1.5 : 0);
    v -= clamp(v, -slow * dt, slow * dt);
    let rate = (v * Math.tan(d.steer)) / def.base;
    const most = (def.grip * (hand ? 1.5 : 1)) / Math.max(1, Math.abs(v));
    rate = clamp(rate, -most, most);
    d.yaw += rate * dt;
    side *= Math.exp(-(hand ? 1.6 : def.grip * 0.62) * dt);
    // Turning the body turns the direction of travel with it; what the tyres cannot hold becomes a slide.
    const ox = d.vx, oz = d.vz;
    fx = -Math.sin(d.yaw); fz = -Math.cos(d.yaw);
    const drift = clamp(-rate * v * dt * (hand ? 0.8 : 0.16), -1, 1);
    d.vx = fx * v + -fz * (side - drift); d.vz = fz * v + fx * (side - drift);
    if (idle && Math.hypot(d.vx, d.vz) < 0.12 && Math.abs(d.pitch) < 0.42 && Math.hypot(ox, oz) < 0.3) d.vx = d.vz = 0;
  }
  d.x += d.vx * dt; d.z += d.vz * dt;

  // Three circles along the body stand in for its shape.
  const R = def.half[0], n = def.half[2] - R, lo = d.y + 0.5, hi = d.y + def.half[1] + 0.35;
  for (const o of [-n, 0, n]) {
    const ox = -fx * o, oz = -fz * o;
    w.pushCircle(d.x + ox, d.z + oz, R, lo, hi, (nx, nz, p, b) => {
      // Light wood gives way and takes a little of the speed with it.
      if (b?.weak && d.vx * nx + d.vz * nz < -RAM && w.ram(b)) { d.vx *= 0.93; d.vz *= 0.93; return; }
      p = Math.min(p, 0.5);
      d.x += nx * p; d.z += nz * p;
      d.yaw += (oz * nx - ox * nz) * p * 0.22;
      const vn = d.vx * nx + d.vz * nz;
      if (vn < 0) { d.hit = Math.max(d.hit, -vn); d.vx -= vn * nx * 1.2; d.vz -= vn * nz * 1.2; }
    });
  }
  const far = Math.hypot(d.x, d.z), edge = w.map.radius - 2;
  if (far > edge) { d.x *= edge / far; d.z *= edge / far; d.vx *= 0.9; d.vz *= 0.9; }

  // Wheels follow the ground under them.
  const b = def.base / 2, t = def.track / 2, max = d.y + 0.55, at = (lx: number, lz: number) => w.groundAt(d.x - lx * fz - lz * fx, d.z + lx * fx - lz * fz, max, 0.1);
  const front = at(0, -b), rear = at(0, b), left = at(-t, 0), right = at(t, 0), g = Math.max((front + rear) / 2, Math.min(front, rear), (left + right) / 2);
  const ny = d.y + d.vy * dt;
  if (ny <= g + 0.02 || (!d.air && ny - g < 0.2 && d.vy < 1.2)) {
    if (d.air && d.vy < -9) d.hit = Math.max(d.hit, -d.vy - 4);
    const y = ny < g ? Math.min(g, d.y + (5 + Math.hypot(d.vx, d.vz) * 0.9) * dt) : Math.max(g, ny - 4 * dt);
    d.vy = d.air ? 0 : clamp((y - d.y) / dt, -7, 5) * 0.7;
    // On a slope too steep to climb in time, the body still stays out of the hillside.
    d.y = Math.max(y, w.map.height(d.x, d.z) - 0.8); d.air = false;
  } else { d.y = ny; d.air = true; }
  d.vy -= G * dt;
  const k = Math.min(1, (d.air ? 1.2 : 11) * dt);
  d.pitch += ((d.air ? 0 : Math.atan2(front - rear, def.base)) - d.pitch) * k;
  d.roll += ((d.air || def.id === "bike" ? 0 : Math.atan2(right - left, def.track)) - d.roll) * k;
  w.skip = keep;
}
