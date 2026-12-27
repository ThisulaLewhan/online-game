import { Room, ServerError, type Client } from "@colyseus/core";
import {
  AMMO, ARENA_DPS, BTN, CHAMBER_MELEE, COUNTDOWN_MS, DROPPED_MS, HEAL_AMOUNT, HEAL_MS, LEAVE_KICKED, LOAD_GRACE_MS, LOBBY_RECONNECT_S, LONGEST_MATCH_MS, MATCH_RECONNECT_S, MAX_HP,
  MAX_PLAYERS, MAX_REWIND_MS, MODE, MODES, PATCH_MS, PICKUP_RANGE, RESTOCK_MS, SERVER_ERR, SPAWN_SAFE_MS, TEAM_NAMES, TICK_HZ, WEAPONS, allowedGuns, byRank, cleanNickname, damageAt,
  dropPoint, fallDamage, goalOf, getWorld, gunLadder, isAmmo, isWeapon, makeRng, mergeSettings, pelletDirs, planZones, shotOrigin, spreadFor, zoneAt,
  type AckMsg, type FireMsg, type GameModeId, type GunId, type KillMsg, type MapId, type MatchSettings, type Phase, type ResultMsg, type ResultRow, type ShotMsg, type SpawnMsg, type World, type ZoneCircle,
} from "@dropzone/shared";
import { PlayerState, RoomState, ZoneState } from "../schemas/state";
import { arenaCircle, arenaZone, spawnPoint } from "../systems/arena";
import { dropLoot, scatterLoot, spillInventory, stockArena, takeLoot } from "../systems/loot";
import { Combatant, soak } from "../systems/player";
import { claimCode, releaseCode } from "../utils/codes";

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
  private rng = makeRng(1);
  private arena: ZoneCircle = { x: 0, z: 0, r: 0 };
  /** guns of the current match, and the order gun game hands them out in */
  private guns: GunId[] = [];
  private ladder: GunId[] = [];
  private goal = 0;
  private restockAt = 0;
  /** dropped guns that will be cleared away: loot id and time */
  private litter: [string, number][] = [];
  private endedAt = 0;
  private sinceAck = 0;
  private opened = performance.now();

  onCreate(options: Partial<MatchSettings>) {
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
  /** Shared between rooms: a map is identical for everyone and never changes. */
  private get world(): World { return getWorld(this.state.map as MapId); }
  private get mode() { return MODES[this.state.mode as GameModeId]; }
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
    p.team = this.smallerTeam();
    this.state.players.set(client.sessionId, p);
    this.combatants.set(client.sessionId, new Combatant(client, p));
    this.combatants.get(client.sessionId)!.loadSince = this.now;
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
    const live = this.phase === "playing" || this.phase === "countdown";
    if (c.state.alive && live) this.eliminate(c, null, "left", false);
    this.record(c);
    this.combatants.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.passHost(client.sessionId);
    if (live) this.checkOpponents();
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

  private get settings(): MatchSettings {
    const { map, mode, minPlayers, duration, target, respawn, area, weapons, shrink } = this.state;
    return { map: map as MapId, mode: mode as GameModeId, minPlayers, duration, target, respawn, area, weapons, shrink };
  }
  private applySettings(raw: unknown) {
    const next = mergeSettings(this.settings, raw);
    if (next.map !== this.state.map) for (const c of this.combatants.values()) { c.state.loaded = false; c.loadSince = this.now; }
    for (const k of Object.keys(next) as (keyof MatchSettings)[]) if (this.state[k] !== next[k]) (this.state as any)[k] = next[k];
  }
  private smallerTeam() {
    const n = [0, 0];
    for (const p of this.state.players.values()) n[p.team]++;
    return n[1] < n[0] ? 1 : 0;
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
    this.onMessage("loaded", (client, map: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p && map === this.state.map) p.loaded = true;
    });
    this.onMessage("team", (client, t: number) => {
      const p = this.state.players.get(client.sessionId);
      if (p && this.phase === "lobby" && (t === 0 || t === 1)) p.team = t;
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
      c.client.send("picked", takeLoot(this.state, this.world, c, String(id)));
    }));
  }

  private startBlocker(): string | null {
    if (this.phase !== "lobby") return "The match has already started";
    const here = [...this.state.players.values()].filter((p) => p.connected);
    if (here.length < this.state.minPlayers) return `Needs ${this.state.minPlayers} players, ${here.length} here`;
    const waiting = here.filter((p) => !p.ready && p.id !== this.state.hostId);
    if (waiting.length) return `Waiting for ${waiting.map((p) => p.name).join(", ")}`;
    // A phone that never finishes must not hold everyone else up, so this only waits so long.
    const slow = here.filter((p) => !p.loaded && this.now - (this.combatants.get(p.id)?.loadSince ?? 0) < LOAD_GRACE_MS);
    if (slow.length) return `${slow.map((p) => p.name).join(", ")} ${slow.length > 1 ? "are" : "is"} still loading the map`;
    if (this.mode.teams && here.length > 1) for (const t of [0, 1]) if (!here.some((p) => p.team === t)) return `${TEAM_NAMES[t]} team needs a player`;
    return null;
  }

  private startMatch() {
    const s = this.state, mode = this.mode;
    const rng = (this.rng = makeRng((Math.random() * 2 ** 32) >>> 0));
    s.phase = "countdown";
    s.startAt = this.now + COUNTDOWN_MS;
    this.zones = planZones(rng, this.world.map.radius);
    this.zoneClock = 0;
    this.roster.clear();
    this.guns = allowedGuns(s as any);
    this.ladder = gunLadder(s as any);
    this.goal = goalOf(s as any);
    this.litter = [];
    s.teamA = s.teamB = 0;
    s.endAt = s.duration ? s.startAt + s.duration * 60000 * TIME_SCALE : 0;
    if (mode.royale) scatterLoot(s, this.world, rng, mode.lootFill, this.guns);
    else { this.arena = arenaCircle(this.world, s.area, rng); s.loot.clear(); this.restock(); }
    const list = [...this.combatants.values()].filter((c) => c.state.connected);
    const spin = rng.next() * Math.PI * 2;
    // Everyone starts out dead so that spawn points only avoid players who are already placed.
    for (const p of s.players.values()) p.alive = p.inMatch = false;
    list.forEach((c, i) => {
      this.roster.set(c.state.id, { id: c.state.id, name: c.state.name, place: 0, kills: 0, deaths: 0, score: 0, team: c.state.team, damage: 0, survived: 0 });
      if (!mode.royale) { this.enterArena(c, false); return; }
      const [x, y, z] = dropPoint(i, list.length, spin);
      c.spawn(x, y, z, Math.atan2(x, z));
      if (mode.startPistol) {
        const g = this.guns.includes("pistol") ? "pistol" : this.guns[0], w = WEAPONS[g];
        c.inv.slots[0] = { w: g, mag: w.mag };
        c.inv.ammo[w.ammo!] = g === "pistol" ? 30 : w.mag;
        c.publish();
      }
    });
    this.solo = list.length === 1;
    s.alive = list.length;
    this.publishZone();
  }

  private foesOf(c: Combatant) {
    return [...this.combatants.values()].filter((q) => q !== c && q.state.alive && !(this.mode.teams && q.state.team === c.state.team));
  }

  /** Puts a player into the arena, at the start or after an elimination, with what the mode gives them. */
  private enterArena(c: Combatant, back: boolean) {
    const zone = back ? { x: this.state.zone.x, z: this.state.zone.z, r: this.state.zone.r } : this.arena;
    const [x, y, z] = spawnPoint(this.world, zone, this.foesOf(c), this.rng), yaw = Math.atan2(x - this.arena.x, z - this.arena.z);
    c.spawn(x, y, z, yaw, MODE.GROUND, back);
    c.safeUntil = Math.max(this.now, this.state.startAt) + SPAWN_SAFE_MS;
    c.state.safe = true;
    this.equip(c);
    if (back) c.client.send("spawn", { x, y, z, yaw } satisfies SpawnMsg);
  }

  private equip(c: Combatant) {
    const inv = c.inv, give = (slot: 0 | 1, g: GunId) => { inv.slots[slot] = { w: g, mag: WEAPONS[g].mag }; };
    const mode = this.state.mode as GameModeId;
    if (mode === "chamber") inv.slots[0] = { w: "pistol", mag: 1 };
    else {
      for (const k of Object.keys(AMMO)) if (isAmmo(k)) inv.ammo[k] = AMMO[k].max;
      if (mode === "gungame") give(0, this.ladder[Math.min(c.state.score, this.ladder.length - 1)]);
      else if (mode === "sniper") this.guns.forEach((g, i) => i < 2 && give(i as 0 | 1, g));
      else {
        // A different main gun every life, with a sidearm when the host allows pistols.
        const main = this.guns.filter((g) => WEAPONS[g].cls !== "pistol"), side = this.guns.filter((g) => WEAPONS[g].cls === "pistol");
        const pool = main.length ? main : side, fresh = pool.filter((g) => g !== c.lastGun);
        const g = this.pick(fresh.length ? fresh : pool);
        c.lastGun = g;
        give(0, g);
        if (main.length && side.length) give(1, this.pick(side));
      }
    }
    c.invDirty = true;
    c.publish();
  }
  private pick<T>(list: T[]) { return list[Math.floor(this.rng.next() * list.length)]; }

  private restock() {
    const s = this.state, mode = s.mode;
    this.restockAt = this.now + RESTOCK_MS;
    if (mode === "chamber") return;
    const fixed = mode === "gungame" || mode === "sniper";
    stockArena(s, this.world, this.rng, fixed ? 0.25 : this.mode.lootFill * 0.6, fixed ? [] : this.guns, this.arena, !fixed);
  }

  /** Timers of the arena modes: respawns, protection, loot. */
  private runArena(now: number) {
    for (const c of this.combatants.values()) {
      if (c.state.safe && now >= c.safeUntil) c.state.safe = false;
      if (c.state.backAt && now >= c.state.backAt) this.enterArena(c, true);
    }
    while (this.litter.length && this.litter[0][1] <= now) this.state.loot.delete(this.litter.shift()![0]);
    if (this.mode.respawns && now >= this.restockAt) this.restock();
  }

  private ticked = 0;
  private tick() {
    const now = this.now, s = this.state, ms = now - this.ticked;
    this.ticked = now;
    if (s.phase === "countdown" && now >= s.startAt) { s.phase = "playing"; this.started = now; }
    if (s.phase === "playing") {
      for (const c of [...this.combatants.values()]) {
        if (!c.state.alive) continue;
        const fall = fallDamage(c.simulate(this.world, ms));
        c.remember(now);
        if (fall > 0) this.hurt(c, fall, null, "fall", c.move.x, c.move.z);
        if (c.reloadUntil && now >= c.reloadUntil) c.finishReload();
        if (c.healUntil && now >= c.healUntil) {
          c.healUntil = 0;
          c.inv.medkits--;
          c.state.hp = Math.min(MAX_HP, c.state.hp + HEAL_AMOUNT);
          c.invDirty = true;
        }
      }
      if (this.phase === "playing" && !this.mode.royale) this.runArena(now);
      if (this.phase === "playing") this.publishZone();
      if (this.phase === "playing" && ((s.endAt && now >= s.endAt) || now - this.started > LONGEST_MATCH_MS)) this.finish("time");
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
        const ack: AckMsg = { q: c.lastSeq, x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz, g: m.grounded, m: m.mode, c: m.stance, v: m.vault, k: m.cool };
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
    const mode = this.mode, scale = mode.zoneTime * TIME_SCALE;
    const elapsed = s.phase === "playing" ? (now - this.started) / 1000 : 0;
    const z = mode.royale ? zoneAt(this.zones, elapsed, scale)
      : arenaZone(this.arena, s.mode === "survival" && s.shrink, elapsed, TIME_SCALE, (s.duration || 8) * 60, ARENA_DPS);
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
    for (const c of out) if (this.phase === "playing") this.hurt(c, z.dps, null, "zone", z.x, z.z);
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
    // Shooting ends spawn protection.
    if (c.state.safe) { c.state.safe = false; c.safeUntil = 0; }
    if (w.ammo && slot) { slot.mag--; c.invDirty = true; }

    const world = this.world, t = Math.max(now - MAX_REWIND_MS, Math.min(now, m.t));
    const o = shotOrigin(c.move, m.yaw);
    const aiming = !!(c.buttons & BTN.AIM);
    const spread = spreadFor(w, aiming, Math.hypot(c.move.vx, c.move.vz), c.move.stance, !c.move.grounded);
    const targets = this.foesOf(c).map((q) => ({ q, pose: q.poseAt(t) }));
    const ends: number[] = [], kinds: number[] = [];
    const sum = new Map<Combatant, { body: number; head: number; at: [number, number, number] }>();
    for (const [dx, dy, dz] of pelletDirs(w, m.s, [d[0] / len, d[1] / len, d[2] / len], spread)) {
      let best = world.raycast(o[0], o[1], o[2], dx, dy, dz, w.range);
      let kind = best < w.range ? 1 : 0, hit: Combatant | null = null, head = false;
      for (const { q, pose } of targets) {
        const h = world.hitPlayer(pose, o[0], o[1], o[2], dx, dy, dz);
        if (h && h.t < best) { best = h.t; hit = q; head = h.head; kind = 2; }
      }
      const at: [number, number, number] = [o[0] + dx * best, o[1] + dy * best, o[2] + dz * best];
      ends.push(...at.map((v) => Math.round(v * 100) / 100));
      kinds.push(kind);
      if (hit) {
        const e = sum.get(hit) ?? { body: 0, head: 0, at };
        const dmg = this.state.mode === "chamber" ? (w.ammo ? MAX_HP * 3 : CHAMBER_MELEE) : damageAt(w, best) * (head ? w.headMult : 1);
        if (head) e.head += dmg; else e.body += dmg;
        sum.set(hit, e);
      }
    }
    const shot: ShotMsg = { id: c.state.id, w: w.id, o, e: ends, k: kinds };
    this.broadcast("shot", shot, { except: c.client });
    for (const [q, e] of sum) {
      if (!q.state.alive || this.phase !== "playing") continue;
      const dealt = this.hurt(q, e.body, c, w.id, c.move.x, c.move.z, e.head);
      if (dealt) c.client.send("hit", { dmg: dealt, head: e.head > 0, killed: !q.state.alive, x: e.at[0], y: e.at[1], z: e.at[2] });
    }
    // Out of bullets with none in reserve: put up the fists.
    if (this.state.mode === "chamber" && c.inv.active === 0 && c.inv.slots[0]?.mag === 0) { c.inv.active = 1; c.nextFire = now + 250; c.invDirty = true; }
  }

  private hurt(c: Combatant, amount: number, by: Combatant | null, src: KillMsg["weapon"], fx: number, fz: number, head = 0) {
    const s = c.state;
    if (by && s.safe) return 0;
    if (by) amount = soak(s, amount, head); else amount += head;
    const dealt = Math.min(s.hp, Math.max(1, Math.round(amount)));
    s.hp -= dealt;
    if (by) { by.damage += dealt; if (c.healUntil) { c.healUntil = 0; c.invDirty = true; } }
    c.client.send("damage", { dmg: dealt, x: fx, z: fz, src: src === "zone" || src === "fall" ? src : "gun" });
    if (s.hp <= 0) this.eliminate(c, by, src, head > 0);
    return dealt;
  }

  private eliminate(c: Combatant, by: Combatant | null, weapon: KillMsg["weapon"], head: boolean) {
    const s = this.state, mode = this.mode;
    if (!c.state.alive) return;
    c.state.alive = false;
    c.state.hp = 0;
    c.state.safe = false;
    c.state.deaths++;
    c.cancelActions();
    const back = mode.respawns && weapon !== "left" ? s.respawn * 1000 : 0;
    const place = mode.respawns ? 0 : s.alive;
    if (by) this.reward(by);
    if (back) c.state.backAt = this.now + back;
    if (place) this.settle(c, place);
    // Returning players stay in the count.
    if (!back) s.alive--;
    if (mode.royale || s.mode === "survival") spillInventory(s, this.world, c);
    else if (s.mode === "ffa" || s.mode === "killrace" || s.mode === "tdm") {
      const g = c.inv.slots[c.inv.active] ?? c.inv.slots[0];
      if (g && isWeapon(g.w)) this.litter.push([dropLoot(s, this.world, g.w, Math.max(g.mag, 1), c.move.x, c.move.y, c.move.z), this.now + DROPPED_MS]);
    }
    this.broadcast("kill", {
      killer: by?.state.name ?? "", killerId: by?.state.id ?? "", victim: c.state.name, victimId: c.state.id, weapon, head, place, back,
    } satisfies KillMsg);
    if (!mode.respawns) { if (s.alive <= (this.solo ? 0 : 1)) this.finish("last"); return; }
    if (this.goal && by && (mode.teams ? Math.max(s.teamA, s.teamB) : by.state.score) >= this.goal) this.finish("score");
  }

  /** What an elimination is worth in this mode. */
  private reward(by: Combatant) {
    const s = this.state, p = by.state;
    p.kills++;
    p.score++;
    if (this.mode.teams) { if (p.team) s.teamB++; else s.teamA++; }
    if (!p.alive) return;
    if (s.mode === "gungame" && p.score < this.ladder.length) {
      by.cancelActions();
      const g = this.ladder[p.score];
      by.inv.slots[0] = { w: g, mag: WEAPONS[g].mag };
      by.inv.active = 0;
      by.nextFire = this.now + 250;
      by.invDirty = true;
      by.publish();
    } else if (s.mode === "chamber") {
      by.inv.slots[0]!.mag++;
      by.inv.active = 0;
      by.nextFire = Math.max(by.nextFire, this.now + 250);
      by.invDirty = true;
    }
  }

  /** Someone left for good: a match needs an opponent. */
  private checkOpponents() {
    if (this.solo || !this.mode.respawns || (this.phase !== "playing" && this.phase !== "countdown")) return;
    const here = [...this.combatants.values()].filter((c) => c.state.inMatch);
    if (new Set(here.map((c) => (this.mode.teams ? c.state.team : c.state.id))).size < 2) this.finish("left");
  }

  /** Copies the running totals into the row that ends up on the scoreboard. */
  private record(c: Combatant) {
    const r = this.roster.get(c.state.id);
    if (!r) return null;
    r.kills = c.state.kills; r.deaths = c.state.deaths; r.score = c.state.score; r.damage = c.damage;
    return r;
  }
  private settle(c: Combatant, place: number) {
    const r = this.record(c);
    if (!r) return;
    r.place = place;
    r.survived = Math.max(0, this.now - this.state.startAt);
  }

  private finish(why: ResultMsg["why"]) {
    const s = this.state, mode = this.mode;
    for (const c of this.combatants.values()) { const r = this.record(c); if (r && !r.place) r.survived = Math.max(0, this.now - s.startAt); }
    const rows = [...this.roster.values()];
    let win: ResultRow | undefined, team = -1;
    if (!mode.respawns) {
      // Last one standing. When the timer ends it, survivors are ranked by kills.
      const left = rows.filter((r) => !r.place).sort(byRank);
      left.forEach((r, i) => { r.place = i + 1; });
      rows.sort((a, b) => a.place - b.place);
      if (left.length === 1 || (left.length > 1 && byRank(left[0], left[1]) !== 0)) win = left[0];
    } else {
      rows.sort((a, b) => (mode.teams ? this.teamScore(b.team) - this.teamScore(a.team) || a.team - b.team : 0) || byRank(a, b));
      rows.forEach((r, i) => { r.place = i + 1; });
      const present = rows.filter((r) => this.combatants.has(r.id));
      if (mode.teams) team = why === "left" ? (present[0]?.team ?? -1) : s.teamA === s.teamB ? -1 : s.teamA > s.teamB ? 0 : 1;
      else if (why === "left") win = present[0];
      else if (rows[0]?.score && (!rows[1] || byRank(rows[0], rows[1]) !== 0)) win = rows[0];
    }
    s.phase = "ended";
    this.endedAt = this.now;
    for (const p of s.players.values()) p.backAt = 0;
    const result: ResultMsg = {
      mode: mode.id, winner: team >= 0 ? TEAM_NAMES[team] : win?.name ?? "", winnerId: win?.id ?? "", team, teamScores: [s.teamA, s.teamB], why, goal: this.goal,
      duration: Math.max(0, this.now - s.startAt), rows,
    };
    this.broadcast("result", result);
  }
  private teamScore(t: number) { return t ? this.state.teamB : this.state.teamA; }

  private toLobby() {
    const s = this.state;
    s.phase = "lobby";
    s.alive = 0;
    s.endAt = 0;
    s.loot.clear();
    for (const p of s.players.values()) { p.inMatch = false; p.alive = false; p.ready = false; p.hp = MAX_HP; p.armor = p.helmet = 0; p.weapon = "fists"; p.flags = 0; p.backAt = 0; p.safe = false; }
  }
}
