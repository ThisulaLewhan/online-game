import type { GameModeId } from "./modes";
import type { AmmoId, WeaponId } from "./weapons";

export type Phase = "lobby" | "countdown" | "playing" | "ended";

/** Bits of a movement input. */
export const BTN = {
  FWD: 1, BACK: 2, LEFT: 4, RIGHT: 8, SPRINT: 16, JUMP: 32, CROUCH: 64, AIM: 128, SLOW: 256, PRONE: 512,
} as const;

/** Bits of the public per-player animation state. */
export const FLAG = {
  CROUCH: 1, AIM: 2, SPRINT: 4, GROUND: 8, RELOAD: 16, HEAL: 32, FREEFALL: 64, CHUTE: 128, PRONE: 256, VAULT: 512,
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
}

export interface InvSlot { w: WeaponId; mag: number }
export interface InvMsg {
  slots: [InvSlot | null, InvSlot | null];
  active: 0 | 1;
  ammo: Record<AmmoId, number>;
  medkits: number;
  /** ms remaining, 0 when idle */
  reload: number;
  heal: number;
}

export interface ShotMsg {
  id: string;
  w: WeaponId;
  o: [number, number, number];
  /** end points, flattened xyz */
  e: number[];
  /** what each ray ended on: 0 nothing, 1 world, 2 player */
  k: number[];
}
export interface HitMsg { dmg: number; head: boolean; killed: boolean; x: number; y: number; z: number }
export interface DamageMsg { dmg: number; x: number; z: number; src: "gun" | "zone" | "fall" }
export interface KillMsg { killer: string; victim: string; killerId: string; victimId: string; weapon: WeaponId | "zone" | "fall" | "left"; head: boolean; place: number; /** ms until the victim returns, 0 when out for good */ back: number }
export interface ResultRow { id: string; name: string; place: number; kills: number; deaths: number; score: number; team: number; damage: number; survived: number }
export interface ResultMsg {
  mode: GameModeId;
  /** empty when nobody won */
  winner: string;
  winnerId: string;
  /** winning team, or -1 */
  team: number;
  teamScores: [number, number];
  why: "score" | "time" | "last" | "left";
  /** score that would have ended the match, 0 when there was none */
  goal: number;
  duration: number;
  rows: ResultRow[];
}
/** Sent to a player who is back in the match. */
export interface SpawnMsg { x: number; y: number; z: number; yaw: number }

/** Answer to a pickup request: what was taken and how much, or why not. */
export interface PickedMsg { kind?: string; n?: number; why?: string }

export const LEAVE_KICKED = 4100;

export type JoinErrorCode = "NOT_FOUND" | "FULL" | "STARTED" | "UNREACHABLE" | "INVALID";
export const SERVER_ERR = { FULL: 4201, STARTED: 4202 } as const;

export interface RoomInfo { code: string; players: number; max: number; started: boolean }

/** Stance as a number, from the public flags: 0 standing, 1 crouched, 2 prone. */
export const stanceOf = (flags: number) => (flags & FLAG.PRONE ? 2 : flags & FLAG.CROUCH ? 1 : 0);

export function cleanNickname(raw: unknown): string {
  const s = typeof raw === "string" ? raw : "";
  return s.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}
