import {
  FLAG, INTERP_DELAY_MS, MODE, MODES, STEP_DT, getWorld, lerp, newMoveState, wrapAngle,
  type AckMsg, type DamageMsg, type HitMsg, type InvMsg, type InputTuple, type KillMsg, type MapId, type PickedMsg, type MoveState, type ResultMsg, type ShotMsg, type SpawnMsg, type WeaponId,
} from "@dropzone/shared";
import { net, type NetEvents, type NetState } from "@/lib/net";
import { nextKey, useGame } from "@/stores/game";
import { sfx } from "../audio";
import { input } from "./input";

export interface Snap { t: number; x: number; y: number; z: number; yaw: number; pitch: number; flags: number; weapon: WeaponId; alive: boolean; vx: number; vy: number; vz: number }
const BUFFER_MS = 1200;

/** Everything about the running match that changes too often for React. */
class Session implements NetEvents {
  /** The map on screen. The engine changes it once the next one is ready. */
  mapId: MapId = "island";
  get world() { return getWorld(this.mapId); }
  /** false while the room has moved on to a map this browser is still building */
  private get here() { return !net.state?.map || net.state.map === this.mapId; }

  // --- local player ---
  prev: MoveState = newMoveState(0, 0, 0);
  cur: MoveState = newMoveState(0, 0, 0);
  private pending: InputTuple[] = [];
  private seq = 0;
  private acc = 0;
  /** leftover correction, blended out over a few frames */
  err = { x: 0, y: 0, z: 0 };
  corrections = 0;
  mags: [number, number] = [0, 0];
  lastShot = -1e9;
  reloadEnd = 0; reloadMs = 0; healEnd = 0;

  // --- everyone else ---
  snaps = new Map<string, Snap[]>();
  private offset: number | null = null;
  shots: ShotMsg[] = [];
  deathAt = 0;
  private lastPhase = "";
  private resultTimer: ReturnType<typeof setTimeout> | null = null;

  /** Estimated room clock, in ms. */
  serverNow() { return performance.now() + (this.offset ?? 0); }
  renderTime() { return this.serverNow() - INTERP_DELAY_MS; }

  state(s: NetState) {
    if (!s.players) return;
    const now = performance.now(), o = s.time - now;
    // Track the fastest packets: queueing only ever makes a snapshot look late.
    this.offset = this.offset === null || Math.abs(o - this.offset) > 1000 ? o : o > this.offset ? lerp(this.offset, o, 0.3) : lerp(this.offset, o, 0.015);
    for (const [id, p] of s.players) {
      let b = this.snaps.get(id);
      if (!b) this.snaps.set(id, (b = []));
      const last = b[b.length - 1];
      if (last && s.time <= last.t) continue;
      const dt = last ? (s.time - last.t) / 1000 : 0, jump = !last || Math.hypot(p.x - last.x, p.z - last.z) > 12 || (p.alive && !last.alive);
      if (jump) b.length = 0;
      b.push({ t: s.time, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, flags: p.flags, weapon: p.weapon as WeaponId, alive: p.alive, vx: jump ? 0 : (p.x - last.x) / dt, vy: jump ? 0 : (p.y - last.y) / dt, vz: jump ? 0 : (p.z - last.z) / dt });
      while (b.length > 2 && b[0].t < s.time - BUFFER_MS) b.shift();
    }
    for (const id of this.snaps.keys()) if (!s.players.has(id)) this.snaps.delete(id);
    if (s.phase !== this.lastPhase) this.phaseChanged(s);
  }

  private phaseChanged(s: NetState) {
    const was = this.lastPhase;
    this.lastPhase = s.phase;
    const me = s.players.get(net.id), g = useGame.getState();
    if (s.phase === "countdown" || (was === "" && s.phase === "playing")) {
      if (me) {
        this.cur = newMoveState(me.x, me.y, me.z, me.flags & FLAG.FREEFALL || (s.phase === "countdown" && MODES[s.mode].royale) ? MODE.FREEFALL : MODE.GROUND);
        input.stand();
        this.prev = { ...this.cur };
        input.yaw = me.yaw; input.pitch = s.phase === "countdown" && MODES[s.mode].royale ? -0.45 : 0;
      }
      if (this.resultTimer) clearTimeout(this.resultTimer);
      this.pending = []; this.acc = 0; this.deathAt = 0; this.reloadEnd = this.healEnd = 0; this.lastShot = -1e9; this.err = { x: 0, y: 0, z: 0 };
      if (s.phase === "countdown") this.snaps.clear();
      input.engageTouch();
      g.set({ result: null, dead: null, feed: [], screen: "lobby", mapOpen: false, board: false, paused: !input.locked, hurt: null, hit: null });
    }
    if (s.phase === "lobby") { g.set({ inv: null }); input.unlock(); }
  }

  sample(id: string, t = this.renderTime()): Snap | null {
    const b = this.snaps.get(id);
    if (!b?.length) return null;
    const last = b[b.length - 1];
    if (t >= last.t) {
      // Late packet: coast briefly, then hold.
      const k = Math.min(t - last.t, 120) / 1000;
      return { ...last, x: last.x + last.vx * k, y: last.y + (last.flags & FLAG.GROUND ? 0 : last.vy * k), z: last.z + last.vz * k };
    }
    for (let i = b.length - 1; i > 0; i--) {
      const a = b[i - 1], c = b[i];
      if (a.t > t) continue;
      const k = (t - a.t) / (c.t - a.t);
      return { ...c, t, alive: a.alive && c.alive, x: lerp(a.x, c.x, k), y: lerp(a.y, c.y, k), z: lerp(a.z, c.z, k), yaw: a.yaw + wrapAngle(c.yaw - a.yaw) * k, pitch: lerp(a.pitch, c.pitch, k), vx: lerp(a.vx, c.vx, k), vy: lerp(a.vy, c.vy, k), vz: lerp(a.vz, c.vz, k) };
    }
    return b[0];
  }

  /** Runs whole 60 Hz steps and sends them in pairs. Returns the blend factor between prev and cur. */
  predict(dt: number, buttons: number, yaw: number, pitch: number) {
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= STEP_DT) {
      this.acc -= STEP_DT;
      this.prev = { ...this.cur };
      this.world.step(this.cur, buttons, yaw);
      if (this.cur.impact > 5) sfx.land(this.cur.impact);
      if (this.prev.mode === MODE.FREEFALL && this.cur.mode === MODE.CHUTE) sfx.chute();
      if (this.prev.mode === MODE.CHUTE && this.cur.mode === MODE.GROUND) sfx.land(8);
      this.pending.push([++this.seq, buttons, yaw, pitch]);
      if (this.seq % 2 === 0) this.flush();
    }
    if (this.pending.length > 240) this.pending.splice(0, this.pending.length - 240);
    const k = Math.exp(-14 * dt);
    this.err.x *= k; this.err.y *= k; this.err.z *= k;
    return this.acc / STEP_DT;
  }
  private sent = 0;
  flush() {
    const fresh = this.pending.filter((p) => p[0] > this.sent);
    if (!fresh.length) return;
    this.sent = this.seq;
    net.send("input", fresh);
  }

  ack(a: AckMsg) {
    this.pending = this.pending.filter((p) => p[0] > a.q);
    const s: MoveState = { x: a.x, y: a.y, z: a.z, vx: a.vx, vy: a.vy, vz: a.vz, grounded: a.g, mode: a.m, stance: a.c, vault: a.v, cool: a.k, impact: 0 };
    if (!this.here) { this.cur = s; this.prev = { ...s }; this.pending = []; return; }
    let before = { ...s };
    for (const [, b, yaw] of this.pending) { before = { ...s }; this.world.step(s, b, yaw); }
    const dx = this.cur.x - s.x, dy = this.cur.y - s.y, dz = this.cur.z - s.z, d = Math.hypot(dx, dy, dz);
    if (d < 0.002) return;
    this.corrections++;
    if (d < 4) { this.err.x += dx; this.err.y += dy; this.err.z += dz; } else this.err = { x: 0, y: 0, z: 0 };
    this.cur = s;
    this.prev = before;
  }

  inv(m: InvMsg) {
    const old = useGame.getState().inv, now = performance.now(), chamber = net.state?.mode === "chamber";
    m.slots.forEach((s, i) => {
      const n = s?.mag ?? 0, same = old?.slots[i]?.w === s?.w;
      // While firing, the server's count trails ours by a round trip.
      // One in the chamber gives bullets back mid-fight, so there the server is always right.
      this.mags[i] = same && !chamber && now - this.lastShot < 350 && i === m.active ? Math.min(this.mags[i], n) : n;
    });
    if (m.reload > 0 && this.reloadEnd < now) sfx.reload(m.reload);
    if (m.heal > 0 && this.healEnd < now) sfx.heal();
    if (m.reload > 0 && !this.reloadEnd) this.reloadMs = m.reload;
    this.reloadEnd = m.reload > 0 ? now + m.reload : 0;
    this.healEnd = m.heal > 0 ? now + m.heal : 0;
    useGame.getState().set({ inv: m });
  }
  shot(m: ShotMsg) { this.shots.push(m); }
  hit(m: HitMsg) {
    useGame.getState().set({ hit: { key: nextKey(), head: m.head, killed: m.killed } });
    if (m.killed) sfx.kill(); else sfx.hit(m.head);
  }
  damage(m: DamageMsg) {
    const angle = m.src === "gun" ? Math.atan2(m.x - this.cur.x, -(m.z - this.cur.z)) + input.yaw : null;
    useGame.getState().set({ hurt: { key: nextKey(), angle, dmg: m.dmg } });
    if (m.src === "zone") sfx.zone(); else sfx.hurt();
  }
  kill(m: KillMsg) {
    const g = useGame.getState(), e = { ...m, key: nextKey() };
    g.set({ feed: [...g.feed.slice(-4), e] });
    setTimeout(() => useGame.getState().set({ feed: useGame.getState().feed.filter((f) => f.key !== e.key) }), 7000);
    if (m.killerId === net.id) g.toast(`You eliminated ${m.victim}`, "good");
    if (m.victimId === net.id) {
      input.stand();
      this.deathAt = performance.now();
      if (m.back) sfx.hurt(); else sfx.defeat();
      g.set({ dead: { by: m.killer, weapon: m.weapon, place: m.place, back: m.back > 0 }, mapOpen: false });
    }
  }
  /** Back in the match after an elimination. */
  spawn(m: SpawnMsg) {
    this.cur = newMoveState(m.x, m.y, m.z);
    this.prev = { ...this.cur };
    this.pending = []; this.acc = 0; this.err = { x: 0, y: 0, z: 0 }; this.deathAt = 0; this.reloadEnd = this.healEnd = 0; this.lastShot = -1e9;
    input.yaw = m.yaw; input.pitch = 0; input.aim = false; input.stand();
    useGame.getState().set({ dead: null, hurt: null });
    sfx.swap();
  }
  result(m: ResultMsg) {
    if (m.winnerId === net.id || (m.team >= 0 && net.state?.players.get(net.id)?.team === m.team)) sfx.victory();
    // Let the last shot land on screen before the scoreboard covers it.
    this.resultTimer = setTimeout(() => { useGame.getState().set({ result: m, paused: false, mapOpen: false }); input.unlock(); }, 2800);
  }
  picked(m: PickedMsg) {
    const g = useGame.getState();
    if (m.why) { g.toast(m.why, "bad"); return; }
    if (!m.kind) return;
    sfx.pickup();
    const e = { key: nextKey(), kind: m.kind, n: m.n ?? 1 }, last = g.taken[g.taken.length - 1];
    // Several of one thing in a row add up in one line.
    if (last?.kind === e.kind && !e.kind.startsWith("vest") && !e.kind.startsWith("helmet")) e.n += last.n;
    g.set({ taken: [...(last?.kind === e.kind ? g.taken.slice(0, -1) : g.taken).slice(-2), e] });
    setTimeout(() => useGame.getState().set({ taken: useGame.getState().taken.filter((t) => t.key !== e.key) }), 2800);
  }
  reset() {
    this.pending = []; this.seq = this.sent = 0; this.acc = 0; this.offset = null; this.snaps.clear(); this.shots = []; this.lastPhase = ""; this.reloadEnd = this.healEnd = 0;
  }
}
export const session = new Session();
net.events = session;
