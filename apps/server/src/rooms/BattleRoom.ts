import { Room, ServerError, type Client } from "@colyseus/core";
import {
  ARMOR_ABSORB, BTN, COUNTDOWN_MS, FLAG, HEAL_AMOUNT, HEAL_MS, LEAVE_KICKED, LOBBY_RECONNECT_S, MATCH_RECONNECT_S, MAX_HP,
  MAX_PLAYERS, MAX_REWIND_MS, MODES, PATCH_MS, PICKUP_RANGE, SERVER_ERR, TICK_HZ, World, buildMap, cleanNickname, damageAt,
  dropPoint, fallDamage, makeRng, pelletDirs, planZones, rayPlayer, shotOrigin, spreadFor, zoneAt,
  type AckMsg, type FireMsg, type GameModeId, type KillMsg, type Phase, type ResultMsg, type ResultRow, type ShotMsg, type ZoneCircle,
} from "@dropzone/shared";
import { PlayerState, RoomState, ZoneState } from "../schemas/state";
import { scatterLoot, spillInventory, takeLoot } from "../systems/loot";
import { Combatant } from "../systems/player";
import { claimCode, releaseCode } from "../utils/codes";

/** The island is identical for every room, so it is built once per process. */
const world = new World(buildMap());
/** Only for automated tests: compresses zone timing. */
const TIME_SCALE = Number(process.env.DROPZONE_TIME_SCALE) || 1;
const ENDED_MS = 3500;

export class BattleRoom extends Room<{ state: RoomState }> {
  private combatants = new Map<string, Combatant>();
  private roster = new Map<string, ResultRow>();
  private zones: ZoneCircle[] = [];
  private zoneClock = 0;
  private started = 0;
  private solo = false;
  private endedAt = 0;
  private sinceAck = 0;
  private opened = performance.now();

  onCreate(options: { mode?: string; minPlayers?: number }) {
    this.roomId = claimCode();
    // Capacity is enforced in onAuth so that "full" and "already started" give distinct errors.
    this.maxClients = MAX_PLAYERS * 3;
    this.maxMessagesPerSecond = 150;
    this.setPrivate(true);
    const s = new RoomState();
    s.zone = new ZoneState();
    s.code = this.roomId;
    this.state = s;
    this.applySettings(options ?? {});
    this.patchRate = PATCH_MS;
    this.setSimulationInterval(() => this.tick(), 1000 / TICK_HZ);
    this.registerMessages();
  }

  private get now() { return performance.now() - this.opened; }
  private get phase() { return this.state.phase as Phase; }
  private isHost(c: Client) { return c.sessionId === this.state.hostId; }

  onAuth() {
    if (this.phase !== "lobby") throw new ServerError(SERVER_ERR.STARTED, "STARTED");
    if (this.state.players.size >= MAX_PLAYERS) throw new ServerError(SERVER_ERR.FULL, "FULL");
    return true;
  }

  onJoin(client: Client, options: { nickname?: string }) {
    // Checked again: several people can pass onAuth before the first of them lands here.
    this.onAuth();
    const p = new PlayerState();
    p.id = client.sessionId;
    p.name = this.uniqueName(cleanNickname(options?.nickname) || "Recruit");
    const used = new Set([...this.state.players.values()].map((q) => q.slot));
    p.slot = [0, 1, 2, 3, 4, 5].find((i) => !used.has(i)) ?? 0;
    this.state.players.set(client.sessionId, p);
    this.combatants.set(client.sessionId, new Combatant(client, p));
    if (!this.state.hostId) this.state.hostId = client.sessionId;
  }

  onDrop(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (!p) return;
    p.connected = false;
    p.ready = false;
    this.passHost(client.sessionId);
    this.allowReconnection(client, this.phase === "lobby" ? LOBBY_RECONNECT_S : MATCH_RECONNECT_S);
  }

  onReconnect(client: Client) {
    const c = this.combatants.get(client.sessionId);
    if (!c) return;
    c.client = client;
    c.state.connected = true;
    c.resetSeq();
    c.invDirty = true;
    if (!this.state.players.get(this.state.hostId)?.connected) this.state.hostId = client.sessionId;
  }

  onLeave(client: Client) {
    const c = this.combatants.get(client.sessionId);
    if (!c) return;
    if (c.state.alive && (this.phase === "playing" || this.phase === "countdown")) this.eliminate(c, null, "left", false);
    this.combatants.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.passHost(client.sessionId);
  }

  onDispose() { releaseCode(this.roomId); }

  private passHost(from: string) {
    if (this.state.hostId !== from) return;
    const next = [...this.state.players.values()].find((p) => p.id !== from && p.connected);
    if (next) this.state.hostId = next.id;
    else if (!this.state.players.has(from)) this.state.hostId = "";
  }

  private uniqueName(name: string) {
    const names = new Set([...this.state.players.values()].map((p) => p.name));
    let out = name;
    for (let i = 2; names.has(out); i++) out = `${name.slice(0, 13)} ${i}`;
    return out;
  }

  private applySettings(o: { mode?: unknown; minPlayers?: unknown }) {
    if (typeof o.mode === "string" && Object.hasOwn(MODES, o.mode)) this.state.mode = o.mode;
    if (Number.isInteger(o.minPlayers)) this.state.minPlayers = Math.max(1, Math.min(MAX_PLAYERS, o.minPlayers as number));
  }

  private registerMessages() {
    const playing = (fn: (c: Combatant, m: any) => void) => (client: Client, m: any) => {
      const c = this.combatants.get(client.sessionId);
      if (c && c.state.alive && this.phase === "playing") fn(c, m);
    };
    this.onMessage("ping", (client, t: number) => client.send("pong", t));
    this.onMessage("ready", (client, v: boolean) => {
      const p = this.state.players.get(client.sessionId);
      if (p && this.phase === "lobby") p.ready = v === true;
    });
    this.onMessage("settings", (client, m) => { if (this.isHost(client) && this.phase === "lobby" && m) this.applySettings(m); });
    this.onMessage("start", (client) => {
      if (!this.isHost(client)) return;
      if (this.phase === "ended") this.toLobby();
      const why = this.startBlocker();
      if (why) client.send("notice", why); else this.startMatch();
    });
    this.onMessage("kick", (client, id: string) => {
      if (!this.isHost(client) || id === client.sessionId || this.phase !== "lobby") return;
      const c = this.combatants.get(id);
      if (!c) return;
      if (c.state.connected) c.client.leave(LEAVE_KICKED, "KICKED");
      // A dropped player holds a seat until the timeout; free it now.
      this.combatants.delete(id);
      this.state.players.delete(id);
    });

    this.onMessage("input", playing((c, m) => c.enqueue(m)));
    this.onMessage("fire", playing((c, m) => this.fire(c, m)));
    this.onMessage("reload", playing((c) => c.startReload(this.now)));
    this.onMessage("switch", playing((c, slot) => {
      if ((slot !== 0 && slot !== 1) || slot === c.inv.active) return;
      c.cancelActions();
      c.inv.active = slot;
      c.nextFire = Math.max(c.nextFire, this.now + 250);
      c.invDirty = true;
    }));
    this.onMessage("heal", playing((c) => {
      if (c.healUntil || !c.inv.medkits || c.state.hp >= MAX_HP || !c.move.grounded) return;
      c.reloadUntil = 0;
      c.healUntil = this.now + HEAL_MS;
      c.invDirty = true;
    }));
    this.onMessage("pickup", playing((c, id) => {
      const l = typeof id === "string" ? this.state.loot.get(id) : undefined;
      if (l && Math.hypot(l.x - c.move.x, l.z - c.move.z, (l.y - c.move.y) * 0.8) > PICKUP_RANGE + 0.7) return;
      const kind = l?.kind;
      const why = takeLoot(this.state, world, c, String(id));
      c.client.send("picked", why ? { why } : { kind });
    }));
  }

  private startBlocker(): string | null {
    if (this.phase !== "lobby") return "The match has already started";
    const here = [...this.state.players.values()].filter((p) => p.connected);
    if (here.length < this.state.minPlayers) return `Needs ${this.state.minPlayers} players, ${here.length} here`;
    const waiting = here.filter((p) => !p.ready && p.id !== this.state.hostId);
    if (waiting.length) return `Waiting for ${waiting.map((p) => p.name).join(", ")}`;
    return null;
  }

  private startMatch() {
    const s = this.state, mode = MODES[s.mode as GameModeId];
    const rng = makeRng((Math.random() * 2 ** 32) >>> 0);
    s.phase = "countdown";
    s.startAt = this.now + COUNTDOWN_MS;
    this.zones = planZones(rng);
    this.zoneClock = 0;
    this.roster.clear();
    scatterLoot(s, world, rng, mode.lootFill);
    const list = [...this.combatants.values()].filter((c) => c.state.connected);
    const spin = rng.next() * Math.PI * 2;
    list.forEach((c, i) => {
      const [x, y, z] = dropPoint(i, list.length, spin);
      c.spawn(x, y, z, Math.atan2(x, z));
      if (mode.startPistol) { c.inv.slots[0] = { w: "pistol", mag: 15 }; c.inv.ammo.ammo9 = 30; c.publish(); }
      this.roster.set(c.state.id, { id: c.state.id, name: c.state.name, place: 0, kills: 0, damage: 0, survived: 0 });
    });
    this.solo = list.length === 1;
    s.alive = list.length;
    this.publishZone();
  }

  private tick() {
    const now = this.now, s = this.state;
    if (s.phase === "countdown" && now >= s.startAt) { s.phase = "playing"; this.started = now; }
    if (s.phase === "playing") {
      for (const c of [...this.combatants.values()]) {
        if (!c.state.alive) continue;
        const fall = fallDamage(c.simulate(world));
        c.remember(now);
        if (fall > 0) this.hurt(c, fall, null, "fall", false, c.move.x, c.move.z);
        if (c.reloadUntil && now >= c.reloadUntil) c.finishReload();
        if (c.healUntil && now >= c.healUntil) {
          c.healUntil = 0;
          c.inv.medkits--;
          c.state.hp = Math.min(MAX_HP, c.state.hp + HEAL_AMOUNT);
          c.invDirty = true;
        }
      }
      if (this.phase === "playing") this.publishZone();
    }
    if (s.phase === "ended" && now - this.endedAt > ENDED_MS) this.toLobby();
    s.time = now;
    if (++this.sinceAck >= 2) { this.sinceAck = 0; this.sendPrivate(now); }
  }

  /** Movement corrections and inventory go only to the player they belong to. */
  private sendPrivate(now: number) {
    if (this.phase !== "playing" && this.phase !== "countdown") return;
    for (const c of this.combatants.values()) {
      if (!c.state.alive || !c.state.connected) continue;
      const m = c.move;
      if (this.phase === "playing") {
        const ack: AckMsg = { q: c.lastSeq, x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz, g: m.grounded, m: m.mode, c: m.crouch };
        c.client.send("ack", ack);
      }
      if (c.invDirty) {
        c.invDirty = false;
        c.inv.reload = Math.max(0, c.reloadUntil - now);
        c.inv.heal = Math.max(0, c.healUntil - now);
        c.client.send("inv", c.inv);
      }
    }
  }

  private publishZone() {
    const s = this.state, now = this.now;
    const scale = MODES[s.mode as GameModeId].zoneTime * TIME_SCALE;
    const elapsed = s.phase === "playing" ? (now - this.started) / 1000 : 0;
    const z = zoneAt(this.zones, elapsed, scale);
    const o = s.zone;
    o.x = z.x; o.z = z.z; o.r = z.r;
    o.nx = z.next.x; o.nz = z.next.z; o.nr = z.next.r;
    o.stage = z.stage; o.shrinking = z.shrinking;
    // Rounded so an unchanged deadline is not resent every patch.
    o.until = Math.round(((s.phase === "playing" ? now : s.startAt) + z.endsIn * 1000) / 100) * 100;
    if (s.phase !== "playing" || elapsed - this.zoneClock < 1) return;
    this.zoneClock = elapsed;
    const out = [...this.combatants.values()]
      .filter((c) => c.state.alive && c.move.mode === 0 && Math.hypot(c.move.x - z.x, c.move.z - z.z) > z.r)
      .sort((a, b) => a.state.hp - b.state.hp);
    for (const c of out) if (this.phase === "playing") this.hurt(c, z.dps, null, "zone", false, z.x, z.z);
  }

  private fire(c: Combatant, m: FireMsg) {
    const now = this.now, w = c.weapon, slot = c.inv.slots[c.inv.active];
    const d = m?.d;
    if (!Array.isArray(d) || d.length !== 3 || !d.every(Number.isFinite) || !Number.isFinite(m.t) || !Number.isInteger(m.s) || !Number.isFinite(m.yaw)) return;
    const len = Math.hypot(d[0], d[1], d[2]);
    if (len < 0.5 || len > 1.5) return;
    if (c.move.mode !== 0) return;
    // 60 ms of slack absorbs packets that bunch up; the average rate still holds.
    if (now < c.nextFire - 60) return;
    if (w.ammo && c.reloadUntil) return;
    if (w.ammo && (!slot || slot.mag <= 0)) { c.invDirty = true; c.startReload(now); return; }
    c.nextFire = Math.max(c.nextFire, now - 60) + w.interval;
    if (c.healUntil) { c.healUntil = 0; c.invDirty = true; }
    if (w.ammo && slot) { slot.mag--; c.invDirty = true; }

    const t = Math.max(now - MAX_REWIND_MS, Math.min(now, m.t));
    const o = shotOrigin(c.move, m.yaw);
    const aiming = !!(c.buttons & BTN.AIM), crouched = !!(c.state.flags & FLAG.CROUCH);
    const spread = spreadFor(w, aiming, Math.hypot(c.move.vx, c.move.vz), crouched, !c.move.grounded);
    const targets = [...this.combatants.values()].filter((q) => q !== c && q.state.alive).map((q) => ({ q, pose: q.poseAt(t) }));
    const ends: number[] = [], kinds: number[] = [];
    const sum = new Map<Combatant, { dmg: number; head: boolean; at: [number, number, number] }>();
    for (const [dx, dy, dz] of pelletDirs(w, m.s, [d[0] / len, d[1] / len, d[2] / len], spread)) {
      let best = world.raycast(o[0], o[1], o[2], dx, dy, dz, w.range);
      let kind = best < w.range ? 1 : 0, hit: Combatant | null = null, head = false;
      for (const { q, pose } of targets) {
        const h = rayPlayer(pose, o[0], o[1], o[2], dx, dy, dz);
        if (h && h.t < best) { best = h.t; hit = q; head = h.head; kind = 2; }
      }
      const at: [number, number, number] = [o[0] + dx * best, o[1] + dy * best, o[2] + dz * best];
      ends.push(...at.map((v) => Math.round(v * 100) / 100));
      kinds.push(kind);
      if (hit) {
        const e = sum.get(hit) ?? { dmg: 0, head: false, at };
        e.dmg += damageAt(w, best) * (head ? w.headMult : 1);
        e.head ||= head;
        sum.set(hit, e);
      }
    }
    const shot: ShotMsg = { id: c.state.id, w: w.id, o, e: ends, k: kinds };
    this.broadcast("shot", shot, { except: c.client });
    for (const [q, e] of sum) {
      if (!q.state.alive || this.phase !== "playing") continue;
      const dealt = this.hurt(q, e.dmg, c, w.id, e.head, c.move.x, c.move.z);
      c.client.send("hit", { dmg: dealt, head: e.head, killed: !q.state.alive, x: e.at[0], y: e.at[1], z: e.at[2] });
    }
  }

  private hurt(c: Combatant, amount: number, by: Combatant | null, src: KillMsg["weapon"], head: boolean, fx: number, fz: number) {
    const s = c.state;
    if (by && s.armor > 0) {
      const soak = Math.min(s.armor, amount * ARMOR_ABSORB);
      amount -= soak;
      s.armor = Math.max(0, Math.round(s.armor - soak));
    }
    const dealt = Math.min(s.hp, Math.max(1, Math.round(amount)));
    s.hp -= dealt;
    if (by) { by.damage += dealt; if (c.healUntil) { c.healUntil = 0; c.invDirty = true; } }
    c.client.send("damage", { dmg: dealt, x: fx, z: fz, src: src === "zone" || src === "fall" ? src : "gun" });
    if (s.hp <= 0) this.eliminate(c, by, src, head);
    return dealt;
  }

  private eliminate(c: Combatant, by: Combatant | null, weapon: KillMsg["weapon"], head: boolean) {
    const s = this.state;
    if (!c.state.alive) return;
    c.state.alive = false;
    c.state.hp = 0;
    c.cancelActions();
    if (by) by.state.kills++;
    this.settle(c, s.alive);
    s.alive--;
    spillInventory(s, world, c);
    this.broadcast("kill", {
      killer: by?.state.name ?? "", killerId: by?.state.id ?? "", victim: c.state.name, victimId: c.state.id, weapon, head, place: s.alive + 1,
    } satisfies KillMsg);
    if (s.alive <= (this.solo ? 0 : 1)) this.finish();
  }

  private settle(c: Combatant, place: number) {
    const r = this.roster.get(c.state.id);
    if (!r) return;
    r.place = place;
    r.kills = c.state.kills;
    r.damage = c.damage;
    r.survived = Math.max(0, this.now - this.state.startAt);
  }

  private finish() {
    const win = [...this.combatants.values()].find((c) => c.state.alive);
    if (win) this.settle(win, 1);
    // The killer's last elimination lands after rows were written for earlier victims, so refresh totals.
    for (const c of this.combatants.values()) { const r = this.roster.get(c.state.id); if (r) { r.kills = c.state.kills; r.damage = c.damage; } }
    this.state.phase = "ended";
    this.endedAt = this.now;
    const rows = [...this.roster.values()].sort((a, b) => a.place - b.place);
    const result: ResultMsg = { winner: win?.state.name ?? "", winnerId: win?.state.id ?? "", duration: Math.max(0, this.now - this.state.startAt), rows };
    this.broadcast("result", result);
  }

  private toLobby() {
    const s = this.state;
    s.phase = "lobby";
    s.alive = 0;
    s.loot.clear();
    for (const p of s.players.values()) { p.inMatch = false; p.alive = false; p.ready = false; p.hp = MAX_HP; p.armor = 0; p.weapon = "fists"; p.flags = 0; }
  }
}
