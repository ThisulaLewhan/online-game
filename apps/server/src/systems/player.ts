import type { Client } from "@colyseus/core";
import {
  FIRST_LOADOUT, type Loadout,
  AMMO, reloadShare, ARMOR_ABSORB, BTN, FLAG, HELMET_ABSORB, MAX_HP, MODE, STEP_HZ, TICK_HZ, WEAPONS, heightOf, lerp, newMoveState, spareOf,
  type GunId, type KillCause, type InputTuple, type InvMsg, type MoveState, type WeaponDef, type World,
} from "@dropzone/shared";
import type { PlayerState } from "../schemas/state";
import type { Vehicle } from "./vehicles";

const STEPS_PER_TICK = STEP_HZ / TICK_HZ;
/** Unused steps a client may save up to absorb jitter. Beyond this, extra inputs are dropped. */
const MAX_BUDGET = 15;
/** A longer queue than this means the player feels delay, so it is worked off slightly faster than real time. */
const BACKLOG = 8;
const CATCH_UP = 1.05;
const HISTORY_MS = 700;

interface Past { t: number; x: number; y: number; z: number; stance: number; yaw: number }

/** What gets through: a vest only helps the body, a helmet only the head, and both wear out. */
export function soak(s: { armor: number; helmet: number }, body: number, head: number) {
  const v = Math.min(s.armor, body * ARMOR_ABSORB), h = Math.min(s.helmet, head * HELMET_ABSORB);
  s.armor = Math.max(0, Math.round(s.armor - v));
  s.helmet = Math.max(0, Math.round(s.helmet - h));
  return body - v + head - h;
}

/** Private server-side half of a player. */
export class Combatant {
  move: MoveState = newMoveState(0, 0, 0);
  buttons = 0;
  lastSeq = 0;
  inv: InvMsg = emptyInventory();
  nextFire = 0;
  /** how far firing has opened up the weapon, and when it last did */
  heat = 0; shotAt = 0;
  reloadUntil = 0;
  healUntil = 0;
  damage = 0;
  /** the dead this player has killed in the match */
  slain = 0;
  /** zombie waves: when they get up on their own, how often they had that, and boards they were paid for in this wave */
  windAt = 0; winds = 0; nailed = 0;
  safeUntil = 0;
  /** when they last lost health, and when the next bit of it comes back in an arena */
  hurtAt = -Infinity; mendAt = 0;
  nextThrow = 0;
  /** earliest time to call the team again while knocked down */
  nextHelp = 0;
  /** when the knife can strike again */
  nextSlash = 0;
  /** place marked on the map, and when the next change is allowed */
  mark: [number, number] | null = null;
  nextMark = 0;
  nextEmote = 0;
  /** what they are holding the use button for */
  busy: { k: "revive" | "refuel" | "stab" | "board"; id: string; until: number; x: number; z: number } | null = null;
  /** knocked down: by whom, with what, and the health still owed to bleeding */
  downBy: Combatant | null = null;
  downWith: KillCause = "bleed";
  bleed = 0;
  /** milliseconds without air not paid for yet */
  drown = 0;
  /** when a vehicle may run them over again */
  bumped = 0;
  /** what only this player's own browser knows; whoever brings it gets this player back */
  seat = "";
  /** place beside the leader of a jump, in metres on the map */
  beside: [number, number] = [0, 0];
  /** left the match for now: they are in the lobby, or gone and no connection is waited for */
  away = false;
  /** ends the wait for a dropped connection */
  letGo: (() => void) | null = null;
  /** when this player was last asked to load a map */
  loadSince = 0;
  /** the guns this player wants where the mode lets them choose */
  kit: Loadout = FIRST_LOADOUT;
  /** things this player put down, which are not picked up again by themselves */
  shun = new Set<string>();
  invDirty = true;
  private queue: InputTuple[] = [];
  private budget = 0;
  private idle = 0;
  private past: Past[] = [];

  constructor(public client: Client, public state: PlayerState) {}

  get weapon(): WeaponDef {
    const s = this.inv.slots[this.inv.active];
    return WEAPONS[s ? s.w : "fists"];
  }

  /** `back` keeps the score: the player is returning to a match that is already running. */
  spawn(x: number, y: number, z: number, yaw: number, mode: number = MODE.FREEFALL, back = false) {
    this.move = newMoveState(x, y, z, mode);
    this.inv = emptyInventory();
    this.queue = [];
    this.past = [];
    this.buttons = this.heat = this.shotAt = this.nextFire = this.reloadUntil = this.healUntil = this.safeUntil = this.budget = this.nextThrow = this.nextHelp = this.nextSlash = this.bleed = this.bumped = this.drown = 0;
    this.busy = this.downBy = null;
    this.shun.clear();
    if (!back) { this.damage = this.slain = this.winds = 0; this.state.kills = this.state.deaths = this.state.score = this.state.points = this.state.slain = 0; }
    this.windAt = this.nailed = this.state.perks = 0;
    this.invDirty = true;
    const s = this.state;
    s.yaw = yaw; s.pitch = 0; s.hp = MAX_HP; s.armor = s.helmet = s.vest = s.lid = 0; s.suit = false; s.ride = ""; s.seat = 0; s.tow = false; s.help = s.hunt = 0; s.backAt = 0; s.safe = false; s.alive = true; s.inMatch = true; s.weapon = "fists";
    this.publish();
  }

  enqueue(list: unknown) {
    if (!Array.isArray(list) || list.length > 12) return;
    for (const i of list) {
      if (!Array.isArray(i) || i.length !== 4 || !i.every(Number.isFinite)) return;
      const last = this.queue.length ? this.queue[this.queue.length - 1][0] : this.lastSeq;
      if (i[0] > last && this.queue.length < 40) this.queue.push(i as InputTuple);
    }
  }
  resetSeq() { this.lastSeq = 0; this.queue = []; }

  /**
   * Consumes queued inputs. The budget stops a client from running faster than real time.
   * It grows with the time that really passed: timers fire a little late, and a fixed two steps per tick
   * would fall behind the players for good.
   */
  simulate(world: World, ms: number, ride: Vehicle | null = null) {
    const step = (yaw: number) => { if (this.state.tow) return; if (!ride) world.step(this.move, this.buttons, yaw); else if (this.state.seat === 0) { ride.step(world, this.buttons); crash = Math.max(crash, ride.drive.hit); } };
    let crash = 0;
    this.budget = Math.min(this.budget + (ms * STEP_HZ * (this.queue.length > BACKLOG ? CATCH_UP : 1)) / 1000, MAX_BUDGET);
    if (!this.queue.length) {
      // Nobody at the keyboard: keep falling, stop walking, stay down.
      if (++this.idle > 8) for (let i = 0; i < STEPS_PER_TICK; i++) { this.buttons &= BTN.CROUCH | BTN.PRONE; step(this.state.yaw); this.budget--; }
    } else this.idle = 0;
    let impact = this.move.impact;
    while (this.queue.length && this.budget >= 1) {
      const [seq, buttons, yaw, pitch] = this.queue.shift()!;
      this.budget--;
      this.lastSeq = seq;
      this.buttons = this.healUntil && !ride ? buttons | BTN.SLOW : buttons;
      this.state.yaw = yaw;
      this.state.pitch = Math.max(-1.55, Math.min(1.55, pitch));
      step(yaw);
      impact = Math.max(impact, this.move.impact);
    }
    if (!ride) this.publish();
    return { impact, crash };
  }

  publish() {
    const m = this.move, s = this.state, b = this.buttons;
    s.x = m.x; s.y = m.y; s.z = m.z;
    let f = 0;
    if (m.stance > 1.5) f |= FLAG.PRONE;
    else if (m.stance > 0.5) f |= FLAG.CROUCH;
    if (m.vault > 0) f |= FLAG.VAULT;
    if (m.climb) f |= FLAG.CLIMB;
    if (m.swim) f |= FLAG.SWIM;
    if (m.down) f |= FLAG.DOWN;
    if (s.ride) f |= FLAG.RIDE;
    if (this.busy) f |= FLAG.BUSY;
    if (b & BTN.AIM && !m.down && !m.climb && !m.swim && !(s.ride && s.seat === 0)) f |= FLAG.AIM;
    if (!s.ride && !m.climb && b & BTN.SPRINT && b & BTN.FWD && !(b & (BTN.AIM | BTN.CROUCH | BTN.PRONE)) && m.stance < 0.5) f |= FLAG.SPRINT;
    if (m.grounded) f |= FLAG.GROUND;
    if (this.reloadUntil) f |= FLAG.RELOAD;
    if (this.healUntil) f |= FLAG.HEAL;
    if (m.mode === MODE.FREEFALL) f |= FLAG.FREEFALL;
    if (m.mode === MODE.CHUTE) f |= FLAG.CHUTE;
    if (m.mode === MODE.PLANE) f |= FLAG.PLANE;
    s.flags = f;
    s.weapon = this.weapon.id;
    if (s.held && (!s.alive || !this.has(s.held) || m.down || m.swim || m.mode !== MODE.GROUND || (s.ride && s.seat === 0))) s.held = "";
    if (s.cook && !s.held) s.cook = false;
  }

  /** Whether there is one left of something that goes in the hand. */
  has(k: string) { const i = this.inv; return k === "frag" ? i.frags > 0 : k === "smoke" ? i.smokes > 0 : k === "stone" ? i.stones > 0 : k === "flare" && i.flares > 0; }

  remember(t: number) {
    const m = this.move;
    this.past.push({ t, x: m.x, y: m.y, z: m.z, stance: m.stance, yaw: this.state.yaw });
    while (this.past.length && this.past[0].t < t - HISTORY_MS) this.past.shift();
  }
  /** Where this player was at room time `t`. */
  poseAt(t: number): Past {
    const h = this.past;
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1], b = h[i];
      if (a.t <= t) {
        const k = Math.min(1, (t - a.t) / Math.max(1, b.t - a.t));
        return { t, x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), stance: lerp(a.stance, b.stance, k), yaw: k < 0.5 ? a.yaw : b.yaw };
      }
    }
    return h[0] ?? { t, ...this.move, yaw: this.state.yaw };
  }

  startReload(now: number) {
    const s = this.inv.slots[this.inv.active], w = this.weapon;
    if (!s || !w.ammo || this.move.down || this.reloadUntil || s.mag >= w.mag || spareOf(this.inv, this.inv.active) <= 0) return;
    this.healUntil = 0;
    this.reloadUntil = now + w.reloadMs * reloadShare(this.state.perks);
    this.invDirty = true;
  }
  finishReload() {
    const s = this.inv.slots[this.inv.active], w = this.weapon;
    this.reloadUntil = 0;
    this.invDirty = true;
    if (!s || !w.ammo) return;
    const n = Math.min(w.mag - s.mag, spareOf(this.inv, this.inv.active));
    s.mag += n;
    if (s.own === undefined) this.inv.ammo[w.ammo] -= n; else s.own -= n;
  }
  cancelActions() {
    if (this.reloadUntil || this.healUntil || this.busy) this.invDirty = true;
    this.busy = null;
    this.reloadUntil = this.healUntil = 0;
  }
  addAmmo(kind: keyof typeof AMMO, n: number, max: number) {
    const take = Math.max(0, Math.min(n, max - this.inv.ammo[kind]));
    this.inv.ammo[kind] += take;
    return take;
  }
  height() { return heightOf(this.move.stance); }
}

function emptyInventory(): InvMsg {
  return { slots: [null, null], active: 0, ammo: { ammo556: 0, ammo762: 0, ammo9: 0, ammo50: 0, shells: 0 }, medkits: 0, frags: 0, smokes: 0, stones: 0, cans: 0, flares: 0, reload: 0, heal: 0, busy: "", busyMs: 0, busyLeft: 0 };
}
