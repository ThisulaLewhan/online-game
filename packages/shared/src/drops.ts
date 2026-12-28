import { ZONE_SECONDS } from "./zone";
import type { Box } from "./map";
import type { Flight } from "./flight";
import type { MapSize } from "./maps";
import type { Rng } from "./rng";

/** A crate of rare things that a plane throws out in the middle of a royale. Everybody sees it coming. */
export interface AirDrop {
  /** where it comes to rest */
  x: number; y: number; z: number;
  /** height it leaves the plane at, and the direction the plane flies */
  top: number; yaw: number;
  /** room time (ms) it leaves the plane and reaches the ground */
  at: number; land: number;
  /** room time until which it shines and calls. Then it burns with whatever is left. 0 for any other crate */
  lit: number;
}
/** Half the width of the crate, and its height. */
export const CRATE = { half: 0.8, h: 1.2 };
/** How long the plane is on its way before the crate leaves it, and how long the crate hangs from its parachute. */
export const DROP_LEAD_MS = 9000, DROP_FALL_MS = 24000;
/** The siren of the crate that comes at midnight wails in waves. In the quiet between them the dead wander off. */
export const SIREN_ON_MS = 20000, SIREN_OFF_MS = 30000;
export const sirenOn = (d: Pick<AirDrop, "land" | "lit">, now: number) => now >= d.land && now < d.lit && (now - d.land) % (SIREN_ON_MS + SIREN_OFF_MS) < SIREN_ON_MS;
const PLANE_SPEED = 42;

/** Shares of the zone's whole schedule at which crates come: not at the start, and never when the zone is almost closed.
 * With zombies about only one comes, and it is down before dark. The crate with the light at midnight takes the place of the second. */
export function planDrops(rng: Rng, size: MapSize, zombies = false): number[] {
  if (zombies) return [rng.range(0.17, 0.23)];
  const first = rng.range(0.2, 0.3);
  return size !== "S" || rng.chance(0.5) ? [first, rng.range(0.42, 0.52)] : [first + 0.1];
}
export const dropSeconds = (share: number, pace: number) => share * ZONE_SECONDS * pace;

/** Height of the crate's bottom at room time `t`, or null while it is still in the plane. */
export function crateY(d: AirDrop, t: number): number | null {
  if (t < d.at) return null;
  return t >= d.land ? d.y : d.top + (d.y - d.top) * ((t - d.at) / (d.land - d.at));
}
/** The line of the plane that brings it. */
export function cargoFlight(d: AirDrop): Flight {
  const dx = -Math.sin(d.yaw), dz = -Math.cos(d.yaw), before = (PLANE_SPEED * DROP_LEAD_MS) / 1000;
  return { ax: d.x - dx * before, az: d.z - dz * before, bx: d.x + dx * before, bz: d.z + dz * before, y: d.top + 4, from: d.at - DROP_LEAD_MS, ms: DROP_LEAD_MS * 2 };
}
/** The crate as something to bump into and hide behind, once it is down. */
export const crateBox = (d: AirDrop): Box => ({ x: d.x, y: d.y + CRATE.h / 2, z: d.z, hx: CRATE.half, hy: CRATE.h / 2, hz: CRATE.half, yaw: d.yaw, c: Math.cos(d.yaw), s: Math.sin(d.yaw), mat: "planks", tint: 0, vis: false, solid: true });

/** What players can do on the winners' stage. */
export const EMOTES = ["dance", "cheer", "flip", "flex", "salute", "clap"] as const;
export type EmoteId = (typeof EMOTES)[number];
/** Seconds each one takes; the first repeats until something else is chosen. */
export const EMOTE_S: Record<EmoteId, number> = { dance: 8, cheer: 3.2, flip: 1.5, flex: 3.4, salute: 2.4, clap: 3 };
