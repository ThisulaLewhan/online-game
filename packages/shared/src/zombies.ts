import { hasNight } from "./day";
import type { MatchSettings } from "./modes";
import { rayCyl } from "./physics";

/** The dead walk only where there is a night, and only when the host wants them to. */
export const hasZombies = (s: Pick<MatchSettings, "mode" | "size" | "zombies">) => s.zombies && hasNight(s);

/** What one of them is doing. */
export const Z = { RISE: 0, WALK: 1, RUN: 2, BITE: 3, POUND: 4, DEAD: 5 } as const;
/** Health, where a player has MAX_HP. */
export const Z_HP = 100;
/** Milliseconds they take to climb out of the ground, and that a fallen one is still sent along with the others. After that its body in the match state stands for it. */
export const Z_RISE_MS = 2200, Z_LIE_MS = 5000;
/** They come in ten packets a second, so they are drawn this much later than players. */
export const Z_LAG_MS = 70;
/** So many of them together break a door down. Five or fewer only knock on it. */
export const Z_BREAK = 6;

/** Metres from which they hear things. Somebody who crouches or lies makes no sound at all. */
export const Z_HEAR = { step: 40, shot: 150, engine: 220, blast: 320, crate: 260, alarm: 180 };
/** They give up on anybody who gets further away than this. */
export const Z_LOSE = 40;
/** A body as it is kept in the match state: place and heading. */
export const packBody = (p: ZombiePose) => [p.x, p.y, p.z, p.yaw].map((v) => Math.round(v * 100) / 100).join();
export const unpackBody = (s: string): ZombiePose => { const [x, y, z, yaw] = s.split(",").map(Number); return { x, y, z, yaw }; };

export interface ZombiePose { x: number; y: number; z: number; yaw: number }
export interface ZombieSnap extends ZombiePose { id: number; s: number }

const HEAD = 8, SIZE = 10;
/** Ten bytes each: two for its number, six for the place, one each for heading and doing. */
export function packZombies(time: number, list: readonly ZombieSnap[]): Uint8Array {
  const out = new Uint8Array(HEAD + list.length * SIZE), v = new DataView(out.buffer);
  v.setFloat64(0, time);
  list.forEach((z, i) => {
    const o = HEAD + i * SIZE;
    v.setUint16(o, z.id); v.setInt16(o + 2, Math.round(z.x * 20)); v.setInt16(o + 4, Math.round(z.y * 60)); v.setInt16(o + 6, Math.round(z.z * 20));
    v.setUint8(o + 8, Math.round((z.yaw / (Math.PI * 2)) * 256) & 255); v.setUint8(o + 9, z.s);
  });
  return out;
}
export function unpackZombies(b: Uint8Array): { time: number; list: ZombieSnap[] } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), list: ZombieSnap[] = [];
  for (let o = HEAD; o + SIZE <= b.byteLength; o += SIZE) list.push({ id: v.getUint16(o), x: v.getInt16(o + 2) / 20, y: v.getInt16(o + 4) / 60, z: v.getInt16(o + 6) / 20, yaw: (v.getUint8(o + 8) / 256) * Math.PI * 2, s: v.getUint8(o + 9) });
  return { time: v.getFloat64(0), list };
}

/** They stoop: the head hangs ahead of the body. */
export const Z_HEAD = { ahead: 0.3, up: 1.5, r: 0.2 };
/** Ray against one of them. */
export function hitZombie(p: ZombiePose, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): { t: number; head: boolean } | null {
  const hx = ox - (p.x - Math.sin(p.yaw) * Z_HEAD.ahead), hy = oy - (p.y + Z_HEAD.up), hz = oz - (p.z - Math.cos(p.yaw) * Z_HEAD.ahead);
  const b = hx * dx + hy * dy + hz * dz, q = b * b - (hx * hx + hy * hy + hz * hz - Z_HEAD.r ** 2), head = q >= 0 && -b - Math.sqrt(q) >= 0 ? -b - Math.sqrt(q) : Infinity;
  const body = rayCyl(p.x, p.z, 0.34, p.y, p.y + 1.45, ox, oy, oz, dx, dy, dz);
  if (head === Infinity && body === Infinity) return null;
  // The bent back is close to the head, so a shot that finds both counts for the head.
  return head < body + 0.35 ? { t: Math.min(head, body), head: true } : { t: body, head: false };
}
