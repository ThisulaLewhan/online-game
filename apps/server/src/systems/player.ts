import type { Client } from "@colyseus/core";
import {
  AMMO, BTN, FLAG, MODE, STEP_HZ, TICK_HZ, WEAPONS, heightOf, lerp, newMoveState,
  type GunId, type InputTuple, type InvMsg, type MoveState, type WeaponDef, type World,
} from "@dropzone/shared";
import type { PlayerState } from "../schemas/state";

const STEPS_PER_TICK = STEP_HZ / TICK_HZ;
/** Unused steps a client may save up to absorb jitter. Beyond this, extra inputs are dropped. */
const MAX_BUDGET = 15;
const HISTORY_MS = 700;

interface Past { t: number; x: number; y: number; z: number; crouch: number }

/** Private server-side half of a player. */
export class Combatant {
  move: MoveState = newMoveState(0, 0, 0);
  buttons = 0;
  lastSeq = 0;
  inv: InvMsg = emptyInventory();
  nextFire = 0;
  reloadUntil = 0;
  healUntil = 0;
  damage = 0;
  safeUntil = 0;
  /** main gun of the previous life, so the next one differs */
  lastGun: GunId | null = null;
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
    this.buttons = this.nextFire = this.reloadUntil = this.healUntil = this.safeUntil = this.budget = 0;
    if (!back) { this.damage = 0; this.state.kills = this.state.deaths = this.state.score = 0; }
    this.invDirty = true;
    const s = this.state;
    s.yaw = yaw; s.pitch = 0; s.hp = 100; s.armor = 0; s.backAt = 0; s.safe = false; s.alive = true; s.inMatch = true; s.weapon = "fists";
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

  /** Consumes queued inputs. The budget stops a client from running faster than real time. */
  simulate(world: World) {
    this.budget = Math.min(this.budget + STEPS_PER_TICK, MAX_BUDGET);
    if (!this.queue.length) {
      // Nobody at the keyboard: keep falling, stop walking.
      if (++this.idle > 8) for (let i = 0; i < STEPS_PER_TICK; i++) { this.buttons = 0; world.step(this.move, 0, this.state.yaw); this.budget--; }
    } else this.idle = 0;
    let impact = this.move.impact;
    while (this.queue.length && this.budget >= 1) {
      const [seq, buttons, yaw, pitch] = this.queue.shift()!;
      this.budget--;
      this.lastSeq = seq;
      this.buttons = this.healUntil ? buttons | BTN.SLOW : buttons;
      this.state.yaw = yaw;
      this.state.pitch = Math.max(-1.55, Math.min(1.55, pitch));
      world.step(this.move, this.buttons, yaw);
      impact = Math.max(impact, this.move.impact);
    }
    this.publish();
    return impact;
  }

  publish() {
    const m = this.move, s = this.state, b = this.buttons;
    s.x = m.x; s.y = m.y; s.z = m.z;
    let f = 0;
    if (m.crouch > 0.5) f |= FLAG.CROUCH;
    if (b & BTN.AIM) f |= FLAG.AIM;
    if (b & BTN.SPRINT && b & BTN.FWD && !(b & (BTN.AIM | BTN.CROUCH))) f |= FLAG.SPRINT;
    if (m.grounded) f |= FLAG.GROUND;
    if (this.reloadUntil) f |= FLAG.RELOAD;
    if (this.healUntil) f |= FLAG.HEAL;
    if (m.mode === MODE.FREEFALL) f |= FLAG.FREEFALL;
    if (m.mode === MODE.CHUTE) f |= FLAG.CHUTE;
    s.flags = f;
    s.weapon = this.weapon.id;
  }

  remember(t: number) {
    const m = this.move;
    this.past.push({ t, x: m.x, y: m.y, z: m.z, crouch: m.crouch });
    while (this.past.length && this.past[0].t < t - HISTORY_MS) this.past.shift();
  }
  /** Where this player was at room time `t`. */
  poseAt(t: number): Past {
    const h = this.past;
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1], b = h[i];
      if (a.t <= t) {
        const k = Math.min(1, (t - a.t) / Math.max(1, b.t - a.t));
        return { t, x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), crouch: lerp(a.crouch, b.crouch, k) };
      }
    }
    return h[0] ?? { t, ...this.move };
  }

  startReload(now: number) {
    const s = this.inv.slots[this.inv.active], w = this.weapon;
    if (!s || !w.ammo || this.reloadUntil || s.mag >= w.mag || this.inv.ammo[w.ammo] <= 0) return;
    this.healUntil = 0;
    this.reloadUntil = now + w.reloadMs;
    this.invDirty = true;
  }
  finishReload() {
    const s = this.inv.slots[this.inv.active], w = this.weapon;
    this.reloadUntil = 0;
    this.invDirty = true;
    if (!s || !w.ammo) return;
    const n = Math.min(w.mag - s.mag, this.inv.ammo[w.ammo]);
    s.mag += n;
    this.inv.ammo[w.ammo] -= n;
  }
  cancelActions() {
    if (this.reloadUntil || this.healUntil) this.invDirty = true;
    this.reloadUntil = this.healUntil = 0;
  }
  addAmmo(kind: keyof typeof AMMO, n: number) {
    const take = Math.min(n, AMMO[kind].max - this.inv.ammo[kind]);
    this.inv.ammo[kind] += take;
    return take;
  }
  height() { return heightOf(this.move.crouch); }
}

function emptyInventory(): InvMsg {
  return { slots: [null, null], active: 0, ammo: { ammo556: 0, ammo762: 0, ammo9: 0, shells: 0 }, medkits: 0, reload: 0, heal: 0 };
}
