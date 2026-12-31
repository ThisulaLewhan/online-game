import { Room, ServerError, type Client } from "@colyseus/core";
import {
  ALONE_MS, ROOM_KEEP_MS, ARMOR_VALUE, LOOKS, goodLook, SNIPER_DROPPED_MS, SNIPER_ROUNDS, LEAVE_MOVED, REJOIN_MS, AMMO, BLEED_PER_S, BOOMS, BTN, CAN_FUEL, CAN_HP, COUNTDOWN_MS, DOOR, DOOR_HP, DOWN_HP, DROPPED_MS, HEAL_AMOUNT, HEAL_MS, HARM, HOLD_RADIUS, HOLD_WORTH, LEAVE_KICKED, LOADOUT_MS, LOAD_GRACE_MS, LOBBY_RECONNECT_S, LONGEST_MATCH_MS, MATCH_RECONNECT_S, MAX_HP,
  MAX_PLAYERS, MAX_REWIND_MS, MODE, MODES, PATCH_MS, READY_MS, REFUEL_MS, RESTOCK_MS, REVIVE_HP, REVIVE_MS, REVIVE_RANGE, RIDE_RANGE, SERVER_ERR, SMOKE_GROW_MS, SMOKE_MS, SMOKE_R, SPAWN_SAFE_MS, STEP_DT, SUNK, THROWS, maxBots, teamName, TICK_HZ, WEAPONS, ZONE_STAGES, allowedGuns, blastAt, byRank, canReach, canUseDoor, cleanLoadout, cleanNickname, damageAt, driveSpeed, exposure, heightOf, nadeStep, throwFrom, zonePace,
  ALARM_MS, RECALL_GLOW_MS, RECALL_HEIGHT, RECALL_RING, atButton, nextBack, hasRecall, recallTowers, towerBoxes, CRATE, STAB_MS, SLASH_MS, slashDamage, inKnifeReach, sirenOn, STAB_REACH, Z_HP, FLARE_BURN_MS, FLARE_RISE_MS, MIDNIGHT, DROP_FALL_MS, DROP_LEAD_MS, DROWN_DPS, EMOTES, ZONE_REVEAL, crateBox, dropSeconds, planDrops, flightAt, heatNow, heatUp, nextTeam, planFlight, seatTeam, sideOf, isCoop, teamGap, fallDamage, goalOf, hasNight, hasZombies, packBody, Z_HEAR, hitLamp, hitZombie, sees, lampsOf, dayOf, DARK, PALE, SUNRISE, type Lamp, getWorld, mapKey, LADDER, RESPAWN_S, mayDrop, rulesOf, isAmmo, isWeapon, makeRng, mergeSettings, pelletDirs, planZones, shotOrigin, spreadFor, zoneAt,
  BOARD_MS, START_POINTS, WAVE_SLASH, WIND_MS, hasPerk, isWaves, PERKS, type AckMsg, type BoomKind, type BoomMsg, type DropWhat, type FireMsg, type KillCause, type Nade, type NadeMsg, type HandMsg, type KnifeMsg, type Rng, type SpitMsg, SPIT_R, type ThrowMsg, type UseMsg, type GameModeId, type GunId, type KillMsg, type MapId, type MapSize, type MatchSettings, type Phase, type ResultMsg, type ResultRow, type ShotMsg, type SpawnMsg, type World, type ZoneCircle,
} from "@dropzone/shared";
import { DropState, FlareState, PlayerState, HoldState, RoomState, TowerState, SmokeState, WaveState, ZoneState } from "../schemas/state";
import { spawnPoint } from "../systems/arena";
import { dropItem, dropLoot, dropSpot, fillDrop, fillFlareDrop, fillNightDrop, gather, layPrize, leaveRounds, scatterLoot, spillInventory, stockArena, stockHouses, strewStones, takeLoot } from "../systems/loot";
import { Combatant, soak } from "../systems/player";
import { Garage, nearVehicle, type Vehicle } from "../systems/vehicles";
import { Waves } from "../systems/waves";
import { Zombies, type Cloud, type Zombie } from "../systems/zombies";
import { claimCode, releaseCode } from "../utils/codes";
// Only the types: the file itself is loaded by the first room that asks for bots.
import type { Crew } from "../bots/crew";

/** Only for automated tests: compresses zone timing. */
const TIME_SCALE = Number(process.env.DROPZONE_TIME_SCALE) || 1;
/** Only for automated tests: compresses how long a match waits for players who left. */
const WAIT_SCALE = Number(process.env.DROPZONE_WAIT_SCALE) || 1;
/** Only for automated tests: lets a client place itself and hand itself things. */
const TESTING = process.env.DROPZONE_TEST === "1";
const ENDED_MS = 3500;
/** Speed at which a vehicle starts to hurt people, and to hurt itself. */
const RUN_OVER = 5, CRASH = 5.5;
/** Below this share of its health a vehicle burns until it blows up. */
const BURN = 0.16;

/** In the arenas health returns this long after the last hit. */
const MEND_AFTER_MS = 6000;

const goodSeat = (v: unknown): v is string => typeof v === "string" && /^[\w-]{16,64}$/.test(v);

export class BattleRoom extends Room<{ state: RoomState }> {
  private combatants = new Map<string, Combatant>();
  private roster = new Map<string, ResultRow>();
  private zones: ZoneCircle[] = [];
  private zoneClock = 0;
  /** seconds on the zone's clock at which the next air drops come, the crates still falling, and whether a ghillie suit has come yet */
  private dropsAt: number[] = []; private falling: string[] = []; private suited = false; private dropId = 0; private midnight = false;
  /** crates that are not among the planned ones, by what brought them, and what the one of the night still holds */
  private extra = new Map<string, "night" | "flare">(); private hoard: { id: string; loot: string[] } | null = null; private spent = false;
  /** what air drops have brought: nobody picks that up by walking over it */
  private crated = new Set<string>();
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
  /** this match's own doors and vehicles, laid over the shared map */
  private room: World | null = null;
  private garage!: Garage;
  private doorHp = new Map<number, number>();
  private canHp = new Map<string, number>();
  private nades: (Nade & { id: number; k: ThrowMsg["k"]; by: Combatant; at: number; owed: number })[] = [];
  /** blasts that are about to happen: fuel cans and wrecks set off by something else */
  private due: { at: number; k: BoomKind; x: number; y: number; z: number; by: Combatant | null; v?: Vehicle }[] = [];
  private nadeId = 0;
  /** the lamps of this map, and the dead, in matches that have them */
  private lamps: Lamp[] = []; private dead: Zombies | null = null; private told = 0; private rumble = 0;
  /** zombie waves, in the mode that is about them */
  private waves: Waves | null = null;
  private gatherAt = 0;
  /** milliseconds the current holders have not been paid for yet */
  private holdFor = 0;
  /** the bots of this room, or null as long as the host wants none */
  private crewOfBots: Crew | null = null; private hiring = false; private gone = false; private botId = 0;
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
    s.hold = new HoldState();
    s.wave = new WaveState();
    s.code = this.roomId;
    this.state = s;
    this.applySettings(options ?? {});
    this.patchRate = PATCH_MS;
    this.setSimulationInterval(() => this.tick(), 1000 / TICK_HZ);
    this.registerMessages();
  }

  private get now() { return performance.now() - this.opened; }
  private get phase() { return this.state.phase as Phase; }
  private get world(): World { return this.room ?? getWorld(this.state.map as MapId, this.state.size as MapSize); }
  private get mode() { return rulesOf(this.state); }
  private isHost(c: Client) { return c.sessionId === this.state.hostId; }

  onAuth(_client?: Client, options?: { seat?: unknown }) {
    if (this.seatOf(options?.seat)) return true;
    // While a match runs, whoever comes in waits in the lobby for the next one.
    if (this.people >= MAX_PLAYERS) throw new ServerError(SERVER_ERR.FULL, "FULL");
    return true;
  }

  onJoin(client: Client, options: { nickname?: string; woman?: unknown; look?: unknown; kit?: unknown; seat?: unknown; old?: unknown }) {
    this.roomEmpty = 0; this.autoDispose = false;
    // Whoever comes back to the lobby takes the place that was still held for them, instead of standing there twice.
    if (goodSeat(options?.old)) for (const c of [...this.combatants.values()]) if (c.seat === options.old && !c.state.inMatch && !c.state.connected) { this.forget(c); c.letGo?.(); }
    // Checked again: several people can pass onAuth before the first of them lands here.
    this.onAuth(client, options);
    const mine = this.seatOf(options?.seat);
    if (mine) { this.comeBack(mine, client); return; }
    // Bots make room for people.
    if (!this.roomy && this.state.players.size >= MAX_PLAYERS) this.dismiss();
    const p = new PlayerState();
    p.id = client.sessionId;
    p.name = this.uniqueName(cleanNickname(options?.nickname) || "Recruit");
    p.woman = options?.woman === true;
    p.slot = this.freeSlot();
    p.look = goodLook(options?.look) ? options.look : p.slot % LOOKS;
    p.team = this.openTeam();
    this.state.players.set(client.sessionId, p);
    this.combatants.set(client.sessionId, new Combatant(client, p));
    const c = this.combatants.get(client.sessionId)!;
    c.loadSince = this.now;
    c.kit = cleanLoadout(options?.kit) ?? c.kit;
    if (goodSeat(options?.seat)) c.seat = options.seat;
    if (!this.state.hostId) this.state.hostId = client.sessionId;
    this.staff();
  }

  onDrop(client: Client) {
    const p = this.state.players.get(client.sessionId);
    if (!p) return;
    p.connected = false;
    p.ready = false;
    this.passHost(client.sessionId);
    this.hasten();
    const wait = this.allowReconnection(client, this.phase === "lobby" ? LOBBY_RECONNECT_S : MATCH_RECONNECT_S), c = this.combatants.get(client.sessionId);
    if (c) c.letGo = () => wait.reject(false);
  }

  onReconnect(client: Client) {
    const c = this.combatants.get(client.sessionId);
    // They came back another way in the meantime.
    if (!c) { client.leave(LEAVE_MOVED, "MOVED"); return; }
    c.client = client; c.letGo = null;
    c.state.connected = true;
    c.resetSeq();
    c.invDirty = true;
    if (this.phase !== "lobby") for (const q of this.combatants.values()) if (q.mark && q !== c && this.friends(c, q)) client.send("mark", [q.state.id, ...q.mark]);
    if (!this.state.players.get(this.state.hostId)?.connected) this.state.hostId = client.sessionId;
  }

  onLeave(client: Client) {
    const c = this.combatants.get(client.sessionId);
    if (!c) return;
    if (!this.live || !c.state.inMatch || this.shut) this.forget(c);
    else if (c.away) { c.state.out = c.state.connected = false; c.letGo = null; this.passHost(c.state.id); }
    else this.stepOut(c);
  }

  private get live() { return this.phase === "playing" || this.phase === "countdown"; }
  /** From when on nobody who left a royale gets back into it. */
  private get shutAt() { return this.state.startAt + REJOIN_MS * WAIT_SCALE; }
  private get shut() { return this.mode.royale && this.now >= this.shutAt; }
  /** The player of the running match who owns this seat. */
  private seatOf(seat: unknown) {
    if (!this.live || !goodSeat(seat)) return null;
    for (const c of this.combatants.values()) if (c.seat === seat && c.state.inMatch) return c;
    return null;
  }
  /** Milliseconds the owner of a seat has left to come back, 0 until the match ends, null when there is nothing to come back to. */
  wayBack(seat: unknown) { return this.seatOf(seat) ? (this.mode.royale ? Math.max(1000, Math.round(this.shutAt - this.now)) : 0) : null; }

  /** Someone left a match they may return to, for the lobby or altogether. In a royale their character stays behind, everywhere else it is taken out until they are back. */
  private stepOut(c: Combatant, toLobby = false) {
    c.away = true; c.letGo = null; c.state.connected = c.state.out = toLobby; c.buttons = 0; this.unlead(c);
    c.resetSeq(); c.cancelActions();
    if (!toLobby) this.passHost(c.state.id);
    if (!this.mode.royale) {
      if (c.state.alive) this.eliminate(c, c.downBy, "left", false);
      else if (c.state.backAt) { c.state.backAt = 0; this.state.alive--; }
    }
    this.hasten();
  }
  /** From the match into the lobby of the same room. Later than a royale takes anybody back, that is final. */
  private goOut(c: Combatant) {
    if (!this.live || !c.state.inMatch || c.away) return;
    if (!this.shut) { this.stepOut(c, true); return; }
    this.drop(c);
  }
  /** Out of this match for good, but still in the room. */
  private drop(c: Combatant) {
    if (c.state.alive) this.eliminate(c, c.downBy, "left", false);
    this.record(c);
    c.away = c.state.out = c.state.inMatch = false;
  }
  /** And back in again. */
  private goIn(c: Combatant) {
    if (!this.live || !c.away || !c.state.out) return;
    c.away = c.state.out = false;
    c.resetSeq(); c.invDirty = true;
    this.reenter(c);
  }
  private reenter(c: Combatant) {
    if (this.mode.royale) return;
    const r = this.roster.get(c.state.id); if (r) r.place = 0;
    this.state.alive++; this.enterArena(c, true);
  }
  /** Whoever is in the running match right now, or about to be connected to it again. */
  private get inside() { return [...this.combatants.values()].filter((c) => c.state.inMatch && !c.away && c.state.connected); }

  /** Whether anybody in there is a person. */
  private get attended() { return this.inside.some((c) => !c.state.bot); }

  /** The same player over a new connection: everything they had goes on under their new id. */
  private comeBack(c: Combatant, client: Client) {
    const s = this.state, was = c.state, from = was.id, id = client.sessionId, old = c.client, p = new PlayerState(), out = c.away;
    this.stopBusy(c);
    for (const q of this.combatants.values()) if (q.busy?.k === "revive" && q.busy.id === from) this.stopBusy(q);
    for (const k of Object.keys(was.toJSON()) as (keyof PlayerState)[]) (p as any)[k] = was[k];
    p.id = id; p.connected = true; p.out = false;
    for (const q of s.players.values()) if (q.lead === from) q.lead = id;
    if (p.lead === from) p.lead = id;
    this.combatants.delete(from); s.players.delete(from);
    c.state = p; c.client = client; c.away = false; c.mark = null; c.loadSince = this.now;
    c.resetSeq(); c.invDirty = true;
    this.combatants.set(id, c); s.players.set(id, p);
    const row = this.roster.get(from);
    if (row) { this.roster.delete(from); row.id = id; this.roster.set(id, row); }
    if (p.ride) this.garage.of(c)?.setSeat(p.seat, id);
    if (s.hostId === from || !s.players.get(s.hostId)?.connected) s.hostId = id;
    if (c.letGo) { c.letGo(); c.letGo = null; } else if (was.connected) old.leave(LEAVE_MOVED, "MOVED");
    if (out) this.reenter(c);
    for (const q of this.combatants.values()) if (q.mark && q !== c && this.friends(c, q)) client.send("mark", [q.state.id, ...q.mark]);
    this.autoDispose = false;
  }
  /** Gone for good. */
  private forget(c: Combatant) {
    const id = c.state.id;
    this.unlead(c);
    if (c.state.alive && this.live) this.eliminate(c, c.downBy, "left", false);
    this.record(c);
    this.combatants.delete(id);
    this.state.players.delete(id);
    this.passHost(id);
    this.hasten();
    if (!c.state.bot) this.staff();
  }

  onDispose() { this.gone = true; this.crewOfBots?.close(); releaseCode(this.roomId); }

  /** Everybody here who is not a bot. */
  get people() { let n = 0; for (const p of this.state.players.values()) if (!p.bot) n++; return n; }
  private get robots() { return [...this.combatants.values()].filter((c) => c.state.bot); }
  /** Whether bots come on top of a full room of people, instead of filling it up. */
  private get roomy() { return maxBots(this.settings) >= MAX_PLAYERS; }
  private freeSlot() { const used = new Set([...this.state.players.values()].map((q) => q.slot)); let i = 0; while (used.has(i)) i++; return i; }
  /** Sends one bot away, the last that came. */
  private dismiss() { const c = this.robots.at(-1); if (c) this.forget(c); }
  /**
   * Brings the bots in line with what the host wants, while the room is in the lobby. Without any, nothing of them is loaded, kept or run.
   */
  private staff() {
    if (this.gone || this.phase !== "lobby") return;
    const want = this.roomy ? this.state.bots : Math.min(this.state.bots, MAX_PLAYERS - this.people);
    while (this.robots.length > Math.max(0, want)) this.dismiss();
    if (want <= 0) { this.crewOfBots?.close(); this.crewOfBots = null; return; }
    if (!this.crewOfBots) { void this.hire(); return; }
    this.crewOfBots.prepare();
    while (this.robots.length < want) this.addBot();
    this.seatBots();
  }
  private async hire() {
    if (this.hiring) return;
    this.hiring = true;
    try {
      const { Crew } = await import("../bots/crew");
      if (this.gone) return;
      this.crewOfBots = new Crew({
        state: this.state, now: () => this.now, world: () => this.world, mode: () => this.mode, all: () => this.combatants.values(), clouds: () => this.clouds(),
        fire: (c, m) => this.fire(c, m), toss: (c, m) => this.throwNade(c, m), use: (c, m) => this.use(c, m), swap: (c, slot) => this.swap(c, slot), trade: (c, id, slot) => this.trade(c, id, slot), heal: (c) => this.startHeal(c),
        jump: (c) => this.jump(c), lamp: (c, on) => { c.state.lamp = on; }, zombies: () => this.dead?.all ?? [], lamps: () => this.lamps, fallen: (c) => this.fallen(c), vehicles: () => this.garage.all.values(), crated: this.crated,
      });
    } catch (e) { console.error("bots could not be loaded", e); return; } finally { this.hiring = false; }
    this.staff();
  }
  private addBot() {
    const p = new PlayerState(), id = `bot${++this.botId}`, crew = this.crewOfBots!;
    Object.assign(p, { id, bot: true, ready: true, loaded: true, name: this.uniqueName(crew.name(new Set([...this.state.players.values()].map((q) => q.name)))), ...crew.looks() });
    p.slot = this.freeSlot();
    p.team = this.openTeam();
    // Nobody is at the other end, so whatever is sent to a bot goes nowhere.
    const c = new Combatant({ sessionId: id, send() {}, sendBytes() {}, leave() {} } as unknown as Client, p);
    this.state.players.set(id, p); this.combatants.set(id, c); crew.arm(c);
  }
  /** People choose their teams, and bots fill up what that leaves uneven. */
  private seatBots() {
    const n = Array.from({ length: this.mode.sides }, () => 0), bots = this.robots;
    if (!bots.length) return;
    for (const p of this.state.players.values()) if (!p.bot) n[p.team]++;
    for (const c of bots) { const t = seatTeam(this.mode, n); n[t]++; if (c.state.team !== t) c.state.team = t; }
  }

  private passHost(from: string) {
    if (this.state.hostId !== from) return;
    const next = [...this.state.players.values()].find((p) => p.id !== from && p.connected && !p.bot);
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
    const { map, size, mode, duration, target, squad, zombies, recall, bots, skill } = this.state;
    return { map: map as MapId, size: size as MapSize, mode: mode as GameModeId, duration, target, squad, zombies, recall, bots, skill };
  }
  private applySettings(raw: unknown) {
    const next = mergeSettings(this.settings, raw);
    if (next.map !== this.state.map || next.size !== this.state.size) for (const c of this.combatants.values()) { c.state.loaded = c.state.bot; c.loadSince = this.now; }
    for (const k of Object.keys(next) as (keyof MatchSettings)[]) if (this.state[k] !== next[k]) (this.state as any)[k] = next[k];
    this.arrange();
    this.staff();
  }
  private openTeam() {
    const n = Array.from({ length: this.mode.sides }, () => 0);
    for (const p of this.state.players.values()) n[p.team]++;
    return seatTeam(this.mode, n);
  }
  /** Moves whoever the current mode has no place for: into a team that exists, and out of one that is over full. */
  private arrange() {
    const { sides, crew } = this.mode, n = Array.from({ length: sides }, () => 0), out: PlayerState[] = [];
    for (const p of this.state.players.values()) if (p.bot) continue; else if (p.team < sides && (!crew || n[p.team] < crew)) n[p.team]++; else out.push(p);
    for (const p of out) { p.team = seatTeam(this.mode, n); n[p.team]++; }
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
    this.onMessage("loaded", (client, key: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p && key === mapKey(this.state.map as MapId, this.state.size as MapSize)) p.loaded = true;
    });
    // Whoever stands in the lobby can change, also while a match goes on without them or has just ended.
    const dresses = (p: PlayerState) => this.phase === "lobby" || this.phase === "ended" || !p.inMatch || p.out;
    this.onMessage("woman", (client, v: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p && dresses(p) && typeof v === "boolean") p.woman = v;
    });
    this.onMessage("look", (client, v: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p && dresses(p) && goodLook(v)) p.look = v;
    });
    // Weapons for the modes that let players choose: worn at once before the start, from the next life on after it.
    this.onMessage("kit", (client, m: unknown) => {
      const c = this.combatants.get(client.sessionId), kit = cleanLoadout(m);
      if (!c || !kit) return;
      c.kit = kit;
      if (this.phase === "countdown" && this.mode.loadout && c.state.alive) this.equip(c);
    });
    this.onMessage("kitReady", (client) => {
      const p = this.state.players.get(client.sessionId);
      if (!p?.inMatch || this.phase !== "countdown" || !this.mode.loadout) return;
      p.ready = true; this.hasten();
    });
    this.onMessage("team", (client, t: number) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || this.phase !== "lobby" || !Number.isInteger(t) || t < 0 || t >= this.mode.sides || t === p.team) return;
      if (this.mode.crew && [...this.state.players.values()].filter((q) => q.team === t && !q.bot).length >= this.mode.crew) { client.send("notice", "That team is full"); return; }
      p.team = t;
      this.seatBots();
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
      if (c.state.bot) { this.forget(c); this.applySettings({ bots: this.robots.length }); return; }
      if (c.state.connected) c.client.leave(LEAVE_KICKED, "KICKED");
      // A dropped player holds a seat until the timeout; free it now.
      this.combatants.delete(id);
      this.state.players.delete(id);
      this.staff();
    });

    this.onMessage("out", (client) => { const c = this.combatants.get(client.sessionId); if (c) this.goOut(c); });
    this.onMessage("in", (client) => { const c = this.combatants.get(client.sessionId); if (c) this.goIn(c); });
    // A match that everybody has left does not have to be waited for.
    this.onMessage("endMatch", (client) => { if (this.isHost(client) && this.live && !this.attended) this.abandon(); });
    // One of a team does the jumping for all of them. Each of the others can still decide to go alone.
    this.onMessage("lead", (client, on: unknown) => {
      const c = this.combatants.get(client.sessionId);
      if (!c?.state.alive || !this.live || !this.mode.royale || !this.mode.teams || c.move.mode !== MODE.PLANE) return;
      if (on !== true) { if (c.state.lead === c.state.id) this.unlead(c); else c.state.lead = ""; return; }
      const crew = this.crew(c).filter((q) => q.move.mode === MODE.PLANE);
      if (!crew.length || c.state.lead === c.state.id) return;
      c.state.lead = c.state.id;
      for (const q of crew) q.state.lead = c.state.id;
    });

    this.onMessage("input", playing((c, m) => c.enqueue(m)));
    /** Everything a knocked player cannot do. */
    const upright = (fn: (c: Combatant, m: any) => void) => playing((c, m) => { if (!c.move.down) fn(c, m); });
    this.onMessage("jump", playing((c) => { if (c.state.tow) this.untow(c); else { if (c.state.lead !== c.state.id) c.state.lead = ""; this.jump(c); } }));
    this.onMessage("fire", upright((c, m) => this.fire(c, m)));
    this.onMessage("reload", upright((c, m) => {
      if (this.drives(c) || c.move.swim) return;
      // The page thinks the gun is empty, but some of its shots never counted here. It gets the right number instead.
      if ((m as { empty?: unknown } | undefined)?.empty === true && (c.inv.slots[c.inv.active]?.mag ?? 0) > 0) { c.invDirty = true; return; }
      c.startReload(this.now);
    }));
    this.onMessage("switch", upright((c, slot) => this.swap(c, slot)));
    this.onMessage("heal", upright((c) => this.startHeal(c)));
    this.onMessage("pickup", upright((c, id) => {
      const l = typeof id === "string" ? this.state.loot.get(id) : undefined;
      if (c.state.ride) return;
      // The same test the client makes, with a little room for the delay between them.
      if (l && !canReach(this.world, c.move, l, 0.7)) { c.client.send("picked", { why: "Out of reach" }); return; }
      const had = c.inv.slots[c.inv.active]?.w;
      c.client.send("picked", takeLoot(this.state, this.world, c, String(id)));
      if (c.inv.slots[c.inv.active]?.w !== had) c.publish();
    }));
    this.onMessage("drop", upright((c, what: DropWhat) => {
      if (c.state.ride || typeof what !== "string" || !mayDrop(this.state.mode, what) || !dropItem(this.state, this.world, c, what) || this.mode.royale) return;
      // Everyone comes back with a full kit in an arena, so what they leave behind is cleared away.
      const id = [...this.state.loot.keys()].at(-1); if (id) this.litter.push([id, this.now + (this.state.mode === "sniper" ? SNIPER_DROPPED_MS : DROPPED_MS)]);
    }));
    // Only where it gets dark. Everyone sees it, so it gives its owner away.
    this.onMessage("lamp", playing((c, on: unknown) => { if (typeof on === "boolean") c.state.lamp = on && hasNight(this.settings); }));
    this.onMessage("flare", upright((c) => this.fireFlare(c)));
    // Everybody sees what somebody holds and when they are about to throw it.
    this.onMessage("hand", upright((c, m: HandMsg) => { const k = Array.isArray(m) ? m[0] : ""; c.state.held = typeof k === "string" && k && c.has(k) ? k : ""; c.state.cook = !!c.state.held && c.state.held !== "flare" && m[1] === true; c.publish(); }));
    this.onMessage("throw", upright((c, m) => this.throwNade(c, m)));
    // Marks go to team mates only, so nothing about them is in the shared state.
    this.onMessage("mark", (client, m: unknown) => {
      const c = this.combatants.get(client.sessionId);
      if (!c?.state.inMatch || !this.mode.teams || this.now < c.nextMark || (this.phase !== "playing" && this.phase !== "countdown")) return;
      const at = Array.isArray(m) && m.length === 2 && m.every(Number.isFinite) && Math.max(Math.abs(m[0]), Math.abs(m[1])) <= this.world.map.radius ? [Math.round(m[0] * 10) / 10, Math.round(m[1] * 10) / 10] as [number, number] : null;
      if (m !== null && !at) return;
      c.nextMark = this.now + 150; c.mark = at;
      for (const q of this.combatants.values()) if (q !== c && this.friends(c, q)) q.client.send("mark", [c.state.id, ...(at ?? [])]);
    });
    this.onMessage("use", playing((c, m) => this.use(c, m)));
    // The winners' stage: shown right after a match, while the room is on its way back to the lobby.
    this.onMessage("emote", (client, k: unknown) => {
      const c = this.combatants.get(client.sessionId);
      if (!c || (this.phase !== "ended" && this.phase !== "lobby") || !Number.isInteger(k) || !EMOTES[k as number] || this.now < c.nextEmote) return;
      c.nextEmote = this.now + 400;
      this.broadcast("emote", [client.sessionId, k], { except: client });
    });
    if (TESTING) this.onMessage("test", playing((c, m) => {
      if (m.at) { const [x, y, z] = m.at; if (c.state.ride) this.garage.leave(c); Object.assign(c.move, { x, y, z, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, climb: false, swim: false, vault: 0 }); if (m.air !== undefined) c.move.air = m.air; c.remember(this.now); }
      if (m.inv) Object.assign(c.inv, m.inv);
      if (m.state) Object.assign(c.state, m.state);
      if (Array.isArray(m.points)) m.points.forEach((n: number, t: number) => { this.state.scores[t] = n; });
      if (m.moveHold) this.moveHold();
      if (m.crate) this.sendDrop(this.now, m.crate === "night" ? "night" : undefined);
      if (m.loot) dropLoot(this.state, this.world, m.loot[0], m.loot[1], m.loot[2], m.loot[3], m.loot[4]);
      if (m.car) this.garage.add(m.car[0], m.car[1], m.car[2], m.car[3], m.car[4] ?? 0, m.car[5] ?? 80);
      // Moves the clock of the match, to see another time of day.
      if (m.share !== undefined) this.state.startAt = this.now - m.share * this.state.duration * 60000;
      if (m.zombies) for (let i = 0; i < m.zombies[2]; i++) this.dead?.rise(m.zombies[0] + Math.cos(i * 2.4) * (0.5 + i * 0.18), m.zombies[1] + Math.sin(i * 2.4) * (0.5 + i * 0.18), this.now, undefined, true, m.zombies[3] ?? 0);
      if (m.points !== undefined && !Array.isArray(m.points)) c.state.points = m.points;
      if (m.wave) { this.state.wave.n = m.wave; this.state.wave.at = this.now + (m.soon ?? 200); }
      if (m.clear) { this.dead?.all.splice(0); this.waves?.skip(); }
      if (m.boon) this.waves?.drop(m.boon, c.move.x, c.move.y, c.move.z);
      if (m.calm) { this.dead?.all.splice(0); this.told = m.calm; }
      if (m.fuel !== undefined) { const v = this.garage.of(c); if (v) v.fuel = m.fuel; }
      c.invDirty = true;
      c.publish();
    }));
  }

  /** Takes a gun off the ground in exchange for the one in `slot`, as a player does by pressing the button beside it. */
  private trade(c: Combatant, id: string, slot: 0 | 1) {
    const l = this.state.loot.get(id); if (!l || !c.state.alive || c.state.ride || c.busy || c.healUntil || !canReach(this.world, c.move, l, 0.7)) return false;
    this.swap(c, slot); takeLoot(this.state, this.world, c, id); c.publish(); return true;
  }
  private swap(c: Combatant, slot: unknown) {
    if ((slot !== 0 && slot !== 1) || slot === c.inv.active) return;
    c.cancelActions();
    c.inv.active = slot;
    c.nextFire = Math.max(c.nextFire, this.now + 250);
    c.invDirty = true;
  }
  private startHeal(c: Combatant) {
    if (c.healUntil || !c.inv.medkits || c.state.hp >= MAX_HP || !c.move.grounded || this.drives(c)) return;
    c.cancelActions();
    c.healUntil = this.now + HEAL_MS;
    c.invDirty = true;
  }
  private drives(c: Combatant) { return !!c.state.ride && c.state.seat === 0; }

  private use(c: Combatant, m: UseMsg) {
    if (!m || typeof m.id !== "string" || c.move.mode !== MODE.GROUND) return;
    const now = this.now, s = this.state, world = this.world;
    if (c.move.down) {
      if (m.k !== "help" || now < c.nextHelp) return;
      c.nextHelp = now + 3000;
      for (const q of this.combatants.values()) if (q !== c && q.state.alive && this.friends(c, q)) q.client.send("help", c.state.id);
      return;
    }
    if (m.k === "buy" || m.k === "gate" || m.k === "board") {
      const w = this.waves, i = Number(m.id); if (!w || !Number.isInteger(i)) return;
      if (m.k === "buy") w.buy(c, i);
      else if (m.k === "gate") w.gate(c, i);
      else if (c.busy?.k === "board") this.stopBusy(c);
      else if (w.loose(c, i, 0.4)) { c.cancelActions(); c.busy = { k: "board", id: m.id, until: now + BOARD_MS, x: c.move.x, z: c.move.z }; c.invDirty = true; }
      return;
    }
    if (m.k === "door") {
      const i = Number(m.id), d = world.map.doors[i];
      if (!d || c.state.ride || !canUseDoor(world, c.move, i, 0.5)) return;
      if (world.doors[i] === DOOR.SHUT) { world.setDoor(i, DOOR.OPEN); s.doors.set(m.id, DOOR.OPEN); return; }
      // Nobody gets a door shut on them.
      const nx = Math.sin(d.yaw), nz = Math.cos(d.yaw);
      for (const q of this.combatants.values()) {
        const dx = q.move.x - d.x, dz = q.move.z - d.z;
        if (q.state.alive && Math.abs(q.move.y - d.y) < 1.7 && Math.abs(dx * nx + dz * nz) < 0.42 && Math.abs(dx * nz - dz * nx) < d.w / 2 + 0.3) return;
      }
      world.setDoor(i, DOOR.SHUT); s.doors.delete(m.id);
    } else if (m.k === "ride") {
      if (c.state.ride) { this.getOut(c); return; }
      const v = this.garage.all.get(m.id);
      if (!v || v.hp <= 0 || !nearVehicle(world, c, v, RIDE_RANGE)) return;
      // Nobody climbs in next to an opponent.
      if (v.seats().some((id) => id && !this.friends(c, this.combatants.get(id)))) return;
      if (this.garage.enter(c, v)) { c.invDirty = true; c.publish(); }
    } else if (m.k === "seat") {
      const v = this.garage.of(c);
      if (v) { this.garage.shift(c, v); c.invDirty = true; }
    } else if (c.busy?.k === m.k) { this.stopBusy(c); }
    else if (m.k === "refuel") {
      const v = this.garage.all.get(m.id);
      if (!v || v.hp <= 0 || c.state.ride || !c.inv.cans || v.fuel > 97 || !nearVehicle(world, c, v, 1.8)) return;
      c.cancelActions();
      c.busy = { k: "refuel", id: m.id, until: now + REFUEL_MS, x: c.move.x, z: c.move.z };
      c.invDirty = true;
    } else if (m.k === "revive") {
      const q = this.combatants.get(m.id);
      if (!q || c.state.ride || !this.canRevive(c, q, 0.4) || q.state.help) return;
      c.cancelActions();
      c.busy = { k: "revive", id: m.id, until: now + REVIVE_MS, x: c.move.x, z: c.move.z };
      q.state.help = c.busy.until;
      c.invDirty = true;
    } else if (m.k === "recall") {
      const t = s.towers.get(m.id);
      if (!t || c.state.ride || t.until || !atButton(c.move, t, 0.5)) return;
      const back = nextBack(this.fallen(c).map((q) => ({ q, fell: q.state.fell })))?.q;
      if (!back) return;
      // One press is enough, and it is the only one of this tower. Everybody on the map sees the light.
      t.until = now + RECALL_GLOW_MS;
      this.callBack(c, back, t);
    } else if (m.k === "stab") {
      const q = this.dead?.prey(Number(m.id), c.move, 0.8);
      if (!q || now < q.held || c.state.ride || c.move.climb || c.move.swim || !canReach(world, c.move, q, 0.8)) return;
      c.cancelActions();
      q.held = now + STAB_MS + 120;
      c.busy = { k: "stab", id: m.id, until: now + STAB_MS, x: c.move.x, z: c.move.z };
      c.invDirty = true;
      this.broadcast("knife", [c.state.id, "stab"] satisfies KnifeMsg);
    } else if (m.k === "slash") {
      // The other end counts the time between strikes too. A little slack absorbs packets that bunch up.
      const q = this.dead?.all.find((o) => o.id === Number(m.id));
      if (!q || now < c.nextSlash - 60 || c.state.ride || c.move.climb || c.move.swim || !inKnifeReach(q, c.move, 0.8) || !canReach(world, c.move, q, 0.8)) return;
      c.cancelActions();
      c.nextSlash = Math.max(c.nextSlash, now - 60) + SLASH_MS; c.nextFire = Math.max(c.nextFire, now + SLASH_MS - 100);
      this.broadcast("knife", [c.state.id, "slash"] satisfies KnifeMsg);
      const dmg = this.waves ? this.waves.power(c, q, WAVE_SLASH, false) : slashDamage(q.k), killed = this.dead!.hurt(q, dmg, c, now);
      if (killed) c.slain++;
      this.waves?.scored(c, q, killed, "knife");
      c.client.send("hit", { dmg: Math.round(dmg), head: false, killed, zombie: true, x: q.x, y: q.y + 1.2, z: q.z });
    }
  }
  /** Dead team mates of a player who are still here to come back. */
  private fallen(c: Combatant) { return [...this.combatants.values()].filter((q) => q !== c && !q.state.alive && q.state.inMatch && q.state.connected && !q.away && this.friends(c, q)); }
  /** Brings one of them back into the match under a parachute near a tower, with nothing but their hands. */
  private callBack(c: Combatant, back: Combatant, t: { x: number; y: number; z: number }) {
    const lim = this.world.map.radius - 5, a = this.rng.next() * Math.PI * 2, x = t.x + Math.cos(a) * RECALL_RING, z = t.z + Math.sin(a) * RECALL_RING, k = Math.min(1, lim / Math.hypot(x, z));
    const at = { x: x * k, y: t.y + RECALL_HEIGHT, z: z * k, yaw: Math.atan2(x * k - t.x, z * k - t.z), mode: MODE.CHUTE };
    back.spawn(at.x, at.y, at.z, at.yaw, at.mode, true);
    const row = this.roster.get(back.state.id); if (row) row.place = row.survived = 0;
    this.state.alive++;
    back.client.send("spawn", at satisfies SpawnMsg);
    for (const q of this.combatants.values()) if (q.state.inMatch && this.friends(c, q)) q.client.send("recalled", q === back ? `${c.state.name} called you back` : `${back.state.name} is back`);
  }
  private friends(a: Combatant, b?: Combatant) { return !!b && (a === b || (this.mode.teams && a.state.team === b.state.team)); }
  private canRevive(c: Combatant, q: Combatant, slack: number) {
    return q !== c && q.state.alive && q.move.down && this.friends(c, q) && Math.hypot(q.move.x - c.move.x, q.move.z - c.move.z) < REVIVE_RANGE + slack && canReach(this.world, c.move, q.move, slack);
  }
  private stopBusy(c: Combatant) {
    if (!c.busy) return;
    const q = c.busy.k === "revive" ? this.combatants.get(c.busy.id) : null;
    if (c.busy.k === "stab") { const z = this.dead?.all.find((o) => o.id === Number(c.busy!.id)); if (z) z.held = 0; }
    if (q) q.state.help = 0;
    c.busy = null;
    c.invDirty = true;
  }
  private getOut(c: Combatant) {
    const v = this.garage.of(c), speed = v ? Math.hypot(v.drive.vx, v.drive.vz) : 0;
    this.garage.leave(c);
    c.publish();
    // Jumping out at speed hurts.
    if (speed > 8 && c.state.alive) this.hurt(c, (speed - 8) * 5 * HARM, null, "fall", c.move.x, c.move.z);
  }

  /** Reviving and refuelling go on for as long as the player stays where they are. */
  private runBusy(c: Combatant, now: number) {
    const b = c.busy!;
    if (b.k === "stab") {
      const q = this.dead?.all.find((o) => o.id === Number(b.id));
      if (!q || q.hp <= 0 || Math.hypot(c.move.x - q.x, c.move.z - q.z) > STAB_REACH + 1) { this.stopBusy(c); return; }
      if (now < b.until) return;
      this.stopBusy(c);
      // Nobody hears it.
      if (this.dead!.hurt(q, q.hp, null, now)) c.slain++;
      c.client.send("hit", { dmg: Z_HP, head: false, killed: true, zombie: true, x: q.x, y: q.y + 1.2, z: q.z });
      return;
    }
    if (b.k === "board") {
      const i = Number(b.id);
      if (!this.waves?.loose(c, i, 0.8) || Math.hypot(c.move.x - b.x, c.move.z - b.z) > 1.5) { this.stopBusy(c); return; }
      if (now < b.until) return;
      this.waves.nail(c, i); b.until = now + BOARD_MS; c.invDirty = true;
      return;
    }
    if (b.k === "revive") {
      const q = this.combatants.get(b.id);
      if (!q || !this.canRevive(c, q, 0.8)) { this.stopBusy(c); return; }
      if (now < b.until) return;
      this.stopBusy(c);
      this.getUp(q);
      return;
    }
    const v = this.garage.all.get(b.id);
    if (!v || v.hp <= 0 || !nearVehicle(this.world, c, v, 2.4) || Math.hypot(c.move.x - b.x, c.move.z - b.z) > 1.5) { this.stopBusy(c); return; }
    if (now < b.until) return;
    this.stopBusy(c);
    if (!c.inv.cans) return;
    c.inv.cans--; c.invDirty = true;
    v.fuel = Math.min(100, v.fuel + CAN_FUEL);
  }

  private getUp(q: Combatant, hp = REVIVE_HP) { q.move.down = false; q.state.hp = hp; q.state.help = 0; q.downBy = null; q.bleed = q.windAt = 0; q.hurtAt = this.now; q.invDirty = true; q.publish(); }

  private throwNade(c: Combatant, m: ThrowMsg) {
    const now = this.now, slot = m?.k === "frag" ? "frags" : m?.k === "smoke" ? "smokes" : m?.k === "stone" ? "stones" : null, stone = slot === "stones";
    if (!slot || ![m.yaw, m.pitch, m.p].every(Number.isFinite) || c.move.mode !== MODE.GROUND || c.move.climb || c.move.swim || this.drives(c) || now < c.nextThrow || !c.inv[slot]) return;
    c.cancelActions();
    c.inv[slot]--; c.invDirty = true; c.state.cook = false;
    c.nextThrow = now + (stone ? 1200 : 700); c.nextFire = Math.max(c.nextFire, now + 450);
    if (c.state.safe) { c.state.safe = false; c.safeUntil = 0; }
    const world = this.world, v = this.garage.of(c);
    world.skip = v?.hull ?? null;
    const n = throwFrom(world, c.move, m.yaw, m.pitch, m.p, { x: c.move.vx, z: c.move.vz }), id = ++this.nadeId, fuse = THROWS[m.k].fuse;
    world.skip = null;
    this.nades.push({ ...n, id, k: m.k, by: c, at: now + fuse, owed: 0 });
    this.broadcast("nade", { id, by: c.state.id, k: m.k, s: [n.x, n.y, n.z, n.vx, n.vy, n.vz], fuse } satisfies NadeMsg);
  }
  /** Straight up from where the shooter stands. Everybody sees it, and the bang is as loud as any shot. */
  private fireFlare(c: Combatant) {
    const now = this.now, s = this.state, m = c.move;
    if (!c.inv.flares || !hasNight(this.settings) || c.state.ride || m.mode !== MODE.GROUND || m.climb || m.swim || now < c.nextThrow) return;
    const day = dayOf(s, now).t;
    if (day < DARK || day >= SUNRISE) { c.nextThrow = now + 400; c.client.send("notice", "A flare only works in the dark, from 8 PM until sunrise"); return; }
    if (this.world.raycast(m.x, m.y + 1.6, m.z, 0, 1, 0, 60) < 60) { c.nextThrow = now + 400; c.client.send("notice", "A flare needs open sky above you"); return; }
    // The plane that sees it drops a small crate close by.
    if (![24, 60, 130].some((r) => this.sendDrop(now, "flare", { x: m.x, z: m.z, r }))) { c.nextThrow = now + 400; c.client.send("notice", "No open ground here for a supply drop"); return; }
    c.cancelActions();
    c.inv.flares--; c.invDirty = true;
    c.nextThrow = now + 700; c.nextFire = Math.max(c.nextFire, now + 450);
    if (c.state.safe) { c.state.safe = false; c.safeUntil = 0; }
    const f = new FlareState();
    f.x = m.x; f.y = m.y; f.z = m.z; f.at = now;
    s.flares.set(String(++this.nadeId), f);
    this.dead?.noise(m.x, m.z, Z_HEAR.shot, now);
  }
  private runNades(now: number, ms: number) {
    const s = this.state;
    for (const n of this.nades) for (n.owed = Math.min(n.owed + ms / 1000 / STEP_DT, 20); n.owed >= 1; n.owed--) nadeStep(this.world, n);
    const off = this.nades.filter((n) => now >= n.at);
    if (off.length) this.nades = this.nades.filter((n) => now < n.at);
    for (const n of off) {
      if (n.k === "frag") { this.boom("frag", n.x, n.y, n.z, n.by, null, n.id); continue; }
      if (n.k === "stone") { this.dead?.noise(n.x, n.z, Z_HEAR.stone, now, 5, 9000); this.dead?.lure(n.x, n.z, Z_HEAR.stone, now); continue; }
      const c = new SmokeState();
      c.x = n.x; c.y = n.y; c.z = n.z; c.at = now;
      s.smokes.set(String(n.id), c);
    }
    s.smokes.forEach((c, id) => { if (now - c.at > SMOKE_MS) s.smokes.delete(id); });
    s.flares.forEach((f, id) => { if (now - f.at > FLARE_RISE_MS + FLARE_BURN_MS) s.flares.delete(id); });
    const ready = this.due.filter((d) => now >= d.at);
    if (ready.length) this.due = this.due.filter((d) => now < d.at);
    for (const d of ready) if (this.phase === "playing") this.boom(d.k, d.x, d.y, d.z, d.by, d.v ?? null);
  }

  /** One explosion: people, vehicles, doors and fuel cans, each only as far as the blast can reach them. */
  private boom(k: BoomKind, x: number, y: number, z: number, by: Combatant | null, own: Vehicle | null = null, id = 0) {
    const s = this.state, world = this.world, r = BOOMS[k].r;
    this.broadcast("boom", { k, x, y, z, r, id } satisfies BoomMsg);
    // The blast starts a little above what blew up, so that lying on the floor does not smother it.
    const oy = y + (own ? 0.7 : 0.25);
    world.skip = own?.hull ?? null;
    const hits: [Combatant, number][] = [];
    for (const c of this.combatants.values()) {
      if (!c.state.alive) continue;
      const m = c.move, inside = !!own && c.state.ride === own.id, d = Math.hypot(m.x - x, m.y + heightOf(m.stance) * 0.5 - oy, m.z - z);
      let dmg = inside ? BOOMS.vehicle.dmg * 1.5 : blastAt(k, d);
      if (dmg <= 0) continue;
      // Team mates are spared, but nobody is safe from their own grenade.
      if (by && by !== c && this.friends(by, c)) continue;
      if (!inside) dmg *= exposure(world, x, oy, z, m);
      if (dmg >= 1) hits.push([c, dmg]);
    }
    const doors: number[] = [];
    world.map.doors.forEach((d, i) => {
      if (world.doors[i] === DOOR.GONE || Math.abs(d.x - x) > r || Math.abs(d.z - z) > r) return;
      const dist = Math.hypot(d.x - x, d.y + 1 - oy, d.z - z), dmg = (blastAt(k, dist) / HARM) * 1.6;
      if (dmg < 20) return;
      const l = dist || 1, t = world.raycast(x, oy, z, (d.x - x) / l, (d.y + 1 - oy) / l, (d.z - z) / l, l);
      if (t >= l - 0.5 || world.hitDoor() === i) { this.doorHp.set(i, (this.doorHp.get(i) ?? DOOR_HP) - dmg); if (this.doorHp.get(i)! <= 0) doors.push(i); }
    });
    world.skip = null;
    // Doors only break once everything has been measured, so a door still shields whoever is behind it.
    for (const i of doors) this.breakDoor(i);
    for (const i of world.weakNear(x, z, r * 0.5)) { const w = world.weakAt(i)!; if (Math.abs(w.y - y) < r * 0.5 && world.setWeak(i, true)) s.broken.set(String(i), 1); }
    for (const v of this.garage.all.values()) {
      if (v === own || v.hp <= 0) continue;
      const d = Math.max(0, Math.hypot(v.drive.x - x, v.drive.y + 0.5 - oy, v.drive.z - z) - v.def.half[0]), dmg = (blastAt(k, d) / HARM) * 2.4;
      if (dmg > 0) this.hurtVehicle(v, dmg, by);
    }
    this.lamps.forEach((l, i) => { if (Math.hypot(l.x - x, l.y - oy, l.z - z) < r * 0.8 && sees(world, x, oy, z, l.x, l.y, l.z, 0.4)) this.breakLamp(i); });
    if (this.dead) {
      for (const q of [...this.dead.all]) {
        let dmg = blastAt(k, Math.hypot(q.x - x, q.y + 0.8 - oy, q.z - z)); if (dmg < 1 || q.hp <= 0) continue;
        // Later waves would laugh about a grenade otherwise.
        if (this.waves) dmg = this.waves.power(by, q, dmg * (1 + s.wave.n * 0.12), false);
        const killed = this.dead.hurt(q, dmg, null, this.now);
        if (killed && by) by.slain++;
        if (by) this.waves?.scored(by, q, killed, "body");
        by?.client.send("hit", { dmg: Math.round(dmg), head: false, killed, zombie: true, x: q.x, y: q.y + 1, z: q.z });
      }
      this.dead.noise(x, z, Z_HEAR.blast, this.now, 14);
    }
    s.loot.forEach((l, lid) => { if (l.kind === "fuelcan" && Math.hypot(l.x - x, l.y - y, l.z - z) < r * 0.75) this.popCan(lid, by, 120 + this.rng.next() * 160); });
    for (const [c, dmg] of hits) {
      if (own && c.state.ride === own.id) this.garage.leave(c);
      if (!c.state.alive || this.phase !== "playing") continue;
      const dealt = this.hurt(c, dmg, by, k, x, z);
      if (by && by !== c && dealt) by.client.send("hit", { dmg: dealt, head: false, killed: !c.state.alive, down: c.move.down, x: c.move.x, y: c.move.y + 1, z: c.move.z });
    }
  }
  private wearDoor(i: number, n: number) { const hp = (this.doorHp.get(i) ?? DOOR_HP) - n; this.doorHp.set(i, hp); if (hp <= 0) this.breakDoor(i); }
  private breakDoor(i: number) { this.doorHp.set(i, 0); this.world.setDoor(i, DOOR.GONE); this.state.doors.set(String(i), DOOR.GONE); }
  /** A fuel can goes up, right away or a moment after whatever set it off. */
  private popCan(id: string, by: Combatant | null, wait = 0) {
    const l = this.state.loot.get(id);
    if (!l) return;
    this.state.loot.delete(id); this.canHp.delete(id);
    this.due.push({ at: this.now + wait, k: "fuelcan", x: l.x, y: l.y, z: l.z, by });
  }
  private hurtVehicle(v: Vehicle, amount: number, by: Combatant | null) {
    if (v.hp <= 0) return;
    if (by) v.by = by;
    v.hp -= amount;
    if (v.hp > 0) {
      // Somebody did this to a car nobody sits in. A motorbike has no alarm.
      if (by && v.state.kind !== "bike" && !v.seats().some(Boolean)) v.state.alarm = this.now + ALARM_MS;
      return;
    }
    v.hp = 0; v.state.alarm = 0;
    this.due.push({ at: this.now + 60, k: "vehicle", x: v.drive.x, y: v.drive.y, z: v.drive.z, by: v.by, v });
  }

  /** What was spat is on its way: whoever is where it comes down is hurt, and a wall in between stops it. */
  private spit(q: Zombie, x: number, y: number, z: number, ms: number) {
    this.broadcast("spit", [q.x - Math.sin(q.yaw) * 0.4, q.y + 1.45, q.z - Math.cos(q.yaw) * 0.4, x, y, z, ms].map((v) => Math.round(v * 100) / 100) as SpitMsg);
    this.spat.push({ at: this.now + ms, x, y, z, fx: q.x, fy: q.y + 1.45, fz: q.z });
  }
  private spat: { at: number; x: number; y: number; z: number; fx: number; fy: number; fz: number }[] = [];
  private runSpit(now: number) {
    if (!this.spat.length) return;
    for (const s of this.spat) if (now >= s.at && sees(this.world, s.fx, s.fy, s.fz, s.x, s.y + 0.9, s.z, 1)) for (const c of this.combatants.values()) {
      const m = c.move; if (c.state.alive && !c.state.ride && Math.hypot(m.x - s.x, m.z - s.z) < SPIT_R && Math.abs(m.y - s.y) < 1.7) this.hurt(c, Zombies.SPIT.dmg, null, "zombie", s.fx, s.fz);
    }
    this.spat = this.spat.filter((s) => now < s.at);
  }

  /** Its body stays for the rest of the match. Only an absurd number of them makes the oldest go. */
  private lay(q: Zombie) { const b = this.state.bodies; if (b.size >= (this.waves ? 40 : 600)) b.delete([...b.keys()][0]); b.set(String(q.id), packBody(q)); }
  /** In some houses nobody ever left the light on, and in every match it is others. Street lamps all burn. */
  private blackOut(rng: Rng) {
    const houses = new Map<number, boolean>();
    this.lamps.forEach((l, i) => { if (l.street) return; if (!houses.has(l.at)) houses.set(l.at, rng.next() < 0.4); if (houses.get(l.at)) this.breakLamp(i); });
  }
  private breakLamp(i: number) { if (!this.state.dark.has(String(i))) this.state.dark.set(String(i), 1); }

  /** Zombie waves: everything this room does for them. */
  private makeWaves(rng: Rng, world: World) {
    const s = this.state, on = () => [...this.combatants.values()].filter((c) => c.state.inMatch && !c.away);
    return new Waves({
      world, rng, state: s.wave, now: () => this.now, crew: on,
      zombies: { world, rng, clouds: () => this.clouds(), bite: (c, n, z) => { this.hurt(c, n, null, "zombie", z.x, z.z); }, pound: () => {}, fell: (q) => this.lay(q), spit: (q, x, y, z, ms) => this.spit(q, x, y, z, ms) },
      openGate: (i) => this.breakDoor(i),
      power: () => { s.dark.clear(); this.broadcast("boon", "power"); },
      tell: (k) => this.broadcast("boon", k),
      rest: () => {
        for (const c of on()) {
          if (!c.state.alive) { const r = this.roster.get(c.state.id); if (r) r.place = 0; s.alive++; this.enterArena(c, true); }
          else if (c.move.down) this.getUp(c, MAX_HP);
        }
      },
      won: () => this.finish("score"),
    }, this.goal);
  }
  /** The smoke of this moment, as wide as it has grown. */
  private clouds() { const out: Cloud[] = []; this.state.smokes.forEach((c) => out.push({ x: c.x, y: c.y + 0.9, z: c.z, r: SMOKE_R * Math.sqrt(Math.min(1, Math.max(0, (this.now - c.at) / SMOKE_GROW_MS))) })); return out; }
  private runWaves(now: number, ms: number) {
    const all = [...this.combatants.values()].filter((c) => c.state.inMatch);
    for (const c of all) if (c.windAt && c.move.down && now >= c.windAt) {
      this.getUp(c, MAX_HP * 0.6); c.safeUntil = now + 2500; c.state.safe = true;
      // It throws back whoever stands around.
      for (const q of this.dead!.all) if (Math.hypot(q.x - c.move.x, q.z - c.move.z) < 5) q.held = now + 1600;
    }
    // Nobody inside: the dead wait too.
    if (!this.inside.length) return;
    this.waves!.tick(now, ms);
    if (this.phase !== "playing") return;
    this.runSpit(now); this.sendDead(now, all);
  }
  /** The dead: when they come and go, what they hear, and what is sent of them. */
  private runZombies(now: number, ms: number) {
    const dead = this.dead!, day = dayOf(this.state, now).t, all = [...this.combatants.values()].filter((c) => c.state.inMatch), dark = day >= DARK && day < PALE && this.told !== 1;
    if (dark && this.told !== 2) { this.told = 2; for (const c of all) c.client.send("notice", "The dead are rising everywhere. Keep low and quiet"); }
    if (day >= SUNRISE && this.told === 2) { this.told = 3; for (const c of all) c.client.send("notice", "Sunrise. The dead are falling"); }
    if (dead.all.length && now >= this.rumble) {
      this.rumble = now + 500;
      for (const v of this.garage.all.values()) if (v.state.s0 && Math.hypot(v.drive.vx, v.drive.vz) > 2) dead.noise(v.drive.x, v.drive.z, Z_HEAR.engine, now, 8);
      for (const v of this.garage.all.values()) if (v.state.alarm > now) dead.noise(v.drive.x, v.drive.z, Z_HEAR.alarm, now, 14);
      // The crate of the night calls them in waves. Whenever it falls silent they wander off, and somebody can get to it.
      this.state.drops.forEach((d) => { if (sirenOn(d, now)) dead.noise(d.x, d.z, Z_HEAR.crate, now, 12, 2500); });
    }
    if (dark && !this.midnight && day >= MIDNIGHT) {
      this.midnight = true;
      if (this.sendDrop(now, "night")) for (const c of all) c.client.send("notice", "Midnight supply drop. It burns at 4 AM, so do not wait");
    }
    // Waiting for the morning gets nobody anything: what is left in the crate burns.
    const h = this.hoard;
    if (h && day >= PALE) {
      this.hoard = null; const d = this.state.drops.get(h.id); if (d) d.lit = Math.min(d.lit, now);
      let left = 0; for (const id of h.loot) { this.crated.delete(id); if (this.state.loot.delete(id)) left++; }
      if (left) for (const c of all) c.client.send("notice", "The midnight crate is burning");
    }
    dead.tick(now, ms, dark, day >= SUNRISE, all); this.runSpit(now);
    if (now >= this.nextHunt) { this.nextHunt = now + 250; for (const c of all) { const n = c.state.alive ? dead.after(c, now) : 0; if (c.state.hunt !== n) c.state.hunt = n; } }
    this.sendDead(now, all);
  }
  private sendDead(now: number, all: Combatant[]) {
    const dead = this.dead!;
    if (++this.beat % 3 || (!dead.all.length && !this.shown)) return;
    this.shown = dead.all.length > 0;
    dead.mark(now);
    const living = all.filter((c) => c.state.alive).map((c) => c.move);
    // Whoever is out watches somebody else, so they are sent what any of the living can meet.
    for (const c of all) if (c.state.connected && !c.away) c.client.sendBytes("dead", dead.view(now, c.state.alive ? [c.move] : living));
  }
  private nextHunt = 0; private beat = 0; private shown = false;

  /** Flares that nobody fired in the dark are worth nothing once the sun is up. */
  private spoilFlares() {
    this.spent = true;
    this.state.loot.forEach((l, id) => { if (l.kind === "flare") this.state.loot.delete(id); });
    for (const c of this.combatants.values()) if (c.inv.flares) { c.inv.flares = 0; c.invDirty = true; c.client.send("notice", "Sunrise. Your flare gun is spent"); }
  }

  /** Everything vehicles do besides being driven: rolling, crashing, burning, running people over. */
  private runVehicles(now: number, ms: number) {
    for (const v of this.garage.all.values()) {
      if (!v.state.s0) this.crash(v, v.coast(this.world, ms));
      const d = v.drive, speed = Math.hypot(d.vx, d.vz);
      if (v.state.alarm && (now >= v.state.alarm || v.state.s0)) v.state.alarm = 0;
      if (v.hp > 0 && v.hp < v.def.hp * BURN) this.hurtVehicle(v, (v.def.hp * 0.045 * ms) / 1000, null);
      if (d.y < SUNK && v.hp > 0) this.hurtVehicle(v, (v.def.hp * 0.2 * ms) / 1000, null);
      if (v.hp <= 0 && !v.state.wreck) { v.state.wreck = true; for (const id of v.seats()) { const c = id && this.combatants.get(id); if (c && !this.due.some((q) => q.v === v)) this.getOut(c); } }
      if (speed > RUN_OVER) {
        const c = Math.cos(d.yaw), s = Math.sin(d.yaw), driver = this.combatants.get(v.state.s0) ?? null;
        for (const q of this.combatants.values()) {
          if (!q.state.alive || q.state.ride || now < q.bumped) continue;
          const dx = q.move.x - d.x, dz = q.move.z - d.z;
          if (Math.abs(q.move.y - d.y) > 1.1 || Math.abs(dx * c - dz * s) > v.def.half[0] + 0.5 || Math.abs(dx * s + dz * c) > v.def.half[2] + 0.6) continue;
          // Only those it is moving towards.
          if (dx * d.vx + dz * d.vz <= 0 || (driver && driver !== q && this.friends(driver, q))) continue;
          q.bumped = now + 700;
          q.move.vx += d.vx * 0.7; q.move.vz += d.vz * 0.7; q.move.vy = 2.5; q.move.grounded = false;
          const dealt = this.hurt(q, ((speed - RUN_OVER) * 8 + 12) * HARM, driver, "crash", d.x, d.z);
          if (driver && dealt) driver.client.send("hit", { dmg: dealt, head: false, killed: !q.state.alive, down: q.move.down, x: q.move.x, y: q.move.y + 1, z: q.move.z });
        }
      }
      if (speed > RUN_OVER && this.dead) {
        const c = Math.cos(d.yaw), s = Math.sin(d.yaw), driver = this.combatants.get(v.state.s0) ?? null;
        for (const q of this.dead.all) {
          const dx = q.x - d.x, dz = q.z - d.z;
          if (q.hp <= 0 || now < q.slow || Math.abs(q.y - d.y) > 1.3 || Math.abs(dx * c - dz * s) > v.def.half[0] + 0.5 || Math.abs(dx * s + dz * c) > v.def.half[2] + 0.7) continue;
          const dmg = ((speed - RUN_OVER) * 14 + 40) * HARM, killed = this.dead.hurt(q, dmg, driver, now);
          if (killed && driver) driver.slain++;
          driver?.client.send("hit", { dmg: Math.round(dmg), head: false, killed, zombie: true, x: q.x, y: q.y + 1, z: q.z });
          this.hurtVehicle(v, 4, null);
        }
      }
      v.publish();
      v.remember(now);
    }
  }
  private crash(v: Vehicle, hit: number) {
    if (hit < CRASH) return;
    this.hurtVehicle(v, (hit - CRASH) * 16 + 10, null);
    if (hit > 11) for (const id of v.seats()) { const c = this.combatants.get(id); if (c?.state.alive && this.phase === "playing") this.hurt(c, (hit - 11) * 5 * HARM, null, "crash", v.drive.x, v.drive.z); }
  }

  private startBlocker(): string | null {
    if (this.phase !== "lobby") return "The match has already started";
    const here = [...this.state.players.values()].filter((p) => p.connected);
    const waiting = here.filter((p) => !p.ready && p.id !== this.state.hostId);
    if (waiting.length) return `Waiting for ${waiting.map((p) => p.name).join(", ")}`;
    // A phone that never finishes must not hold everyone else up, so this only waits so long.
    const slow = here.filter((p) => !p.loaded && this.now - (this.combatants.get(p.id)?.loadSince ?? 0) < LOAD_GRACE_MS);
    if (slow.length) return `${slow.map((p) => p.name).join(", ")} ${slow.length > 1 ? "are" : "is"} still loading the map`;
    return teamGap(this.mode, here.map((p) => p.team));
  }

  private startMatch() {
    const s = this.state, mode = this.mode;
    // Someone may close the page and come back, even the only one here.
    this.autoDispose = false; this.aloneAt = this.emptyAt = 0;
    const rng = (this.rng = makeRng((Math.random() * 2 ** 32) >>> 0));
    s.phase = "countdown";
    for (const p of s.players.values()) p.lamp = false;
    s.startAt = this.now + (mode.loadout ? LOADOUT_MS : COUNTDOWN_MS);
    const world = (this.room = getWorld(s.map as MapId, s.size as MapSize).fork());
    this.zones = planZones(rng, world.map.radius, (x, z) => world.map.height(x, z) > 1 && world.clear(x, z, 0.6, world.map.height(x, z) + 0.4, world.map.height(x, z) + 1.6));
    s.towers.clear();
    if (hasRecall(this.settings)) recallTowers(getWorld(s.map as MapId, s.size as MapSize)).forEach((t, i) => { const q = new TowerState(); q.x = t.x; q.y = t.y; q.z = t.z; s.towers.set(String(i), q); world.movers.push(...towerBoxes(t)); });
    this.garage = new Garage(s, world);
    s.vehicles.clear(); s.doors.clear(); s.broken.clear(); s.dark.clear(); s.bodies.clear(); s.smokes.clear(); s.drops.clear(); s.flares.clear();
    this.lamps = hasNight(s as any) ? lampsOf(world.map, getWorld(s.map as MapId, s.size as MapSize)) : []; if (isWaves(s)) this.lamps.forEach((l, i) => { if (!l.street) this.breakLamp(i); }); else this.blackOut(rng); this.told = this.rumble = 0;
    this.spat = []; this.goal = goalOf(s as any);
    this.waves = isWaves(s) ? this.makeWaves(rng, world) : null; this.waves?.begin(s.startAt); if (!this.waves) s.wave.n = 0;
    this.dead = this.waves ? this.waves.dead : hasZombies(s as any) ? new Zombies({ world, rng, clouds: () => this.clouds(), bite: (c, n, z) => { this.hurt(c, n, null, "zombie", z.x, z.z); }, pound: (i, n) => this.wearDoor(i, n), fell: (q) => this.lay(q), spit: (q, x, y, z, ms) => this.spit(q, x, y, z, ms) }) : null;
    this.falling = []; this.suited = this.midnight = this.spent = false; this.crated.clear(); this.extra.clear(); this.hoard = null;
    this.dropsAt = mode.royale ? planDrops(rng, s.size as MapSize, hasZombies(s as any)).map((k) => dropSeconds(k, zonePace(s) * TIME_SCALE)) : [];
    this.doorHp.clear(); this.canHp.clear();
    this.nades = []; this.due = [];
    this.zoneClock = 0;
    this.roster.clear();
    this.guns = allowedGuns(s);
    this.ladder = LADDER;
    this.litter = [];
    s.scores.clear(); for (let t = 0; t < mode.sides; t++) s.scores.push(0);
    s.endAt = s.duration && !mode.royale ? s.startAt + s.duration * 60000 * TIME_SCALE : 0;
    if (mode.royale) { this.garage.scatter(rng, { S: 8, L: 18, XL: 44, A: 0 }[world.map.size]); scatterLoot(s, world, rng, mode.lootFill, this.guns, hasZombies(s as any), hasNight(s as any)); if (hasZombies(s as any)) strewStones(s, world, rng); }
    else {
      // The wall holds everybody in, so this only has to be larger than the map.
      this.arena = { x: 0, z: 0, r: world.map.radius + 20 }; s.loot.clear();
      if (s.mode === "sniper") layPrize(s, world);
      if (!this.waves) this.restock();
    }
    const list = [...this.combatants.values()].filter((c) => c.state.connected);
    this.holdFor = 0; s.hold.r = 0; s.hold.team = -1; s.hold.fight = false;
    if (s.mode === "hold") this.moveHold();
    Object.assign(s.flight, mode.royale ? planFlight(rng, world.map.radius, s.startAt, TIME_SCALE) : { ms: 0 });
    const seat = flightAt(s.flight, s.startAt);
    // Everyone starts out dead so that spawn points only avoid players who are already placed.
    for (const p of s.players.values()) { p.alive = p.inMatch = p.out = p.tow = false; p.lead = ""; }
    for (const c of this.combatants.values()) c.mark = null;
    list.forEach((c) => {
      this.roster.set(c.state.id, { id: c.state.id, name: c.state.name, place: 0, kills: 0, deaths: 0, score: 0, team: c.state.team, damage: 0, survived: 0, zombies: 0 });
      if (!mode.royale) { this.enterArena(c, false); if (this.waves) c.state.points = START_POINTS; return; }
      c.spawn(seat.x, seat.y, seat.z, seat.yaw, MODE.PLANE);
    });
    // From here on, being ready means having chosen weapons.
    if (mode.loadout) for (const p of s.players.values()) p.ready = p.bot;
    this.solo = list.length === 1 || isCoop(mode);
    s.alive = list.length;
    this.publishZone();
  }

  /** Nobody waits for the rest of the time to choose weapons once everybody here has done it. */
  private hasten() {
    const s = this.state, soon = this.now + READY_MS;
    if (this.phase !== "countdown" || !this.mode.loadout || s.startAt <= soon) return;
    const here = this.inside.map((c) => c.state);
    if (!here.length || here.some((p) => !p.ready)) return;
    if (s.endAt) s.endAt += soon - s.startAt;
    s.startAt = soon;
    for (const c of this.combatants.values()) c.safeUntil = soon + SPAWN_SAFE_MS;
  }

  /** Out of the door, with some of the plane's speed. */
  private jump(c: Combatant) {
    if (c.move.mode !== MODE.PLANE) return;
    const p = flightAt(this.state.flight, this.now), v = Math.hypot(p.vx, p.vz) || 1, k = Math.min(1, 24 / v);
    Object.assign(c.move, { x: p.x - (p.vx / v) * 9, y: p.y - 3, z: p.z - (p.vz / v) * 9, vx: p.vx * k, vy: -4, vz: p.vz * k, mode: MODE.FREEFALL, cool: 0.3 });
    c.publish();
    if (c.state.lead !== c.state.id) return;
    // Everybody who follows leaves in the same moment and keeps their place beside the leader.
    const nx = p.vx / v, nz = p.vz / v;
    this.crew(c).filter((q) => q.state.lead === c.state.id && q.move.mode === MODE.PLANE).forEach((q, i) => {
      const side = (i % 2 ? -1 : 1) * 3.2 * (1 + (i >> 1)), back = 2.2 * (1 + (i >> 1));
      q.beside = [-nz * side - nx * back, nx * side - nz * back];
      q.state.tow = true;
      Object.assign(q.move, c.move, { x: c.move.x + q.beside[0], z: c.move.z + q.beside[1] }); q.publish();
    });
  }
  /** Flies a player beside their leader, and hands them their own controls shortly before the ground. */
  private tow(c: Combatant) {
    const by = this.combatants.get(c.state.lead), m = c.move;
    if (!by || !by.state.alive || by.move.mode === MODE.GROUND || by.move.mode === MODE.PLANE) { this.untow(c); return; }
    const l = by.move, edge = this.world.map.radius;
    m.x = l.x + c.beside[0]; m.z = l.z + c.beside[1]; m.y = l.y; m.vx = l.vx; m.vy = l.vy; m.vz = l.vz; m.mode = l.mode; m.cool = 0.4;
    c.publish();
    if (m.mode === MODE.CHUTE && (m.y - this.world.groundAt(m.x, m.z, m.y + 0.5) < 9 || Math.hypot(m.x, m.z) > edge - 2)) this.untow(c);
  }
  private untow(c: Combatant) { c.state.tow = false; c.state.lead = ""; c.move.cool = 0.4; }
  /** Nobody follows somebody who is gone or does not want to lead. */
  private unlead(c: Combatant) {
    if (c.state.tow) this.untow(c);
    if (c.state.lead !== c.state.id) { c.state.lead = ""; return; }
    for (const q of this.combatants.values()) if (q.state.lead === c.state.id && !q.state.tow) q.state.lead = "";
  }
  /** Keeps a player in their seat. At the end of the line everybody has to leave. */
  private fly(c: Combatant, now: number) {
    const f = this.state.flight;
    if (now >= f.from + f.ms) { this.jump(c); return; }
    const p = flightAt(f, now);
    Object.assign(c.move, { x: p.x, y: p.y, z: p.z, vx: p.vx, vy: 0, vz: p.vz });
    c.publish();
  }

  private foesOf(c: Combatant) {
    return [...this.combatants.values()].filter((q) => q !== c && q.state.alive && !(this.mode.teams && q.state.team === c.state.team));
  }

  private crew(c: Combatant) { return [...this.combatants.values()].filter((q) => q !== c && q.state.alive && this.mode.teams && q.state.team === c.state.team); }
  /** Puts a player into the arena, at the start or after an elimination, with what the mode gives them. */
  private enterArena(c: Combatant, back: boolean) {
    const [x, y, z] = spawnPoint(this.world, this.mode.teams && this.mode.sides === 2 ? c.state.team : -1, this.foesOf(c), this.crew(c), this.rng), yaw = Math.atan2(x, z);
    c.spawn(x, y, z, yaw, MODE.GROUND, back);
    c.safeUntil = Math.max(this.now, this.state.startAt) + SPAWN_SAFE_MS;
    c.state.safe = true;
    this.equip(c);
    if (back) c.client.send("spawn", { x, y, z, yaw } satisfies SpawnMsg);
  }

  private equip(c: Combatant) {
    const inv = c.inv, give = (slot: 0 | 1, g: GunId) => { inv.slots[slot] = { w: g, mag: WEAPONS[g].mag }; };
    const mode = this.state.mode as GameModeId;
    for (const k of Object.keys(AMMO)) if (isAmmo(k)) inv.ammo[k] = AMMO[k].max;
    if (mode === "gungame") give(0, this.ladder[Math.min(c.state.score, this.ladder.length - 1)]);
    else if (mode === "sniper") {
      // A Kar98k and light armour. The AWM lies in the middle of the map, once.
      give(0, "scout");
      for (const k of Object.keys(AMMO)) if (isAmmo(k)) inv.ammo[k] = k === WEAPONS.scout.ammo ? SNIPER_ROUNDS - WEAPONS.scout.mag : 0;
      Object.assign(c.state, { armor: ARMOR_VALUE.vest1, vest: 1, helmet: ARMOR_VALUE.helmet1, lid: 1 });
    }
    else if (mode === "waves") { give(0, "pistol"); for (const k of Object.keys(AMMO)) if (isAmmo(k)) inv.ammo[k] = k === WEAPONS.pistol.ammo ? AMMO[k].max : 0; inv.medkits = 1; inv.frags = 1; }
    else { give(0, c.kit[0]); give(1, c.kit[1]); inv.active = 0; inv.frags = 1; inv.smokes = 1; }
    c.invDirty = true;
    c.publish();
  }
  private pick<T>(list: T[]) { return list[Math.floor(this.rng.next() * list.length)]; }

  /** Moves the zone of Hold the zone to another of the map's spots. The first one is in the middle. */
  private moveHold() {
    const h = this.state.hold, all = this.world.map.holds!, at = h.r ? this.pick(all.filter((p) => Math.hypot(p[0] - h.x, p[2] - h.z) > 1)) : all[0];
    h.x = at[0]; h.y = at[1]; h.z = at[2]; h.r = HOLD_RADIUS; h.team = -1; h.fight = false; h.left = HOLD_WORTH;
    this.holdFor = 0;
  }
  /** Every full second one side has the spot to itself is a point for it, and one less for the others. */
  private runHold(ms: number) {
    const s = this.state, h = s.hold;
    const on = [...this.combatants.values()].filter((c) => c.state.alive && !c.move.down && !c.state.ride && Math.hypot(c.move.x - h.x, c.move.z - h.z) < h.r && Math.abs(c.move.y - h.y) < 7);
    const side = (c: Combatant) => sideOf(this.mode, c.state), fight = new Set(on.map(side)).size > 1, team = on.length && !fight ? side(on[0]) : -1;
    if (h.fight !== fight) h.fight = fight;
    if (h.team !== team) { h.team = team; this.holdFor = 0; }
    if (team < 0) return;
    this.holdFor += ms;
    if (this.holdFor < 1000) return;
    this.holdFor -= 1000;
    if (this.mode.teams) for (let t = 0; t < this.mode.sides; t++) s.scores[t] = Math.max(0, s.scores[t] + (t === team ? 1 : -1));
    else for (const c of this.combatants.values()) if (side(c) !== team) c.state.score = Math.max(0, c.state.score - 1);
    for (const c of on) c.state.score = Math.min(255, c.state.score + 1);
    if (this.goal && (this.mode.teams ? this.teamScore(team) : on[0].state.score) >= this.goal) this.finish("score");
    else if (--h.left <= 0) this.moveHold();
  }

  private restock() {
    const s = this.state, mode = s.mode;
    this.restockAt = this.now + RESTOCK_MS;
    const fixed = mode === "gungame" || mode === "sniper";
    // No guns lie around: everybody has the ones they chose, or the ones the mode gives them.
    stockArena(s, this.world, this.rng, fixed ? 0.25 : this.mode.lootFill * 0.6, [], this.arena, (k) => (mode === "sniper" ? k === "smoke" : !fixed || k === "medkit" || k === "smoke"));
    if (mode === "sniper") stockHouses(s, this.world, this.rng, 4 + Math.ceil(s.players.size / 2));
  }

  /** Timers of the arena modes: respawns, protection, loot. */
  private runArena(now: number) {
    for (const c of this.combatants.values()) {
      if (c.state.safe && now >= c.safeUntil) c.state.safe = false;
      if (c.state.backAt && now >= c.state.backAt) this.enterArena(c, true);
      // Out of trouble for a while, health comes back by itself. With snipers only it takes a med kit.
      if (this.state.mode !== "sniper" && c.state.alive && !c.move.down && c.state.hp < MAX_HP && now >= c.hurtAt + MEND_AFTER_MS && now >= c.mendAt) { c.state.hp = Math.min(MAX_HP, c.state.hp + 5); c.mendAt = now + 250; }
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
      // Bots rest while nobody is there to play with.
      // Whatever goes wrong with them must never stop the match for the people in it.
      if (this.crewOfBots && this.attended) try { this.crewOfBots.tick(this.robots, ms); } catch (e) { console.error("bots", e); }
      for (const c of [...this.combatants.values()]) {
        if (!c.state.alive) continue;
        const v = this.garage.of(c), { impact, crash } = c.simulate(this.world, ms, v), fall = v ? 0 : fallDamage(impact);
        if (c.move.mode === MODE.PLANE) this.fly(c, now); else if (c.state.tow) this.tow(c);
        if (v) {
          this.garage.carry(c, v); c.publish();
          if (c.state.seat === 0) this.crash(v, crash);
        }
        c.remember(now);
        if (fall > 0) this.hurt(c, fall, null, "fall", c.move.x, c.move.z);
        if (!c.state.alive) continue;
        if (c.busy) this.runBusy(c, now);
        if (c.move.down && !c.state.help && !c.windAt && this.phase === "playing") {
          c.bleed += (BLEED_PER_S * ms) / 1000;
          if (c.bleed >= 4) { c.bleed -= 4; this.hurt(c, 4, null, "bleed", c.move.x, c.move.z); if (!c.state.alive) continue; }
        }
        if (c.move.swim && (c.reloadUntil || c.healUntil)) c.cancelActions();
        // Out of breath: it hurts once a second until they come up.
        if (!c.move.swim || c.move.air > 0) c.drown = 0;
        else if ((c.drown += ms) >= 1000) { c.drown -= 1000; this.hurt(c, DROWN_DPS, null, "water", c.move.x, c.move.z); if (!c.state.alive) continue; }
        if (c.reloadUntil && now >= c.reloadUntil) c.finishReload();
        if (c.healUntil && now >= c.healUntil) {
          c.healUntil = 0;
          c.inv.medkits--;
          c.state.hp = Math.min(MAX_HP, c.state.hp + HEAL_AMOUNT);
          c.invDirty = true;
        }
      }
      if (this.phase === "playing") this.runVehicles(now, ms);
      for (const n of this.world.take() ?? []) { if (n.door !== undefined) s.doors.set(String(n.door), DOOR.OPEN); if (n.weak) s.broken.set(String(n.weak), 1); }
      if (this.phase === "playing" && this.waves) this.runWaves(now, ms); else if (this.phase === "playing" && this.dead) this.runZombies(now, ms);
      if (this.phase === "playing" && !this.spent && hasNight(this.settings) && dayOf(s, now).t >= SUNRISE) this.spoilFlares();
      if (this.phase === "playing") this.runNades(now, ms);
      if (this.phase === "playing" && this.mode.teams) this.sweepTeams();
      if (this.phase === "playing" && !this.mode.royale) this.runArena(now);
      if (this.phase === "playing" && s.mode === "hold") this.runHold(ms);
      if (this.phase === "playing" && now >= this.gatherAt) {
        this.gatherAt = now + 150;
        for (const c of this.combatants.values()) {
          if (!c.state.alive || c.move.down || c.state.ride || c.move.mode !== MODE.GROUND || c.move.climb) continue;
          const got = gather(s, this.world, c, this.crated);
          for (const m of got) c.client.send("picked", m);
          if (got.length) c.publish();
        }
      }
      if (this.phase === "playing") this.publishZone();
      if (this.phase === "playing" && ((s.endAt && now >= s.endAt) || (!this.waves && now - this.started > LONGEST_MATCH_MS))) this.finish("time");
      // One team against the zone has won once the final circle, which leaves no room for anybody, begins to close.
      if (this.phase === "playing" && isCoop(this.mode) && s.zone.shrinking && s.zone.stage >= ZONE_STAGES.length - 1) this.finish("time");
    }
    if (this.live) this.waitForPlayers(now);
    // The room outlives its match and everybody in it for a while.
    if (this.clients.length) this.roomEmpty = 0; else if (!this.roomEmpty) this.roomEmpty = now; else if (now - this.roomEmpty > ROOM_KEEP_MS * WAIT_SCALE) this.autoDispose = true;
    if (s.phase === "ended" && now - this.endedAt > ENDED_MS) this.toLobby();
    s.time = now;
    if (++this.sinceAck >= 2) { this.sinceAck = 0; this.sendPrivate(now); }
  }

  /** Movement corrections and inventory go only to the player they belong to. */
  private sendPrivate(now: number) {
    if (this.phase !== "playing" && this.phase !== "countdown") return;
    for (const c of this.combatants.values()) {
      if (!c.state.alive || !c.state.connected || c.away || c.state.bot) continue;
      const m = c.move;
      if (this.phase === "playing") {
        const ack: AckMsg = { q: c.lastSeq, x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz, g: m.grounded, m: m.mode, c: m.stance, v: m.vault, k: m.cool, l: m.climb, d: m.down, w: m.swim, a: m.air, e: m.worn };
        if (this.drives(c)) ack.r = this.garage.of(c)?.drive;
        c.client.send("ack", ack);
      }
      if (c.invDirty) {
        c.invDirty = false;
        c.inv.reload = Math.max(0, c.reloadUntil - now);
        c.inv.heal = Math.max(0, c.healUntil - now);
        c.inv.busy = c.busy?.k ?? "";
        c.inv.busyMs = c.busy?.k === "revive" ? REVIVE_MS : c.busy?.k === "stab" ? STAB_MS : c.busy?.k === "board" ? BOARD_MS : REFUEL_MS;
        c.inv.busyLeft = c.busy ? Math.max(0, c.busy.until - now) : 0;
        c.client.send("inv", c.inv);
      }
    }
  }

  private publishZone() {
    const s = this.state, now = this.now;
    const mode = this.mode, scale = zonePace(s) * TIME_SCALE;
    // The zone's clock starts once the plane is through.
    const begun = (s.phase === "playing" ? this.started : s.startAt) + (mode.royale ? s.flight.ms : 0);
    const elapsed = s.phase === "playing" ? Math.max(0, now - begun) / 1000 : 0;
    const z = mode.royale ? zoneAt(this.zones, elapsed, scale)
      : { stage: 0, shrinking: false, endsIn: 0, ...this.arena, next: this.arena, dps: 0 };
    // Nobody is told where the first circle goes until part of the first wait is over.
    const first = ZONE_STAGES[0].wait * scale * (1 - ZONE_REVEAL), hidden = mode.royale && !z.stage && !z.shrinking && z.endsIn > first;
    if (hidden) { z.next = { x: z.x, z: z.z, r: z.r }; z.endsIn -= first; }
    const o = s.zone;
    o.x = z.x; o.z = z.z; o.r = z.r;
    o.nx = z.next.x; o.nz = z.next.z; o.nr = z.next.r;
    o.stage = z.stage; o.shrinking = z.shrinking;
    // Rounded so an unchanged deadline is not resent every patch.
    o.until = Math.round((Math.max(now, begun) + z.endsIn * 1000) / 100) * 100;
    if (s.phase === "playing" && mode.royale) this.runDrops(now, elapsed);
    if (s.phase !== "playing" || elapsed - this.zoneClock < 1) return;
    this.zoneClock = elapsed;
    const out = [...this.combatants.values()]
      .filter((c) => c.state.alive && c.move.mode === 0 && Math.hypot(c.move.x - z.x, c.move.z - z.z) > z.r)
      .sort((a, b) => a.state.hp - b.state.hp);
    for (const c of out) if (this.phase === "playing") this.hurt(c, z.dps, null, "zone", z.x, z.z);
  }

  /** Sends crates on their way and unpacks the ones that have reached the ground. */
  private runDrops(now: number, elapsed: number) {
    if (this.dropsAt.length && elapsed >= this.dropsAt[0]) { this.dropsAt.shift(); this.sendDrop(now); }
    for (const id of this.falling) {
      const d = this.state.drops.get(id)!;
      if (now < d.land) continue;
      this.falling = this.falling.filter((q) => q !== id);
      this.world.movers.push(crateBox(d));
      // The crates of the night and of flares come on top of the others and do not count among them.
      const kind = this.extra.get(id), last = !this.dropsAt.length && !this.falling.some((q) => !this.extra.has(q)), lying: string[] = [];
      const list = kind === "night" ? fillNightDrop(this.rng, this.guns) : kind ? fillFlareDrop(this.rng, this.guns) : fillDrop(this.rng, this.guns, last && !this.suited);
      if (list.some(([k]) => k === "ghillie")) this.suited = true;
      list.forEach(([k, n], i) => {
        const a = (i / list.length) * Math.PI * 2 + d.yaw, r = CRATE.half * 1.42 + 0.45;
        const lid = dropLoot(this.state, this.world, k, n, d.x + Math.cos(a) * r, d.y + 0.3, d.z + Math.sin(a) * r);
        this.crated.add(lid); lying.push(lid);
      });
      if (kind === "night") this.hoard = { id, loot: lying };
    }
  }
  /** Inside the next circle, so nobody has to choose between the crate and the zone. */
  private sendDrop(now: number, kind?: "night" | "flare", near?: ZoneCircle) {
    const z = this.state.zone, world = this.world;
    const at = near ? dropSpot(world, this.rng, near) : dropSpot(world, this.rng, { x: z.nx, z: z.nz, r: Math.max(30, z.nr) }) ?? dropSpot(world, this.rng, { x: z.x, z: z.z, r: z.r });
    if (!at) return false;
    const d = new DropState();
    d.x = at.x; d.y = at.y; d.z = at.z; d.yaw = this.rng.next() * Math.PI * 2; d.top = Math.max(at.y + 120, 190);
    d.at = now + DROP_LEAD_MS * TIME_SCALE; d.land = d.at + DROP_FALL_MS * TIME_SCALE; if (kind === "night") d.lit = Math.max(d.land, now + (PALE - dayOf(this.state, now).t) * this.state.duration * 60000);
    const id = String(++this.dropId); if (kind) this.extra.set(id, kind);
    this.state.drops.set(id, d); this.falling.push(id);
    return true;
  }

  private fire(c: Combatant, m: FireMsg) {
    const now = this.now, w = c.weapon, slot = c.inv.slots[c.inv.active];
    const d = m?.d;
    if (!Array.isArray(d) || d.length !== 3 || !d.every(Number.isFinite) || !Number.isFinite(m.t) || !Number.isInteger(m.s) || !Number.isFinite(m.yaw)) return;
    const len = Math.hypot(d[0], d[1], d[2]);
    if (len < 0.5 || len > 1.5) return;
    if (c.move.mode !== 0 || c.move.climb || c.move.swim || this.drives(c)) return;
    // Some slack absorbs packets that bunch up on their way; the average rate still holds. The shots of bots do not travel.
    const slack = c.state.bot ? 60 : 150;
    if (now < c.nextFire - slack) { c.invDirty = true; return; }
    if (w.ammo && c.reloadUntil) return;
    if (w.ammo && (!slot || slot.mag <= 0)) { c.invDirty = true; c.startReload(now); return; }
    c.nextFire = Math.max(c.nextFire, now - slack) + w.interval;
    if (c.healUntil) { c.healUntil = 0; c.invDirty = true; }
    if (c.busy) this.stopBusy(c);
    // Shooting ends spawn protection.
    if (c.state.safe) { c.state.safe = false; c.safeUntil = 0; }
    if (w.ammo && slot) { slot.mag--; c.invDirty = true; }

    const world = this.world, t = Math.max(now - MAX_REWIND_MS, Math.min(now, m.t));
    // A passenger sees their own vehicle as late as everybody else's, so they shoot from where they saw themselves.
    const o = shotOrigin(c.state.ride ? { ...c.move, ...c.poseAt(t) } : c.move, m.yaw);
    const aiming = !!(c.buttons & BTN.AIM);
    const spread = spreadFor(w, aiming, Math.hypot(c.move.vx, c.move.vz) * (c.state.ride ? 0.3 : 1), c.move.stance, !c.move.grounded, heatNow(w, c.heat, now - c.shotAt));
    c.heat = heatUp(w, heatNow(w, c.heat, now - c.shotAt)); c.shotAt = now;
    const targets = this.foesOf(c).filter((q) => q.move.mode !== MODE.PLANE).map((q) => ({ q, pose: q.poseAt(t) }));
    const ends: number[] = [], kinds: number[] = [];
    // Vehicles go back to where the shooter saw them, and nobody shoots the one they sit in.
    for (const v of this.garage.all.values()) v.rewind(t);
    world.skip = this.garage.of(c)?.hull ?? null;
    const dead = (this.dead?.all ?? []).filter((q) => q.hp > 0).map((q) => ({ q, pose: this.dead!.poseAt(q, t) })), felt = new Map<Zombie, { n: number; head: boolean; at: [number, number, number] }>();
    if (w.ammo) this.dead?.shot(c, now);
    const cans = [...this.state.loot.entries()].filter(([, l]) => l.kind === "fuelcan");
    const wood = new Map<number, number>(), cars = new Map<Vehicle, number>(), fuel = new Map<string, number>();
    const sum = new Map<Combatant, { body: number; head: number; at: [number, number, number] }>();
    for (const [dx, dy, dz] of pelletDirs(w, m.s, [d[0] / len, d[1] / len, d[2] / len], spread)) {
      let best = world.raycast(o[0], o[1], o[2], dx, dy, dz, w.range);
      let kind = best < w.range ? 1 : 0, hit: Combatant | null = null, head = false, corpse: Zombie | null = null;
      const door = world.hitDoor(), car = world.hitMover >= 0 ? this.garage.byHull(world.movers[world.hitMover]) : null;
      for (const { q, pose } of targets) {
        const h = world.hitPlayer(pose, o[0], o[1], o[2], dx, dy, dz);
        if (h && h.t < best) { best = h.t; hit = q; head = h.head; kind = 2; }
      }
      let can = "";
      for (const [id, l] of cans) {
        const cx = l.x - o[0], cy = l.y + 0.22 - o[1], cz = l.z - o[2], along = cx * dx + cy * dy + cz * dz;
        if (along > 0 && along < best && cx * cx + cy * cy + cz * cz - along * along < 0.065) { best = along; kind = 1; hit = null; can = id; }
      }
      for (const { q, pose } of dead) {
        const h = hitZombie(pose, o[0], o[1], o[2], dx, dy, dz);
        if (h && h.t < best) { best = h.t; hit = null; can = ""; corpse = q; head = h.head; kind = 2; }
      }
      // A bulb is thin glass: it breaks and the bullet flies on.
      if (w.ammo) this.lamps.forEach((l, i) => { if (hitLamp(l, o[0], o[1], o[2], dx, dy, dz) < best + 0.4) this.breakLamp(i); });
      const power = damageAt(w, best);
      if (corpse) { const e = felt.get(corpse) ?? { n: 0, head: false, at: [o[0] + dx * best, o[1] + dy * best, o[2] + dz * best] as [number, number, number] }; e.n += power * (head ? w.headMult : 1); e.head ||= head; felt.set(corpse, e); }
      else if (can) fuel.set(can, (fuel.get(can) ?? 0) + power);
      else if (!hit && door >= 0) wood.set(door, (wood.get(door) ?? 0) + power);
      else if (!hit && car) cars.set(car, (cars.get(car) ?? 0) + power);
      const at: [number, number, number] = [o[0] + dx * best, o[1] + dy * best, o[2] + dz * best];
      ends.push(...at.map((v) => Math.round(v * 100) / 100));
      kinds.push(kind);
      if (hit) {
        const e = sum.get(hit) ?? { body: 0, head: 0, at };
        const dmg = damageAt(w, best) * (head ? w.headMult : 1);
        if (head) e.head += dmg; else e.body += dmg;
        sum.set(hit, e);
      }
    }
    world.skip = null;
    for (const v of this.garage.all.values()) v.publish();
    const shot: ShotMsg = { id: c.state.id, w: w.id, o, e: ends, k: kinds };
    this.broadcast("shot", shot, { except: c.client });
    if (w.ammo) this.crewOfBots?.heard(c, o, [d[0] / len, d[1] / len, d[2] / len], ends[0] ?? 0);
    for (const [q, e] of sum) {
      if (!q.state.alive || this.phase !== "playing") continue;
      const was = q.move.down, dealt = this.hurt(q, e.body, c, w.id, c.move.x, c.move.z, e.head);
      if (dealt) c.client.send("hit", { dmg: dealt, head: e.head > 0, killed: !q.state.alive, down: q.move.down && !was, x: e.at[0], y: e.at[1], z: e.at[2] });
    }
    for (const [q, e] of felt) if (q.hp > 0) { if (this.waves) e.n = this.waves.power(c, q, e.n, !!w.ammo); const killed = this.dead!.hurt(q, e.n, c, now); if (killed) c.slain++; this.waves?.scored(c, q, killed, e.head ? "head" : "body"); c.client.send("hit", { dmg: Math.round(e.n), head: e.head, killed, zombie: true, x: e.at[0], y: e.at[1], z: e.at[2] }); }
    for (const [i, n] of wood) {
      this.wearDoor(i, n);
    }
    for (const [v, n] of cars) if (v.hp > 0) { this.hurtVehicle(v, n, c); c.client.send("hit", { dmg: Math.round(n), head: false, killed: v.hp <= 0, veh: true, x: v.drive.x, y: v.drive.y + 1, z: v.drive.z }); }
    for (const [id, n] of fuel) { const hp = (this.canHp.get(id) ?? CAN_HP) - n; this.canHp.set(id, hp); if (hp <= 0) this.popCan(id, c); }
    // Out of bullets with none in reserve: put up the fists.
  }

  private hurt(c: Combatant, amount: number, by: Combatant | null, src: KillCause, fx: number, fz: number, head = 0) {
    const s = c.state;
    if (by && by !== c && s.safe) return 0;
    if (!s.alive) return 0;
    if (this.waves && src === "zombie") { if (s.safe || c.windAt) return 0; if (hasPerk(s.perks, "skin")) amount *= 0.6; }
    if (by || src === "zombie" || src === "frag" || src === "fuelcan" || src === "vehicle") {
      // A light helmet does not stop a sniper bullet: where everybody has both, a hit in the head still ends it.
      if (head && this.state.mode === "sniper") s.helmet = 0;
      amount = soak(s, amount, head);
      // A piece that is used up falls off.
      if (!s.armor) s.vest = 0;
      if (!s.helmet) s.lid = 0;
    } else amount += head;
    const dealt = Math.min(s.hp, Math.max(1, Math.round(amount)));
    s.hp -= dealt; c.hurtAt = this.now;
    if (src === "zombie" && c.healUntil) { c.healUntil = 0; c.invDirty = true; }
    if (by && by !== c) { by.damage += dealt; if (s.bot) this.crewOfBots?.felt(c, by); if (c.healUntil) { c.healUntil = 0; c.invDirty = true; } }
    c.client.send("damage", { dmg: dealt, x: fx, z: fz, src: src === "zone" || src === "fall" || src === "bleed" || src === "water" || src === "zombie" ? src : src in BOOMS ? "boom" : src === "crash" ? "fall" : "gun" });
    if (s.hp <= 0) {
      if (this.canGoDown(c)) this.knock(c, by, src, head > 0);
      // Whoever knocked a player down gets the credit, however it ends.
      else this.eliminate(c, c.downBy ?? by, c.move.down && !by ? c.downWith : src, head > 0);
    }
    return dealt;
  }

  /** In a royale with teams a player goes down first, as long as somebody is left to pick them up. In zombie waves only a second wind does that. */
  private canGoDown(c: Combatant) {
    return this.mode.teams && !c.move.down && (this.waves ? hasPerk(c.state.perks, "wind") : this.mode.royale && [...this.combatants.values()].some((q) => q !== c && q.state.alive && !q.move.down && q.state.team === c.state.team));
  }
  private knock(c: Combatant, by: Combatant | null, weapon: KillCause, head: boolean) {
    if (c.state.ride) this.garage.leave(c);
    this.stopBusy(c);
    c.cancelActions();
    c.move.down = true; c.move.climb = false;
    c.downBy = by === c ? null : by; c.downWith = weapon; c.bleed = 0;
    c.state.hp = DOWN_HP; c.state.safe = false; c.state.help = 0;
    if (this.waves && hasPerk(c.state.perks, "wind")) { c.state.perks &= ~PERKS.wind.bit; c.windAt = this.now + WIND_MS; c.state.help = c.windAt; }
    c.invDirty = true;
    c.publish();
    this.broadcast("kill", { killer: c.downBy?.state.name ?? "", killerId: c.downBy?.state.id ?? "", victim: c.state.name, victimId: c.state.id, weapon, head, down: true, place: 0, back: 0 } satisfies KillMsg);
  }
  /** Knocked players whose whole team is down have nobody left to wait for. */
  private sweepTeams() {
    const teams = new Map<number, Combatant[]>(), up = new Set<number>();
    for (const c of this.combatants.values()) if (c.state.alive) { if (!c.move.down || c.windAt) up.add(c.state.team); else { const l = teams.get(c.state.team); if (l) l.push(c); else teams.set(c.state.team, [c]); } }
    for (const [t, team] of teams) {
      if (up.has(t)) continue;
      for (const c of team) if (this.phase === "playing") this.eliminate(c, c.downBy, c.downWith, false);
    }
  }

  private eliminate(c: Combatant, by: Combatant | null, weapon: KillCause, head: boolean) {
    const s = this.state, mode = this.mode;
    if (!c.state.alive) return;
    if (by === c || (by && this.friends(by, c))) by = null;
    if (c.state.ride) this.garage.leave(c);
    this.stopBusy(c);
    // Whoever was helping them stops.
    for (const q of this.combatants.values()) if (q.busy?.k === "revive" && q.busy.id === c.state.id) this.stopBusy(q);
    c.state.help = 0;
    c.state.alive = false;
    c.state.hp = 0;
    c.state.safe = false;
    c.state.deaths++;
    c.state.fell = this.now;
    c.cancelActions();
    const back = mode.respawns && weapon !== "left" ? RESPAWN_S * 1000 : 0;
    const place = mode.respawns ? 0 : s.alive;
    if (by) this.reward(by);
    if (back) c.state.backAt = this.now + back;
    if (place) this.settle(c, place);
    // Returning players stay in the count.
    if (!back) s.alive--;
    if (mode.royale) spillInventory(s, this.world, c);
    else if (s.mode === "sniper") {
      const id = leaveRounds(s, this.world, c);
      if (id) this.litter.push([id, this.now + SNIPER_DROPPED_MS]);
    } else if (s.mode !== "gungame" && !this.waves) {
      const g = c.inv.slots[c.inv.active] ?? c.inv.slots[0];
      if (g && isWeapon(g.w)) this.litter.push([dropLoot(s, this.world, g.w, Math.max(g.mag, 1), c.move.x, c.move.y, c.move.z), this.now + DROPPED_MS]);
    }
    this.broadcast("kill", {
      killer: by?.state.name ?? "", killerId: by?.state.id ?? "", victim: c.state.name, victimId: c.state.id, weapon, head, down: false, place: isCoop(mode) ? 0 : place, back,
    } satisfies KillMsg);
    if (!mode.respawns) {
      const left = mode.teams ? new Set([...this.combatants.values()].filter((q) => q.state.alive).map((q) => q.state.team)).size : s.alive;
      // Everybody left the hospital, but may come back: the match waits for them.
      if (this.waves && weapon === "left" && !this.inside.some((q) => q !== c)) return;
      if (left <= (this.solo ? 0 : 1)) this.finish("last");
      return;
    }
    if (this.goal && by && (mode.teams ? this.teamScore(by.state.team) : by.state.score) >= this.goal) this.finish("score");
  }

  /** What an elimination is worth in this mode. */
  private reward(by: Combatant) {
    const s = this.state, p = by.state;
    p.kills++;
    // Hold the zone pays for holding it, not for kills.
    if (s.mode === "hold") return;
    p.score++;
    // In the gun game a team is as far as its best player.
    if (this.mode.teams) s.scores[p.team] = s.mode === "gungame" ? Math.max(this.teamScore(p.team), p.score) : this.teamScore(p.team) + 1;
    if (!p.alive) return;
    if (s.mode === "gungame" && p.score < this.ladder.length) {
      by.cancelActions();
      const g = this.ladder[p.score];
      by.inv.slots[0] = { w: g, mag: WEAPONS[g].mag };
      by.inv.active = 0;
      by.nextFire = this.now + 250;
      by.invDirty = true;
      by.publish();
    }
  }

  private aloneAt = 0; private emptyAt = 0; private roomEmpty = 0;
  /** Ends a match that has nobody left in it, without a winner. The room goes back to its lobby. */
  private abandon() {
    for (const c of [...this.combatants.values()]) if (c.away && !c.state.connected) { c.state.alive = false; this.forget(c); }
    this.toLobby();
  }
  /** Keeps a match going for a while when players are missing, then ends it. */
  private waitForPlayers(now: number) {
    if (this.mode.royale && this.shut) for (const c of [...this.combatants.values()]) if (c.away && this.live) { if (c.state.connected) this.drop(c); else this.forget(c); }
    if (!this.live) return;
    if (this.attended) this.emptyAt = 0;
    else if (!this.emptyAt) this.emptyAt = now;
    else if (now - this.emptyAt > ALONE_MS * WAIT_SCALE) { this.abandon(); return; }
    if (this.solo || !this.mode.respawns) return;
    const here = this.inside;
    if (!here.length) { this.aloneAt = 0; return; }
    if (new Set(here.map((c) => (this.mode.teams ? c.state.team : c.state.id))).size > 1) this.aloneAt = 0;
    else if (!this.aloneAt) { this.aloneAt = now; for (const c of here) c.client.send("notice", "No opponents left. The match waits 2 minutes for them to come back"); }
    else if (now - this.aloneAt > ALONE_MS * WAIT_SCALE) this.finish("left");
  }

  /** Copies the running totals into the row that ends up on the scoreboard. */
  private record(c: Combatant) {
    const r = this.roster.get(c.state.id);
    if (!r) return null;
    r.kills = c.state.kills; r.deaths = c.state.deaths; r.score = c.state.score; r.damage = c.damage; r.zombies = c.slain;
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
    if (!mode.respawns && mode.teams) {
      // One team is still standing, or the timer decides by eliminations.
      const alive = Array.from({ length: mode.sides }, (_, t) => [...this.combatants.values()].filter((c) => c.state.alive && c.state.team === t).length), most = Math.max(...alive);
      if (most && (alive.filter((n) => n).length === 1 || (why === "time" && alive.filter((n) => n === most).length === 1))) team = alive.indexOf(most);
      // With more than two teams, the ones that lasted longer come first.
      const last = (t: number) => (mode.sides > 2 ? Math.min(...rows.filter((r) => r.team === t).map((r) => r.place)) : 0), held = new Map(rows.map((r) => [r.team, last(r.team)]));
      rows.sort((a, b) => (team >= 0 ? Number(b.team === team) - Number(a.team === team) : 0) || held.get(a.team)! - held.get(b.team)! || a.team * Number(mode.sides > 2) - b.team * Number(mode.sides > 2) || byRank(a, b));
      rows.forEach((r, i) => { r.place = i + 1; });
    } else if (!mode.respawns) {
      // Last one standing. When the timer ends it, survivors are ranked by kills.
      const left = rows.filter((r) => !r.place).sort(byRank);
      left.forEach((r, i) => { r.place = i + 1; });
      rows.sort((a, b) => a.place - b.place);
      if (left.length === 1 || (left.length > 1 && byRank(left[0], left[1]) !== 0)) win = left[0];
    } else {
      rows.sort((a, b) => (mode.teams ? this.teamScore(b.team) - this.teamScore(a.team) || a.team - b.team : 0) || byRank(a, b));
      rows.forEach((r, i) => { r.place = i + 1; });
      const inside = new Set(this.inside.map((c) => c.state.id)), present = rows.filter((r) => inside.has(r.id));
      if (mode.teams) { const best = Math.max(...s.scores), top = [...s.scores.keys()].filter((t) => s.scores[t] === best); team = why === "left" ? (present[0]?.team ?? -1) : top.length === 1 ? top[0] : -1; }
      else if (why === "left") win = present[0];
      else if (rows[0]?.score && (!rows[1] || byRank(rows[0], rows[1]) !== 0)) win = rows[0];
    }
    if (this.waves) { team = why === "score" ? 0 : -1; rows.sort((a, b) => b.zombies - a.zombies || b.damage - a.damage); rows.forEach((r, i) => { r.place = i + 1; }); }
    s.phase = "ended";
    this.endedAt = this.now;
    for (const p of s.players.values()) p.backAt = 0;
    const result: ResultMsg = {
      mode: mode.id, squad: s.squad, winner: team >= 0 ? teamName(team) : win?.name ?? "", winnerId: win?.id ?? "", team, teamScores: [...s.scores], why, goal: this.goal, ...(this.waves && { wave: s.wave.n }),
      duration: Math.max(0, this.now - s.startAt), rows,
    };
    this.broadcast("result", result);
    // Whoever is still away has missed it, and their place in the room is free again.
    for (const c of [...this.combatants.values()]) if (c.away && !c.state.connected) this.forget(c);
  }
  private teamScore(t: number) { return this.state.scores[t] ?? 0; }

  private toLobby() {
    const s = this.state;
    s.phase = "lobby"; this.emptyAt = this.aloneAt = 0;
    for (const c of this.combatants.values()) c.away = false;
    s.alive = 0;
    s.endAt = 0;
    s.loot.clear(); s.doors.clear(); s.broken.clear(); s.dark.clear(); s.bodies.clear(); s.vehicles.clear(); s.smokes.clear(); s.drops.clear(); s.flares.clear(); s.towers.clear();
    this.room = null; this.nades = []; this.due = []; this.dead = this.waves = null; this.lamps = [];
    Object.assign(s.wave, { n: 0, left: 0, at: 0, boss: 0, power: false, by: "", gun: "", out: 0, double: 0, onehit: 0 }); s.wave.boons.clear(); s.wave.boards.clear();
    for (const p of s.players.values()) { p.inMatch = p.out = p.tow = false; p.lead = ""; p.alive = false; p.ready = p.bot; p.hp = MAX_HP; p.armor = p.helmet = p.vest = p.lid = 0; p.suit = p.lamp = false; p.ride = ""; p.help = p.hunt = 0; p.weapon = "fists"; p.flags = 0; p.backAt = 0; p.safe = false; p.points = p.slain = p.perks = 0; }
    this.staff();
  }
}
