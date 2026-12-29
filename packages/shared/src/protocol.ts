import type { GameModeId } from "./modes";
import type { DriveState } from "./vehicles";
import { WEAPONS, type AmmoId, type WeaponId } from "./weapons";

export type Phase = "lobby" | "countdown" | "playing" | "ended";

/** Bits of a movement input. */
export const BTN = {
  FWD: 1, BACK: 2, LEFT: 4, RIGHT: 8, SPRINT: 16, JUMP: 32, CROUCH: 64, AIM: 128, SLOW: 256, PRONE: 512,
} as const;

/** Bits of the public per-player animation state. */
export const FLAG = {
  CROUCH: 1, AIM: 2, SPRINT: 4, GROUND: 8, RELOAD: 16, HEAL: 32, FREEFALL: 64, CHUTE: 128, PRONE: 256, VAULT: 512, CLIMB: 1024, DOWN: 2048, RIDE: 4096, BUSY: 8192, SWIM: 16384, PLANE: 32768,
} as const;

/** [seq, buttons, yaw, pitch] */
export type InputTuple = [number, number, number, number];

export interface FireMsg {
  /** shot counter, also seeds the spread */
  s: number;
  yaw: number;
  pitch: number;
  /** aim point distance is not sent: direction from the shoulder is */
  d: [number, number, number];
  /** server time at which the shooter was seeing remote players */
  t: number;
}

export interface AckMsg {
  q: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; g: boolean; m: number;
  /** stance, seconds of vault left, seconds until the next jump */
  c: number; v: number; k: number;
  /** on a ladder, knocked down */
  l: boolean; d: boolean;
  /** swimming, seconds of breath left */
  w: boolean; a: number;
  /** how worn out from running, 0..1 */
  e: number;
  /** the vehicle this player drives, as the server has it */
  r?: DriveState;
}

/** `own`: rounds that belong to this gun alone, instead of the ones carried for every gun of its calibre. */
export interface InvSlot { w: WeaponId; mag: number; own?: number; /** zombie waves: how often the workbench improved it */ up?: number }
/** Rounds left to load into the gun in that slot. */
export const spareOf = (inv: InvMsg, slot: number) => { const s = inv.slots[slot], kind = s && WEAPONS[s.w].ammo; return s && kind ? s.own ?? inv.ammo[kind] : 0; };
export interface InvMsg {
  slots: [InvSlot | null, InvSlot | null];
  active: 0 | 1;
  ammo: Record<AmmoId, number>;
  medkits: number;
  frags: number;
  smokes: number;
  stones: number;
  cans: number;
  /** flare guns, each good for one shot */
  flares: number;
  /** ms remaining, 0 when idle */
  reload: number;
  heal: number;
  /** reviving someone, pouring fuel or killing a zombie from behind: what, how long it takes and how much is left */
  busy: "" | "revive" | "refuel" | "stab" | "board";
  busyMs: number;
  busyLeft: number;
}
export type ThrowKind = "frag" | "smoke" | "stone";
/** What somebody has in hand instead of a gun, and whether they are winding up to throw it: everybody sees both. */
export type HandMsg = ["" | ThrowKind | "flare", boolean];
/** `p` is how hard it is thrown, 0..1 */
export interface ThrowMsg { k: ThrowKind; yaw: number; pitch: number; p: number }
/** Everyone flies the same grenade with the same physics, so only its start is sent. */
export interface NadeMsg { id: number; by: string; k: ThrowKind; s: [number, number, number, number, number, number]; fuse: number }
/** What a spitter spat: from where, to where, and how many milliseconds it flies. */
export type SpitMsg = [number, number, number, number, number, number, number];
export type BoomKind = "frag" | "fuelcan" | "vehicle";
export interface BoomMsg { k: BoomKind; x: number; y: number; z: number; r: number; /** grenade that caused it */ id: number }
/** What a player can use besides loot. In zombie waves also a station, a locked gate and a window that lost boards. */
export type UseKind = "door" | "ride" | "seat" | "revive" | "refuel" | "stab" | "slash" | "help" | "buy" | "gate" | "board" | "recall";
/** Who uses the knife, and whether it is the quiet stab from behind or a strike. */
export type KnifeMsg = [string, "stab" | "slash"];
export interface UseMsg { k: UseKind; id: string }
export type DropWhat = "slot0" | "slot1" | "vest" | "helmet" | "ghillie" | "medkit" | "frag" | "smoke" | "fuelcan" | "flare" | "stone" | AmmoId;
export type KillCause = WeaponId | "zone" | "fall" | "left" | "bleed" | "crash" | "water" | "zombie" | BoomKind;

export interface ShotMsg {
  id: string;
  w: WeaponId;
  o: [number, number, number];
  /** end points, flattened xyz */
  e: number[];
  /** what each ray ended on: 0 nothing, 1 world, 2 player */
  k: number[];
}
export interface HitMsg { dmg: number; head: boolean; killed: boolean; /** knocked by this hit */ down?: boolean; /** a vehicle, not a person */ veh?: boolean; /** one of the dead */ zombie?: boolean; x: number; y: number; z: number }
export interface DamageMsg { dmg: number; x: number; z: number; src: "gun" | "zone" | "fall" | "bleed" | "boom" | "water" | "zombie" }
export interface KillMsg { killer: string; victim: string; killerId: string; victimId: string; weapon: KillCause; head: boolean; /** knocked, not out yet */ down: boolean; place: number; /** ms until the victim returns, 0 when out for good */ back: number }
export interface ResultRow { id: string; name: string; place: number; kills: number; deaths: number; score: number; team: number; damage: number; survived: number; /** of the dead, killed by this player */ zombies: number }
export interface ResultMsg {
  mode: GameModeId;
  /** players in a team, one of SQUADS */
  squad: number;
  /** empty when nobody won */
  winner: string;
  winnerId: string;
  /** winning team, or -1 */
  team: number;
  teamScores: number[];
  why: "score" | "time" | "last" | "left";
  /** score that would have ended the match, 0 when there was none */
  goal: number;
  /** zombie waves: the wave everybody got to */
  wave?: number;
  duration: number;
  rows: ResultRow[];
}
/** Sent to a player who is back in the match. */
export interface SpawnMsg { x: number; y: number; z: number; yaw: number; /** in the air: MODE.CHUTE */ mode?: number }

/** Answer to a pickup request: what was taken and how much, or why not. */
export interface PickedMsg { kind?: string; n?: number; why?: string }

export const LEAVE_KICKED = 4100;
/** The same player came back to the match from somewhere else. */
export const LEAVE_MOVED = 4101;

export type JoinErrorCode = "NOT_FOUND" | "FULL" | "STARTED" | "UNREACHABLE" | "INVALID";
export const SERVER_ERR = { FULL: 4201, STARTED: 4202 } as const;

/** Header in which the player's own seat is asked about. The site is on another host than the server, and the server lets browsers send this one. */
export const SEAT_HEADER = "authorization";
export interface RoomInfo {
  code: string; players: number; max: number; started: boolean; mode: GameModeId;
  /** for the owner of a seat in the running match: milliseconds left to come back, 0 until the match ends, or null without a seat */
  back: number | null;
}

/** Stance as a number, from the public flags: 0 standing, 1 crouched, 2 prone. */
export const stanceOf = (flags: number) => (flags & FLAG.PRONE ? 2 : flags & FLAG.CROUCH ? 1 : 0);

export function cleanNickname(raw: unknown): string {
  const s = typeof raw === "string" ? raw : "";
  return s.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}
