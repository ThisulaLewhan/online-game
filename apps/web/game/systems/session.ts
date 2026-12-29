import { BOONS, type BoonId, AWM_ROUNDS, flightAt, EMOTES, crateBox, towerBoxes, type EmoteId } from "@dropzone/shared";
import {
  BREATH_S, DOOR, FLAG, INTERP_DELAY_MS, MODE, MODES, STEP_DT, VEHICLES, driveSpeed, driveStep, getWorld, hasWorld, lerp, nadeStep, throwFrom, newHull, newMoveState, seatAt, setHull, wrapAngle, unpackZombies, type ZombiePose, type ZombieSnap,
  type Box, type BoomMsg, type DriveState, type Nade, type NadeMsg, type KnifeMsg, type SpitMsg, type VehicleDef, type World, type AckMsg, type DamageMsg, type HitMsg, type InvMsg, type InputTuple, type KillMsg, type MapId, type MapSize, type PickedMsg, type MoveState, type ResultMsg, type ShotMsg, type SpawnMsg, type WeaponId,
} from "@dropzone/shared";
import { canRecall, net, type NetEvents, type NetState, type NetVehicle } from "@/lib/net";
import { FEED_MS, nextKey, useGame } from "@/stores/game";
import { sfx } from "../audio";
import { input } from "./input";
import { keepPin } from "./pins";

export interface Snap { t: number; x: number; y: number; z: number; yaw: number; pitch: number; flags: number; weapon: WeaponId; alive: boolean; vx: number; vy: number; vz: number }
const BUFFER_MS = 1200;

export interface CarPose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; steer: number; speed: number }
/** A vehicle as this browser knows it: what the server last said, the recent past, and the box it blocks. */
export interface Car { id: string; def: VehicleDef; net: NetVehicle; hull: Box; snaps: (CarPose & { t: number })[] }
/** A grenade in the air or on the ground. */
export interface Flying { id: number; k: NadeMsg["k"]; n: Nade; until: number; owed: number; /** how far from its path it is drawn, and since when: it starts in the hand and glides onto the path */ off: [number, number, number]; born: number }

/** Everything about the running match that changes too often for React. */
class Session implements NetEvents {
  /** The map on screen. The engine changes it once the next one is ready. */
  mapId: MapId = "island"; size: MapSize = "XL";
  private own: World | null = null; private of: World | null = null;
  /** This player's copy of the map, with doors and vehicles as they stand now. */
  get world(): World {
    const w = getWorld(this.mapId, this.size);
    if (this.of !== w || !this.own) { this.of = w; this.own = w.fork(); this.ajar.clear(); this.guess.clear(); this.cars.clear(); }
    return this.own;
  }
  /** doors that are not shut */
  private ajar = new Set<number>();
  /** called when a door changes: index and new state */
  onDoor: ((i: number, state: number, sudden: boolean) => void) | null = null;

  onWeak: ((id: number, gone: boolean, sudden: boolean) => void) | null = null;
  /** doors opened and things broken here that the server has not confirmed yet, with the time */
  private guess = new Map<string, number>();

  // --- vehicles, grenades and explosions ---
  cars = new Map<string, Car>();
  private crates = new Map<string, Box>(); private dropsSeen = 0; private masts: Box[] = [];
  /** what everybody does on the winners' stage: which one, and when it began */
  emotes = new Map<string, { k: EmoteId; at: number }>();
  emote(id: string, k: number) { if (EMOTES[k]) this.emotes.set(id, { k: EMOTES[k], at: performance.now() }); }
  nades: Flying[] = [];
  booms: BoomMsg[] = [];
  /** the vehicle this player is steering, simulated here ahead of the server */
  drive: DriveState | null = null;
  private driveWas: DriveState | null = null;
  errYaw = 0;
  /** vehicle and seat of this player, "" on foot */
  ride = ""; seat = 0;
  /** speed lost against something, for the engine to turn into a jolt */
  jolt = 0;
  busyEnd = 0; busyMs = 0; busyKind: InvMsg["busy"] = "";
  /** false while the room has moved on to a map this browser is still building */
  private get here() { return hasWorld(this.mapId, this.size) && (!net.state?.map || (net.state.map === this.mapId && net.state.size === this.size)); }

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

  // --- the dead ---
  /** what the server said about each of them lately */
  horde = new Map<number, (ZombieSnap & { t: number })[]>();
  /** where those still walking are drawn in this frame */
  dead: (ZombiePose & { id: number; s: number; k: number })[] = [];
  private hordeAt = 0;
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
    if (net.phase !== this.lastPhase) this.phaseChanged(s, net.phase);
    if (this.here && s.doors) this.things(s);
  }

  /** Doors, vehicles and seats. */
  private things(s: NetState) {
    const w = this.world, first = !this.ajar.size && s.doors.size > 3;
    for (const i of this.ajar) if (!s.doors.has(String(i))) { this.ajar.delete(i); w.setDoor(i, DOOR.SHUT); this.onDoor?.(i, DOOR.SHUT, false); }
    for (const [k, v] of s.doors) { const i = Number(k); this.guess.delete(`d${k}`); this.ajar.add(i); if (w.doors[i] !== v) { w.setDoor(i, v); this.onDoor?.(i, v, first); } }
    const late = s.broken.size > w.broken.size + 6;
    for (const k of s.broken.keys()) { this.guess.delete(`w${k}`); if (w.setWeak(Number(k), true)) this.onWeak?.(Number(k), true, late); }
    if (w.broken.size > s.broken.size) for (const id of [...w.broken]) if (!s.broken.has(String(id)) && !this.guess.has(`w${id}`)) { w.setWeak(id, false); this.onWeak?.(id, false, true); }
    // What the server never agreed to goes back to how it was.
    const now = performance.now();
    for (const [k, t] of this.guess) if (now - t > 1500) {
      const i = Number(k.slice(1)); this.guess.delete(k);
      if (k[0] === "d") { w.setDoor(i, DOOR.SHUT); this.onDoor?.(i, DOOR.SHUT, false); } else if (w.setWeak(i, false)) this.onWeak?.(i, false, true);
    }

    const me = s.players.get(net.id), was = this.ride;
    this.ride = me?.alive && me.ride ? me.ride : ""; this.seat = me?.seat ?? 0;
    if (this.ride !== was || this.seat !== 0) { this.drive = this.driveWas = null; this.errYaw = 0; }
    for (const [id, v] of s.vehicles) {
      let c = this.cars.get(id);
      if (!c) { this.cars.set(id, (c = { id, def: VEHICLES[v.kind], net: v, hull: newHull(), snaps: [] })); }
      const last = c.snaps[c.snaps.length - 1];
      if (!last || s.time > last.t) {
        const n = { t: s.time, x: v.x, y: v.y, z: v.z, yaw: v.yaw, pitch: v.pitch, roll: v.roll, steer: v.steer, speed: v.speed };
        c.snaps.push(n);
        while (c.snaps.length > 2 && c.snaps[0].t < s.time - BUFFER_MS) c.snaps.shift();
      }
      c.net = v;
      if (!(this.drive && id === this.ride)) setHull(c.hull, v, c.def);
    }
    for (const id of this.cars.keys()) if (!s.vehicles.has(id)) this.cars.delete(id);
    // Crates that have landed are as solid as vehicles.
    for (const [id, d] of s.drops) if (!this.crates.has(id) && s.time >= d.land) this.crates.set(id, crateBox(d));
    for (const id of this.crates.keys()) if (!s.drops.has(id)) this.crates.delete(id);
    if (s.drops.size !== this.dropsSeen) { if (s.drops.size > this.dropsSeen && !first) { sfx.zone(); useGame.getState().toast("An air drop is coming. Watch the sky"); } this.dropsSeen = s.drops.size; }
    if (s.towers.size !== this.masts.length / 2 || (this.masts[0] && [...s.towers.values()].every((t) => t.x !== this.masts[0].x))) this.masts = [...s.towers.values()].flatMap((t) => towerBoxes(t));
    const solid = [...[...this.cars.values()].map((c) => c.hull), ...this.crates.values(), ...this.masts];
    if (w.movers.length !== solid.length || solid.some((b, i) => w.movers[i] !== b)) w.movers = solid;
    // Whoever sits in a vehicle looks and shoots out of it.
    w.skip = this.ride ? this.cars.get(this.ride)?.hull ?? null : null;
    if (s.smokes.size) this.nades = this.nades.filter((n) => !s.smokes.has(String(n.id)));
  }

  /** Where a vehicle is drawn. The one this player steers runs ahead of the server, all others a little behind. */
  carPose(c: Car, k = 1): CarPose {
    if (this.drive && c.id === this.ride) {
      const a = this.driveWas ?? this.drive, b = this.drive;
      return { x: lerp(a.x, b.x, k) + this.err.x, y: lerp(a.y, b.y, k) + this.err.y, z: lerp(a.z, b.z, k) + this.err.z, yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * k + this.errYaw, pitch: lerp(a.pitch, b.pitch, k), roll: lerp(a.roll, b.roll, k), steer: b.steer, speed: driveSpeed(b) };
    }
    const b = c.snaps, t = this.renderTime(), last = b[b.length - 1];
    if (!last) return { ...c.net };
    if (t >= last.t) { const d = (Math.min(t - last.t, 120) / 1000) * last.speed; return { ...last, x: last.x - Math.sin(last.yaw) * d, z: last.z - Math.cos(last.yaw) * d }; }
    for (let i = b.length - 1; i > 0; i--) {
      const p = b[i - 1], q = b[i];
      if (p.t > t) continue;
      const f = (t - p.t) / (q.t - p.t), m = (x: keyof CarPose) => lerp(p[x], q[x], f);
      return { x: m("x"), y: m("y"), z: m("z"), yaw: p.yaw + wrapAngle(q.yaw - p.yaw) * f, pitch: m("pitch"), roll: m("roll"), steer: m("steer"), speed: m("speed") };
    }
    return b[0];
  }

  /** `phase` is what goes on for this player: whoever steps out of a match is in the lobby while the others play. */
  private phaseChanged(s: NetState, phase: NetState["phase"]) {
    const was = this.lastPhase;
    this.lastPhase = phase;
    const me = s.players.get(net.id), g = useGame.getState();
    if (phase === "countdown" || ((was === "" || was === "lobby") && phase === "playing")) {
      if (me) {
        this.cur = newMoveState(me.x, me.y, me.z, me.flags & FLAG.PLANE || (s.phase === "countdown" && MODES[s.mode].royale) ? MODE.PLANE : me.flags & FLAG.FREEFALL ? MODE.FREEFALL : MODE.GROUND);
        this.board();
        input.stand();
        this.prev = { ...this.cur };
        input.yaw = me.yaw; input.pitch = s.phase === "countdown" && MODES[s.mode].royale ? -0.3 : 0;
      }
      if (this.resultTimer) clearTimeout(this.resultTimer);
      this.pending = []; this.acc = 0; this.deathAt = 0; this.reloadEnd = this.healEnd = 0; this.lastShot = -1e9; this.err = { x: 0, y: 0, z: 0 };
      this.nades = []; this.booms = []; this.busyEnd = 0; this.busyKind = "";
      if (s.phase === "countdown") { this.snaps.clear(); this.cars.clear(); this.crates.clear(); this.dropsSeen = 0; }
      const choose = s.phase === "countdown" && MODES[s.mode].loadout;
      input.begin(choose);
      // Someone who was eliminated while the connection was gone finds that out now.
      const dead = me && s.phase === "playing" && !me.alive ? { by: "", weapon: "left" as const, place: 0, back: me.backAt > 0 } : null;
      g.set({ result: null, dead, feed: [], screen: "lobby", mapOpen: false, kitOpen: choose, bag: false, board: false, paused: !input.locked, hurt: null, hit: null });
    }
    else if (phase === "playing") {
      g.set({ kitOpen: false });
      if (s.mode === "sniper") g.toast(`One AWM with ${AWM_ROUNDS} bullets lies in the middle of the map`);
    }
    if (phase === "lobby" || phase === "countdown") { this.horde.clear(); this.hordeAt = 0; }
    if (phase === "lobby") {
      if (net.waiting) { if (this.resultTimer) clearTimeout(this.resultTimer); g.set({ result: null }); }
      g.set({ inv: null, dead: null, hurt: null, hit: null, paused: false, mapOpen: false, kitOpen: false, bag: false, board: false, feed: [] }); input.unlock();
    }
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
      const car = this.ride ? this.cars.get(this.ride) : null;
      if (car) {
        if (this.drive) { this.driveWas = { ...this.drive }; this.steer(this.drive, car, buttons); this.jolt = Math.max(this.jolt, this.drive.hit); setHull(car.hull, this.drive, car.def); }
      } else if (!this.towed) this.world.step(this.cur, buttons, yaw);
      for (const n of this.world.take() ?? []) {
        if (n.door !== undefined) { this.guess.set(`d${n.door}`, performance.now()); this.onDoor?.(n.door, DOOR.OPEN, false); }
        if (n.weak) { this.guess.set(`w${n.weak}`, performance.now()); this.onWeak?.(n.weak, true, false); }
      }
      if (this.cur.impact > 5) sfx.land(this.cur.impact);
      if (this.prev.mode === MODE.FREEFALL && this.cur.mode === MODE.CHUTE) sfx.chute();
      if (this.prev.mode === MODE.CHUTE && this.cur.mode === MODE.GROUND) sfx.land(8);
      this.pending.push([++this.seq, buttons, yaw, pitch]);
      if (this.seq % 2 === 0) this.flush();
    }
    if (this.pending.length > 240) this.pending.splice(0, this.pending.length - 240);
    const k = Math.exp(-14 * dt);
    this.err.x *= k; this.err.y *= k; this.err.z *= k; this.errYaw *= k;
    return this.acc / STEP_DT;
  }
  /** In the plane: nothing to predict, it is where the clock says. */
  board() {
    const f = net.state?.flight;
    if (this.cur.mode !== MODE.PLANE || !f?.ms) return;
    const p = flightAt(f, this.serverNow());
    Object.assign(this.cur, { x: p.x, y: p.y, z: p.z, vx: p.vx, vy: 0, vz: p.vz });
    this.prev = { ...this.cur }; this.err = { x: 0, y: 0, z: 0 };
  }
  /** In the air beside the leader of the jump, who flies for both. */
  get towed() { return !!net.state?.players.get(net.id)?.tow && (this.cur.mode === MODE.FREEFALL || this.cur.mode === MODE.CHUTE); }
  tow() {
    if (!this.towed) return;
    const p = this.sample(net.id); if (!p) return;
    const mode = p.flags & FLAG.CHUTE ? MODE.CHUTE : MODE.FREEFALL;
    if (mode === MODE.CHUTE && this.cur.mode === MODE.FREEFALL) sfx.chute();
    Object.assign(this.cur, { x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, mode, cool: 0.4 });
    this.prev = { ...this.cur }; this.err = { x: 0, y: 0, z: 0 };
  }
  private steer(d: DriveState, car: Car, buttons: number) { driveStep(this.world, d, car.def, buttons, car.net.fuel > 0 && car.net.hp > 0, car.hull); }
  /** Puts this player into their seat. */
  sit(p: CarPose, def: VehicleDef) {
    const [x, y, z] = seatAt(p, def, this.seat), c = this.cur;
    Object.assign(c, { x, y, z, vx: -Math.sin(p.yaw) * p.speed, vy: 0, vz: -Math.cos(p.yaw) * p.speed, grounded: true, mode: MODE.GROUND, stance: 1, vault: 0, climb: false, swim: false, air: BREATH_S, impact: 0 });
    this.prev = { ...c };
  }

  /** Flies every grenade the way the server does. */
  flyNades(dt: number) {
    const now = performance.now();
    for (const f of this.nades) for (f.owed = Math.min(f.owed + dt / STEP_DT, 12); f.owed >= 1; f.owed--) {
      const was = f.n.bounced; nadeStep(this.world, f.n);
      if (f.n.bounced > was && Math.hypot(f.n.vx, f.n.vy, f.n.vz) > 1.2) { if (f.k === "stone") sfx.knock([f.n.x, f.n.y, f.n.z]); else sfx.clink([f.n.x, f.n.y, f.n.z]); }
    }
    this.nades = this.nades.filter((f) => now < f.until);
  }
  /** Where one is drawn: between two steps of its flight, so it moves evenly on every screen. */
  nadeAt(f: Flying): [number, number, number] {
    const t = f.owed * STEP_DT, k = Math.max(0, 1 - (performance.now() - f.born) / 260), e = k * k * (3 - 2 * k);
    return [f.n.x + f.n.vx * t + f.off[0] * e, f.n.y + f.n.vy * t + f.off[1] * e, f.n.z + f.n.vz * t + f.off[2] * e];
  }
  private launchedAt = 0;
  /** The player's own throw, shown before the server has answered. */
  launch(k: NadeMsg["k"], yaw: number, pitch: number, power: number, hand: { x: number; y: number; z: number } | null) {
    const n = throwFrom(this.world, this.cur, yaw, pitch, power, { x: this.cur.vx, z: this.cur.vz }), now = performance.now();
    this.launchedAt = now;
    this.nades = this.nades.filter((f) => f.id !== -1);
    this.nades.push({ id: -1, k, n, until: now + 900, owed: 0, off: hand ? [hand.x - n.x, hand.y - n.y, hand.z - n.z] : [0, 0, 0], born: now });
  }
  nade(m: NadeMsg) {
    const [x, y, z, vx, vy, vz] = m.s;
    // The message that ends it can be late; the grenade waits a moment for it.
    const now = performance.now(), f: Flying = { id: m.id, k: m.k, n: { x, y, z, vx, vy, vz, bounced: 0 }, until: now + m.fuse + 600, owed: 0, off: [0, 0, 0], born: now };
    const mine = m.by === net.id ? this.nades.find((q) => q.id === -1) : undefined;
    if (mine) {
      // Its own picture is ahead by the time the message took. The real one catches up with it, and what is left is smoothed out.
      const [px, py, pz] = this.nadeAt(mine);
      this.nades = this.nades.filter((q) => q !== mine);
      for (let i = Math.min(60, Math.round((now - this.launchedAt) / 1000 / STEP_DT)); i > 0; i--) nadeStep(this.world, f.n);
      f.off = [px - f.n.x, py - f.n.y, pz - f.n.z];
    }
    this.nades.push(f);
    this.thrown.push({ by: m.by, f });
  }
  knife(m: KnifeMsg) { this.cuts.push(m); }
  /** who has just used a knife */
  cuts: KnifeMsg[] = [];
  /** who has just thrown something */
  thrown: { by: string; f: Flying }[] = [];
  /** Knocked down teammates who called in the last few seconds, for their marker. */
  calls = new Map<string, number>();
  mark(m: [string, number, number] | [string]) {
    const q = net.state?.players.get(m[0]); if (!q) return;
    keepPin(m[0], m.length === 3 ? { x: m[1], z: m[2] } : null);
    if (m.length === 3) { sfx.dial(); useGame.getState().toast(`${q.name} marked a place on the map`); }
  }
  help(id: string) {
    const q = net.state?.players.get(id); if (!q) return;
    this.calls.set(id, performance.now() + 4000);
    sfx.callout([q.x, q.y + 1, q.z]);
    useGame.getState().toast(`${q.name}: I need help!`, "bad");
  }
  boom(m: BoomMsg) { this.nades = this.nades.filter((n) => n.id !== m.id); this.booms.push(m); }
  private sent = 0;
  flush() {
    const fresh = this.pending.filter((p) => p[0] > this.sent);
    if (!fresh.length) return;
    this.sent = this.seq;
    net.send("input", fresh);
  }

  /** What the dead have spat and is still in the air or on the ground. */
  spits: { m: SpitMsg; at: number; hit: boolean }[] = [];
  spit(m: SpitMsg) { this.spits.push({ m, at: performance.now(), hit: false }); }
  /** Zombie waves: somebody picked something up, the power came on or the crate went somewhere else. */
  boon(k: string) {
    const b = k in BOONS ? BOONS[k as BoonId] : null;
    if (k === "power") sfx.power(); else sfx.chime(null);
    useGame.getState().toast(b ? `${b.name}. ${b.does}` : k === "power" ? "The power is on" : "The supply crate is somewhere else now", "good");
  }
  hear(m: Uint8Array) {
    const { time, list } = unpackZombies(m); if (time <= this.hordeAt && this.hordeAt - time < 5000) return;
    this.hordeAt = time; const here = new Set<number>();
    for (const z of list) { here.add(z.id); let h = this.horde.get(z.id); if (!h) this.horde.set(z.id, (h = [])); h.push({ ...z, t: time }); if (h.length > 8) h.shift(); }
    for (const id of this.horde.keys()) if (!here.has(id)) this.horde.delete(id);
  }

  ack(a: AckMsg) {
    this.pending = this.pending.filter((p) => p[0] > a.q);
    const s: MoveState = { x: a.x, y: a.y, z: a.z, vx: a.vx, vy: a.vy, vz: a.vz, grounded: a.g, mode: a.m, stance: a.c, vault: a.v, cool: a.k, climb: a.l, down: a.d, swim: a.w, air: a.a, worn: a.e, impact: 0 };
    if (!this.here) { this.cur = s; this.prev = { ...s }; this.pending = []; return; }
    const car = this.ride ? this.cars.get(this.ride) : null;
    if (a.r && car) {
      const d = { ...a.r }, old = this.drive; let last = { ...d };
      for (const [, b] of this.pending) { last = { ...d }; this.steer(d, car, b); }
      if (old) {
        const x = old.x - d.x, y = old.y - d.y, z = old.z - d.z;
        if (Math.hypot(x, y, z) < 6) { this.err.x += x; this.err.y += y; this.err.z += z; this.errYaw += wrapAngle(old.yaw - d.yaw); } else { this.err = { x: 0, y: 0, z: 0 }; this.errYaw = 0; }
      } else this.err = { x: 0, y: 0, z: 0 };
      this.drive = d; this.driveWas = last;
      setHull(car.hull, d, car.def);
      return;
    }
    if (s.mode === MODE.PLANE) { this.cur.mode = MODE.PLANE; return; }
    if (this.cur.mode === MODE.PLANE) { sfx.whoosh(); if (net.state?.players.get(net.id)?.tow) { this.cur = s; this.prev = { ...s }; } }
    if (this.towed) return;
    if (car) return; // a passenger goes where the vehicle goes
    let before = { ...s };
    for (const [, b, yaw] of this.pending) { before = { ...s }; this.world.step(s, b, yaw); }
    const dx = this.cur.x - s.x, dy = this.cur.y - s.y, dz = this.cur.z - s.z, d = Math.hypot(dx, dy, dz);
    // Being knocked down or helped up changes no position, so it has to be taken over by itself.
    if (s.down !== this.cur.down) { this.cur.down = this.prev.down = s.down; }
    if (s.swim !== this.cur.swim) this.cur.swim = this.prev.swim = s.swim;
    if (Math.abs(s.air - this.cur.air) > 0.25) this.cur.air = s.air;
    if (Math.abs(s.worn - this.cur.worn) > 0.03) this.cur.worn = s.worn;
    if (d < 0.002) return;
    this.corrections++;
    if (d < 4) { this.err.x += dx; this.err.y += dy; this.err.z += dz; } else this.err = { x: 0, y: 0, z: 0 };
    this.cur = s;
    this.prev = before;
  }

  inv(m: InvMsg) {
    const old = useGame.getState().inv, now = performance.now();
    m.slots.forEach((s, i) => {
      const n = s?.mag ?? 0, same = old?.slots[i]?.w === s?.w;
      // While firing, the server's count trails ours by a round trip.
      this.mags[i] = same && now - this.lastShot < 350 && i === m.active ? Math.min(this.mags[i], n) : n;
    });
    if (m.reload > 0 && this.reloadEnd < now) sfx.reload(m.reload);
    if (m.heal > 0 && this.healEnd < now) sfx.heal();
    if (m.reload > 0 && !this.reloadEnd) this.reloadMs = m.reload;
    this.reloadEnd = m.reload > 0 ? now + m.reload : 0;
    this.healEnd = m.heal > 0 ? now + m.heal : 0;
    if (m.busy && !this.busyKind) sfx.busy(m.busy);
    this.busyKind = m.busy; this.busyMs = m.busyMs; this.busyEnd = m.busy ? now + m.busyLeft : 0;
    useGame.getState().set({ inv: m });
  }
  shot(m: ShotMsg) { this.shots.push(m); }
  hit(m: HitMsg) {
    useGame.getState().set({ hit: { key: nextKey(), head: m.head, killed: m.killed, down: !!m.down } });
    if (m.killed || m.down) sfx.kill(); else sfx.hit(m.head);
  }
  damage(m: DamageMsg) {
    const angle = m.src === "gun" || m.src === "boom" || m.src === "zombie" ? Math.atan2(m.x - this.cur.x, -(m.z - this.cur.z)) + input.yaw : null;
    useGame.getState().set({ hurt: { key: nextKey(), angle, dmg: m.dmg } });
    if (m.src === "zone") sfx.burn(); else if (m.src === "bleed") sfx.heart(); else if (m.src === "water") sfx.choke(); else sfx.hurt();
  }
  kill(m: KillMsg) {
    const g = useGame.getState(), e = { ...m, key: nextKey() };
    // Five lines at most. With fifty bots the news of strangers must not push out one's own.
    const feed = [...g.feed, e], mine = (f: KillMsg) => f.killerId === net.id || f.victimId === net.id;
    if (feed.length > 5) feed.splice(Math.max(0, feed.findIndex((f) => !mine(f))), 1);
    g.set({ feed });
    setTimeout(() => useGame.getState().set({ feed: useGame.getState().feed.filter((f) => f.key !== e.key) }), FEED_MS);
    if (m.killerId === net.id) g.toast(m.down ? `You knocked ${m.victim}` : `You eliminated ${m.victim}`, "good");
    const s = net.state, own = s?.players.get(net.id), lost = s?.players.get(m.victimId);
    if (s?.towers && canRecall(s) && !m.down && own?.alive && lost && lost !== own && lost.team === own.team && m.weapon !== "left") g.toast(`Recall ${m.victim} at a tower, a red dot on the map`);
    if (m.victimId === net.id && m.down) { input.stand(); input.aim = false; this.cur.down = true; sfx.defeat(); g.set({ mapOpen: false }); return; }
    if (m.victimId === net.id) {
      input.stand();
      this.deathAt = performance.now();
      if (m.back) sfx.hurt(); else sfx.defeat();
      g.set({ dead: { by: m.killer, weapon: m.weapon, place: m.place, back: m.back > 0 }, mapOpen: false, bag: false });
    }
  }
  /** Back in the match after an elimination. */
  spawn(m: SpawnMsg) {
    this.cur = newMoveState(m.x, m.y, m.z, m.mode);
    this.prev = { ...this.cur };
    this.pending = []; this.acc = 0; this.err = { x: 0, y: 0, z: 0 }; this.deathAt = 0; this.reloadEnd = this.healEnd = 0; this.lastShot = -1e9;
    input.yaw = m.yaw; input.pitch = 0; input.aim = false; input.stand();
    useGame.getState().set({ dead: null, hurt: null, kitOpen: false });
    sfx.swap();
  }
  result(m: ResultMsg) {
    this.emotes.clear();
    if (m.winnerId === net.id || (m.team >= 0 && net.state?.players.get(net.id)?.team === m.team)) sfx.victory();
    // Let the last shot land on screen before the scoreboard covers it.
    this.resultTimer = setTimeout(() => { useGame.getState().set({ result: m, paused: false, mapOpen: false, kitOpen: false }); input.unlock(); }, 2800);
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
    this.pending = []; this.seq = this.sent = 0; this.acc = 0; this.offset = null; this.snaps.clear(); this.horde.clear(); this.hordeAt = 0; this.shots = []; this.lastPhase = ""; this.reloadEnd = this.healEnd = this.busyEnd = 0;
    this.cars.clear(); this.crates.clear(); this.dropsSeen = 0; this.nades = []; this.booms = []; this.thrown = []; this.cuts = []; this.ride = ""; this.drive = this.driveWas = null; this.own = null;
  }
}
export const session = new Session();
net.events = session;
