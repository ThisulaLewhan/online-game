import {
  BREATH_S, STEP_DT, VEHICLES, VEHICLE_IDS, canReach, driveSpeed, driveStep, lerp, newDrive, newHull, seatAt, setHull, wrapAngle,
  type Box, type DriveState, type Rng, type VehicleDef, type World, type ZoneCircle,
} from "@dropzone/shared";
import { VehicleState, type RoomState } from "../schemas/state";
import type { Combatant } from "./player";

const HISTORY_MS = 700;
const SEATS = ["s0", "s1", "s2", "s3"] as const;

/** Private server-side half of a vehicle. */
export class Vehicle {
  hull: Box = newHull();
  /** the exact tank; the public one is rounded */
  fuel: number;
  hp: number;
  /** who last hurt it, and so gets the credit when it blows up */
  by: Combatant | null = null;
  burning = false;
  private owed = 0;
  private past: { t: number; x: number; y: number; z: number; yaw: number }[] = [];

  constructor(public id: string, public state: VehicleState, public def: VehicleDef, public drive: DriveState, fuel: number) {
    this.fuel = fuel; this.hp = def.hp;
    this.publish();
  }
  get power() { return this.fuel > 0 && this.hp > 0; }
  seats() { return SEATS.slice(0, this.def.seats.length).map((k) => this.state[k]); }
  seatOf(id: string) { return this.seats().indexOf(id); }
  setSeat(i: number, id: string) { this.state[SEATS[i]] = id; }

  step(world: World, buttons: number) {
    driveStep(world, this.drive, this.def, buttons, this.power, this.hull);
    setHull(this.hull, this.drive, this.def);
    if (this.power && buttons & 3) this.fuel = Math.max(0, this.fuel - this.def.burn * STEP_DT);
  }
  /** Rolls on by itself for the time that passed. */
  coast(world: World, ms: number) {
    const d = this.drive;
    if (!d.air && Math.abs(d.vx) + Math.abs(d.vz) < 0.01 && Math.abs(d.vy) < 0.5 && Math.abs(d.pitch) < 0.4) { this.owed = 0; return 0; }
    this.owed = Math.min(this.owed + ms / 1000 / STEP_DT, 12);
    let hit = 0;
    for (; this.owed >= 1; this.owed--) { this.step(world, 0); hit = Math.max(hit, d.hit); }
    return hit;
  }
  publish() {
    const s = this.state, d = this.drive, set = (k: "x" | "y" | "z" | "yaw" | "pitch" | "roll" | "steer" | "speed", v: number) => { v = Math.fround(Math.round(v * 1000) / 1000); if (s[k] !== v) s[k] = v; };
    set("x", d.x); set("y", d.y); set("z", d.z); set("yaw", wrapAngle(d.yaw)); set("pitch", d.pitch); set("roll", d.roll); set("steer", d.steer); set("speed", driveSpeed(d));
    const hp = Math.max(0, Math.ceil(this.hp)), fuel = Math.ceil(this.fuel);
    if (s.hp !== hp) s.hp = hp;
    if (s.fuel !== fuel) s.fuel = fuel;
    setHull(this.hull, d, this.def);
  }
  remember(t: number) {
    const d = this.drive;
    this.past.push({ t, x: d.x, y: d.y, z: d.z, yaw: d.yaw });
    while (this.past.length && this.past[0].t < t - HISTORY_MS) this.past.shift();
  }
  /** Puts the hull where it was at room time `t`, for judging a shot. `publish` puts it back. */
  rewind(t: number) {
    const h = this.past;
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1], b = h[i];
      if (a.t > t) continue;
      const k = Math.min(1, (t - a.t) / Math.max(1, b.t - a.t));
      setHull(this.hull, { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * k }, this.def);
      return;
    }
  }
  seatPos(i: number) { return seatAt(this.drive, this.def, i); }
}

/** Every vehicle of a match. */
export class Garage {
  readonly all = new Map<string, Vehicle>();
  private next = 1;
  constructor(private state: RoomState, private world: World) {}

  add(kind: VehicleDef["id"], x: number, y: number, z: number, yaw: number, fuel: number) {
    const s = new VehicleState(), id = String(this.next++);
    s.kind = kind;
    const v = new Vehicle(id, s, VEHICLES[kind], newDrive(x, y, z, yaw), fuel);
    this.all.set(id, v);
    this.state.vehicles.set(id, s);
    this.world.movers.push(v.hull);
    return v;
  }
  /** Leaves vehicles at a random choice of the map's parking places. */
  /** Puts `n` vehicles at the roadside, somewhere else every match and well apart. */
  scatter(rng: Rng, n: number, inside?: ZoneCircle) {
    const free = this.world.map.parks.filter((p) => (!inside || Math.hypot(p.x - inside.x, p.z - inside.z) < inside.r - 5) && this.world.clear(p.x, p.z, 2.1, p.y + 0.5, p.y + 1.8));
    for (let i = free.length - 1; i > 0; i--) { const j = rng.int(i + 1); [free[i], free[j]] = [free[j], free[i]]; }
    const taken: typeof free = [];
    // Where there is not enough road to keep that distance, they may stand closer.
    for (const gap of this.world.map.size === "S" ? [60, 30, 12] : [130, 70, 12]) for (const p of free) {
      if (taken.length >= n) break;
      if (taken.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < gap)) continue;
      // The first three are one of each, then it is up to chance.
      this.add(taken.length < 3 ? VEHICLE_IDS[taken.length] : rng.pick(VEHICLE_IDS), p.x, p.y, p.z, p.yaw + (rng.chance(0.5) ? Math.PI : 0), rng.range(30, 80));
      taken.push(p);
    }
  }
  /** The vehicle behind a box a ray ended on. */
  byHull(b: Box | undefined) { for (const v of this.all.values()) if (v.hull === b) return v; return null; }
  of(c: Combatant) { return c.state.ride ? this.all.get(c.state.ride) ?? null : null; }

  enter(c: Combatant, v: Vehicle) {
    const i = v.seats().indexOf("");
    if (i < 0 || v.hp <= 0) return false;
    c.cancelActions();
    v.setSeat(i, c.state.id);
    c.state.ride = v.id; c.state.seat = i;
    this.carry(c, v);
    return true;
  }
  /** Moves someone to the next free seat of the vehicle they are in. */
  shift(c: Combatant, v: Vehicle) {
    const s = v.seats();
    for (let k = 1; k < s.length; k++) {
      const i = (c.state.seat + k) % s.length;
      if (s[i]) continue;
      v.setSeat(c.state.seat, ""); v.setSeat(i, c.state.id);
      c.cancelActions();
      c.state.seat = i;
      return;
    }
  }
  /** Someone in a seat goes where the vehicle goes. */
  carry(c: Combatant, v: Vehicle) {
    const [x, y, z] = v.seatPos(c.state.seat), m = c.move;
    m.x = x; m.y = y; m.z = z; m.vx = v.drive.vx; m.vy = 0; m.vz = v.drive.vz;
    m.grounded = true; m.stance = 1; m.vault = m.cool = 0; m.climb = m.swim = false; m.air = BREATH_S; m.impact = 0;
  }
  /** Steps out on whichever side has room, the driver's first. */
  leave(c: Combatant) {
    const v = this.of(c);
    c.state.ride = "";
    if (!v) return;
    v.setSeat(c.state.seat, "");
    const d = v.drive, [hx, , hz] = v.def.half, cy = Math.cos(d.yaw), sy = Math.sin(d.yaw), [sx, y0, sz] = v.seatPos(c.state.seat), left = (v.def.seats[c.state.seat]?.[0] ?? 0) <= 0 ? -1 : 1, m = c.move, w = this.world, keep = w.skip;
    w.skip = v.hull;
    let out: [number, number, number] = [d.x, d.y + v.def.half[1] + 0.05, d.z];
    for (const [lx, lz] of [[left * (hx + 0.5), 0], [-left * (hx + 0.5), 0], [left * (hx + 0.5), hz * 0.7], [-left * (hx + 0.5), hz * 0.7], [0, hz + 0.6], [0, -hz - 0.6]]) {
      const x = d.x + lx * cy + lz * sy, z = d.z - lx * sy + lz * cy, y = w.groundAt(x, z, d.y + 1);
      if (Math.abs(y - d.y) > 1.6 || !w.clear(x, z, 0.36, y + 0.46, y + 1.75)) continue;
      const dx = x - sx, dy = y + 1.1 - (y0 + 1), dz = z - sz, l = Math.hypot(dx, dy, dz);
      if (w.raycast(sx, y0 + 1, sz, dx / l, dy / l, dz / l, l) < l - 0.05) continue;
      out = [x, y, z]; break;
    }
    w.skip = keep;
    m.x = out[0]; m.y = out[1]; m.z = out[2]; m.vx = d.vx * 0.5; m.vz = d.vz * 0.5; m.vy = 0; m.stance = 0; m.grounded = false;
  }
}
/** Close enough to a vehicle to use it, with nothing in between. */
export function nearVehicle(world: World, c: Combatant, v: Vehicle, range: number) {
  const m = c.move, d = v.drive, keep = world.skip, lx = m.x - d.x, lz = m.z - d.z, cy = Math.cos(d.yaw), sy = Math.sin(d.yaw);
  const ex = Math.max(0, Math.abs(lx * cy - lz * sy) - v.def.half[0]), ez = Math.max(0, Math.abs(lx * sy + lz * cy) - v.def.half[2]);
  if (Math.hypot(ex, ez) > range || Math.abs(m.y - d.y) > 2) return false;
  world.skip = v.hull;
  // Reaching the nearest point of it is enough; `canReach` wants something at arm's length.
  const k = Math.min(1, 2 / (Math.hypot(lx, lz) || 1)), ok = canReach(world, m, { x: m.x - lx * k, y: d.y + 0.5, z: m.z - lz * k }, 1);
  world.skip = keep;
  return ok;
}
