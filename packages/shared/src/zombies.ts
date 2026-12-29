import { hasNight } from "./day";
import type { MatchSettings } from "./modes";
import { rayCyl } from "./physics";

/** The dead walk only where there is a night, and only when the host wants them to. Zombie waves are about nothing else. */
export const hasZombies = (s: Pick<MatchSettings, "mode" | "size" | "zombies">) => s.mode === "waves" || (s.zombies && hasNight(s));

/** What one of them is doing. */
export const Z = { RISE: 0, WALK: 1, RUN: 2, BITE: 3, POUND: 4, DEAD: 5, CLIMB: 6, SLEEP: 7, SPIT: 8, SCREAM: 9 } as const;
/** The kinds of them. The hollow are most of them. A screamer calls the others, a sleeper lies still until somebody is heard close by, a climber runs up walls, a spitter keeps its distance. The warden comes in zombie waves only: one great brute. */
export const ZK = { HOLLOW: 0, SCREAMER: 1, SLEEPER: 2, CLIMBER: 3, SPITTER: 4, WARDEN: 5 } as const;
export const ZK_NAMES = ["Hollow", "Screamer", "Sleeper", "Climber", "Spitter", "Warden"];
/** How much larger a kind is than the others. */
export const sizeOfKind = (k = 0) => (k === ZK.WARDEN ? 1.6 : 1);
/** Health, where a player has MAX_HP. */
export const Z_HP = 100;
export const Z_KIND_HP = [Z_HP, 70, 130, 80, 80, 1700];
/** How close somebody has to be for a spitter to spit, how wide it splashes in metres, and how long a scream takes until the others have heard it. */
export const SPIT_FAR = 18, SPIT_R = 1.3, SCREAM_MS = 1700, SCREAM_AT = 800;
/** Milliseconds they take to climb out of the ground, and that a fallen one is still sent along with the others. After that its body in the match state stands for it. */
export const Z_RISE_MS = 2200, Z_LIE_MS = 5000;
/** They come in ten packets a second, so they are drawn this much later than players. */
export const Z_LAG_MS = 70;
/** So many of them together break a door down. Five or fewer only knock on it. */
export const Z_BREAK = 6;

/** Metres from which they hear things. Steps are in `stepNoise`. */
export const Z_HEAR = { stone: 45, shot: 100, engine: 220, blast: 320, crate: 260, alarm: 180 };
/** Metres from which they notice somebody low who makes no sound: in the open, and in tall grass or a bush. */
export const Z_NOTICE = { crouched: 5, lying: 2, grassCrouched: 3, grassLying: 1.6 };
/** A shot gives away where somebody is for so long. */
export const Z_GIVEN_MS = 7000;
/** How far the steps of somebody on foot are heard: running, walking upright, and walking slowly while aiming or healing. Nothing of somebody who crouches or lies. */
export const stepNoise = (m: { vx: number; vz: number; stance: number }) => { const v = Math.hypot(m.vx, m.vz); return m.stance > 0.5 || v < 0.6 ? 0 : v > 5 ? 40 : v > 3 ? 18 : 8; };
/** How long it takes to kill one from behind without a sound, and from how close. */
export const STAB_MS = 800, STAB_REACH = 1.9;
/** Whether somebody stands at the back of one of them, close enough for that. */
export function behind(p: ZombiePose, m: { x: number; y: number; z: number }, slack = 0) {
  const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
  // One that lies asleep can be reached from any side.
  return d < STAB_REACH + slack && Math.abs(m.y - p.y) < 1.2 && (p.s === Z.SLEEP || dx * -Math.sin(p.yaw) + dz * -Math.cos(p.yaw) < -0.2 * d);
}
/** Every player has a knife against them. A strike with it takes half of what a healthy one has, so two of them kill any kind. */
export const SLASH_MS = 600, slashDamage = (kind = 0) => Math.ceil(Z_KIND_HP[kind] / 2);
/** Whether the knife reaches one of them from where somebody stands. */
export const inKnifeReach = (p: ZombiePose, m: { x: number; y: number; z: number }, slack = 0) => p.s !== Z.DEAD && Math.hypot(m.x - p.x, m.z - p.z) < STAB_REACH + slack && Math.abs(m.y - p.y) < 1.2;
/** They give up on anybody who gets further away than this. */
export const Z_LOSE = 40;
/** A body as it is kept in the match state: place and heading. */
export const packBody = (p: ZombiePose) => [p.x, p.y, p.z, p.yaw, p.k ?? 0].map((v) => Math.round(v * 100) / 100).join();
export const unpackBody = (s: string): ZombiePose => { const [x, y, z, yaw, k = 0] = s.split(",").map(Number); return { x, y, z, yaw, k }; };

export interface ZombiePose { x: number; y: number; z: number; yaw: number; /** which kind, a hollow one if missing */ k?: number; /** what it is doing, where that changes its shape */ s?: number }
export interface ZombieSnap extends ZombiePose { id: number; s: number }

const HEAD = 8, SIZE = 10;
/** Ten bytes each: two for its number, six for the place, one each for heading and doing. */
export function packZombies(time: number, list: readonly ZombieSnap[]): Uint8Array {
  const out = new Uint8Array(HEAD + list.length * SIZE), v = new DataView(out.buffer);
  v.setFloat64(0, time);
  list.forEach((z, i) => {
    const o = HEAD + i * SIZE;
    v.setUint16(o, z.id); v.setInt16(o + 2, Math.round(z.x * 20)); v.setInt16(o + 4, Math.round(z.y * 60)); v.setInt16(o + 6, Math.round(z.z * 20));
    v.setUint8(o + 8, Math.round((z.yaw / (Math.PI * 2)) * 256) & 255); v.setUint8(o + 9, z.s | ((z.k ?? 0) << 4));
  });
  return out;
}
export function unpackZombies(b: Uint8Array): { time: number; list: ZombieSnap[] } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), list: ZombieSnap[] = [];
  for (let o = HEAD; o + SIZE <= b.byteLength; o += SIZE) list.push({ id: v.getUint16(o), x: v.getInt16(o + 2) / 20, y: v.getInt16(o + 4) / 60, z: v.getInt16(o + 6) / 20, yaw: (v.getUint8(o + 8) / 256) * Math.PI * 2, s: v.getUint8(o + 9) & 15, k: v.getUint8(o + 9) >> 4 });
  return { time: v.getFloat64(0), list };
}

/** They stoop: the head hangs ahead of the body. */
export const Z_HEAD = { ahead: 0.3, up: 1.5, r: 0.2 };
/** Where the head and the trunk are of one that lies asleep, and of a climber on all fours: how far ahead, how high, and how thick. */
const SHAPES = { lying: { head: [1.45, 0.24], body: [[0.35, 0.5], [0.95, 0.5]], r: 0.36 }, crawl: { head: [0.72, 0.86], body: [[0.25, 0.95]], r: 0.42 } } as const;
/** Ray against one of them. */
export function hitZombie(p: ZombiePose, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): { t: number; head: boolean } | null {
  const big = sizeOfKind(p.k);
  const low = p.s === Z.SLEEP ? SHAPES.lying : p.k === ZK.CLIMBER && p.s !== Z.CLIMB ? SHAPES.crawl : null, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), ahead = low ? low.head[0] : Z_HEAD.ahead, up = low ? low.head[1] : Z_HEAD.up;
  const hx = ox - (p.x + fx * ahead * big), hy = oy - (p.y + up * big), hz = oz - (p.z + fz * ahead * big);
  const b = hx * dx + hy * dy + hz * dz, q = b * b - (hx * hx + hy * hy + hz * hz - (Z_HEAD.r * big) ** 2), head = q >= 0 && -b - Math.sqrt(q) >= 0 ? -b - Math.sqrt(q) : Infinity;
  const body = low ? Math.min(...low.body.map(([a, h]) => rayCyl(p.x + fx * a, p.z + fz * a, low.r, p.y, p.y + h, ox, oy, oz, dx, dy, dz))) : rayCyl(p.x, p.z, 0.34 * big, p.y, p.y + 1.45 * big, ox, oy, oz, dx, dy, dz);
  if (head === Infinity && body === Infinity) return null;
  // The bent back is close to the head, so a shot that finds both counts for the head.
  return head < body + 0.35 ? { t: Math.min(head, body), head: true } : { t: body, head: false };
}
