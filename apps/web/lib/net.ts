import type { Held as InHand } from "./throwables";
import { type AirDrop, type Flare, type Flight } from "@dropzone/shared";
import { input } from "@/game/systems/input";
import type { Client, Room } from "@colyseus/sdk";
import {
  CODE_ALPHABET, CODE_LENGTH, LEAVE_KICKED, LEAVE_MOVED, SEAT_HEADER, PROTOCOL, ROOM_NAME, SERVER_ERR,
  type RecallTower, type AckMsg, type BoomMsg, type NadeMsg, type KnifeMsg, type SpitMsg, type VehicleKind, type DamageMsg, type HitMsg, type GameModeId, type InvMsg, type MatchSettings, type SpawnMsg, type JoinErrorCode, type KillMsg, type PickedMsg, type ResultMsg, type RoomInfo, type ShotMsg,
} from "@dropzone/shared";
import { useGame, type LobbyInfo } from "@/stores/game";
import { useSettings } from "@/stores/settings";

// Without the variable, assume the game server runs beside the page. That covers localhost and a phone on the same Wi-Fi.
const local = typeof window === "undefined" ? "http://localhost:2567" : `http://${window.location.hostname}:2567`;
/** Accepts the address with or without a scheme. A value that is no address at all must not take the whole page down. */
function serverUrl(raw: string | undefined) {
  const v = (raw ?? "").trim().replace(/^ws/, "http").replace(/\/+$/, "");
  if (!v) return local;
  const url = /^https?:\/\//.test(v) ? v : `https://${v}`;
  if (URL.canParse(url)) return url;
  console.error("NEXT_PUBLIC_GAME_SERVER_URL is not a valid address:", raw);
  return local;
}
export const SERVER_URL = serverUrl(process.env.NEXT_PUBLIC_GAME_SERVER_URL);
/** The server answers a ping every two seconds. This long without a word means the connection is gone. */
const SILENCE_MS = 7000;
/** The close code after which the library connects again by itself (CloseCode.MAY_TRY_RECONNECT). */
const TRY_AGAIN = 4010;
const TOKEN_KEY = "dropzone-session";

/** The parts of the synced state the client reads. Mirrors apps/server/src/schemas/state.ts. */
export interface NetPlayer {
  id: string; name: string; /** played by the computer */ bot: boolean; slot: number; woman: boolean; look: number; ready: boolean; loaded: boolean; connected: boolean; inMatch: boolean; /** in the lobby while the match goes on */ out: boolean; alive: boolean;
  /** whom this player jumps from the plane with (their own id when they lead, "" alone), and whether that one flies for them now */
  lead: string; tow: boolean;
  x: number; y: number; z: number; yaw: number; pitch: number; hp: number; armor: number; helmet: number; weapon: string; flags: number; kills: number;
  deaths: number; score: number; team: number; backAt: number; /** room time of the last elimination */ fell: number; safe: boolean;
  /** worn vest and helmet: 0 none, 1 light, 2 heavy */
  vest: number; lid: number; suit: boolean; /** head lamp or headlights on */ lamp: boolean;
  /** vehicle and seat, empty on foot */
  ride: string; seat: number;
  /** when the revive under way is done, 0 without one */
  help: number;
  /** zombie nights: 2 while a zombie is on to them, 1 while they only search */
  hunt: number;
  /** zombie waves: points to spend, the dead put down, and machines used (see PERKS) */
  points: number; slain: number; perks: number;
  /** thrown thing or flare gun in hand instead of the weapon, or "", and whether the arm is back */
  held: "" | InHand; cook: boolean;
}
export interface NetVehicle { kind: VehicleKind; x: number; y: number; z: number; yaw: number; pitch: number; roll: number; steer: number; speed: number; hp: number; fuel: number; wreck: boolean; /** room time until which its alarm goes, or 0 */ alarm: number; s0: string; s1: string; s2: string; s3: string }
export interface NetSmoke { x: number; y: number; z: number; at: number }
export interface NetLoot { kind: string; n: number; x: number; y: number; z: number }
export interface NetState extends MatchSettings {
  code: string; phase: LobbyInfo["phase"]; endAt: number; /** points of every team */ scores: number[]; hostId: string; time: number; startAt: number; alive: number;
  zone: { x: number; z: number; r: number; nx: number; nz: number; nr: number; stage: number; shrinking: boolean; until: number };
  hold: { x: number; y: number; z: number; r: number; team: number; fight: boolean; left: number };
  flight: Flight;
  players: Map<string, NetPlayer>;
  loot: Map<string, NetLoot>;
  /** doors that are not shut */
  doors: Map<string, number>;
  /** light wooden things that broke, by number */
  broken: Map<string, number>;
  /** lamps that were shot out, by number */
  dark: Map<string, number>;
  /** zombies that were killed, by number: see `unpackBody` */
  bodies: Map<string, string>;
  vehicles: Map<string, NetVehicle>;
  smokes: Map<string, NetSmoke>;
  drops: Map<string, AirDrop>;
  flares: Map<string, Flare>;
  /** recall towers, empty without them */
  towers: Map<string, RecallTower>;
  wave: NetWave;
}

/** Zombie waves. Everything is 0 or empty in other modes. */
export interface NetWave {
  /** the wave that is on or comes next, how many of it are left, and room time at which it begins, 0 while it is on */
  n: number; left: number; at: number;
  /** health of the warden in percent, 0 without one */
  boss: number; power: boolean; /** boards on every window */ boards: ArrayLike<number>;
  /** the supply crate: its place, who paid, what it found and since when it is held out */
  crate: number; by: string; gun: string; out: number;
  /** room time until which points count twice, and until which one hit is enough */
  double: number; onehit: number;
  boons: Map<string, { k: string; x: number; y: number; z: number; until: number }>;
}

/** Whether a recall tower is left that nobody has used. */
export const canRecall = (s: NetState) => [...s.towers.values()].some((t) => !t.until);
/** Dead team mates a recall tower could bring back. */
export const fallenMates = (s: NetState, me: NetPlayer) => (s.towers.size ? [...s.players.values()].filter((p) => p.id !== me.id && p.team === me.team && !p.alive && p.inMatch && p.connected && !p.out) : []);

/** What the running match needs to hear about. Implemented by game/systems/session.ts. */
export interface NetEvents {
  state(s: NetState): void;
  ack(m: AckMsg): void;
  inv(m: InvMsg): void;
  shot(m: ShotMsg): void;
  hit(m: HitMsg): void;
  damage(m: DamageMsg): void;
  kill(m: KillMsg): void;
  spawn(m: SpawnMsg): void;
  result(m: ResultMsg): void;
  picked(m: PickedMsg): void;
  nade(m: NadeMsg): void; knife(m: KnifeMsg): void; spit(m: SpitMsg): void;
  boom(m: BoomMsg): void; help(id: string): void; mark(m: [string, number, number] | [string]): void;
  emote(id: string, k: number): void;
  hear(m: Uint8Array): void; boon(k: string): void;
  reset(): void;
}

const ERRORS: Record<JoinErrorCode | "OUTDATED", string> = {
  INVALID: `Room codes are ${CODE_LENGTH} letters. Check it and try again.`,
  NOT_FOUND: "No room has that code. It may have closed when everyone left.",
  FULL: "That room already has ten players.",
  STARTED: "That match has already started. Try again in a moment.",
  OUTDATED: "The game server is running a different version from this page. Reload; if that does not help, the server still has to be updated.",
  UNREACHABLE: "Can't reach the game server. It may be waking up, so try again in half a minute.",
};

class Net {
  room: Room<any, any> | null = null;
  events: NetEvents | null = null;
  ping = 0;
  private sdk: Promise<Client> | null = null;
  /** The network library is not needed to show the menu, so it comes after it. */
  client() {
    const p = (this.sdk ??= (async () => { const { Client } = await import("@colyseus/sdk"); return new Client(SERVER_URL); })());
    p.catch(() => { this.sdk = null; });
    return p;
  }
  private lobbyKey = "";
  private pinger: ReturnType<typeof setInterval> | null = null;
  /** when the server was last heard, and when that was last looked at */
  private heard = 0; private looked = 0;

  get state(): NetState | null { return this.room ? (this.room.state as unknown as NetState) : null; }
  get id() { return this.room?.sessionId ?? ""; }
  /** The room plays, but this player is not part of it now: they are in its lobby. */
  get waiting() { const s = this.state, me = s?.players?.get(this.id); return !!s && !!me && s.phase !== "lobby" && (!me.inMatch || me.out); }
  /** What goes on for this player. The room itself can be further. */
  get phase(): LobbyInfo["phase"] { return this.waiting ? "lobby" : this.state?.phase ?? "lobby"; }
  get isHost() { return !!this.room && this.state?.hostId === this.id; }
  /**
   * What cannot be sent now is dropped. The library would keep it and send it after a reconnect, and old inputs with their high
   * numbers would make the server ignore every new one, whose numbers start over.
   */
  send(type: string, payload?: unknown) { if (this.room?.connection.isOpen) this.room.send(type, payload as any); }

  /**
   * Wakes a sleeping server, and finds out early when it runs an older release than the page. The two are deployed
   * separately, and without this check a stale server just looks like a broken game.
   */
  async probe(): Promise<boolean> {
    try {
      const r = await fetch(`${SERVER_URL}/health`, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) return true;
      const same = ((await r.json()) as { version?: number }).version === PROTOCOL;
      if (!same) this.fail("OUTDATED");
      return same;
    } catch { return true; /* unreachable is reported when joining */ }
  }

  async create(settings: MatchSettings) {
    const seat = newSeat();
    await this.enter("Creating room", async () => (await this.client()).create(ROOM_NAME, { ...who(), ...settings, seat }), seat);
  }

  async join(raw: string) {
    const code = raw.trim().toUpperCase();
    if (code.length !== CODE_LENGTH || [...code].some((c) => !CODE_ALPHABET.includes(c))) return this.fail("INVALID");
    const held = savedSeat(), mine = held?.code === code ? held.seat : null, seat = { now: newSeat() };
    await this.enter("Joining room", async () => {
      // Ask over plain HTTP first: it separates "no such room" from "server unreachable".
      const res = await askRoom(code, mine);
      if (res.status === 404) throw new Refusal("NOT_FOUND");
      if (!res.ok) throw new Refusal("UNREACHABLE");
      const info = (await res.json()) as RoomInfo;
      // Whoever is part of the running match goes back into it. Everybody else comes to the lobby of the room.
      if (info.started && mine && info.back !== null) seat.now = mine;
      else if (info.players >= info.max) throw new Refusal("FULL");
      return (await this.client()).joinById(code, { ...who(), seat: seat.now, old: mine });
    }, () => seat.now);
  }

  /** The room this player left or lost, as long as it is open, and whether they can get back into its match. */
  async comeback(): Promise<{ code: string; mode: GameModeId; match: boolean; until: number; players: number } | null> {
    const held = savedSeat();
    if (!held) return null;
    const res = await askRoom(held.code, held.seat);
    const info = res.ok ? ((await res.json()) as RoomInfo) : null;
    if (!info) { if (res.status === 404) dropSeat(); return null; }
    return { code: held.code, mode: info.mode, match: info.back !== null, until: info.back ? Date.now() + info.back : 0, players: info.players };
  }

  /** After a page refresh, slip back into the seat the server is holding. */
  async resume(): Promise<boolean> {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!token) return false;
    sessionStorage.removeItem(TOKEN_KEY);
    try {
      useGame.getState().set({ busy: "Rejoining your room" });
      this.bind(await (await this.client()).reconnect(token), savedSeat()?.seat);
      return true;
    } catch {
      return false;
    } finally {
      useGame.getState().set({ busy: null });
    }
  }

  /** Out of the match, into the lobby of the same room. */
  toLobby() { this.send("out"); }

  /** Out of the room. The menu keeps the way back into it for as long as it is open. */
  async leave() {
    const r = this.room;
    this.clear();
    useGame.getState().set({ screen: "menu", lobby: null, result: null, dead: null, paused: false, mapOpen: false, kitOpen: false, error: null });
    await r?.leave().catch(() => {});
  }

  private async enter(label: string, open: () => Promise<Room<any, any>>, seat: string | (() => string)) {
    const g = useGame.getState();
    if (g.busy) return;
    g.set({ busy: label, error: null });
    try {
      if (!(await this.probe())) throw new Refusal("OUTDATED");
      this.bind(await open(), typeof seat === "string" ? seat : seat());
    } catch (e) {
      const code = (e as { code?: number }).code;
      if (e instanceof Refusal) this.fail(e.why);
      else if (code === SERVER_ERR.FULL) this.fail("FULL");
      else if (code === SERVER_ERR.STARTED) this.fail("STARTED");
      else if (typeof code === "number" && code >= 520 && code < 530) this.fail("NOT_FOUND");
      else this.fail("UNREACHABLE");
    } finally {
      useGame.getState().set({ busy: null });
    }
  }
  private fail(why: keyof typeof ERRORS) { useGame.getState().set({ error: ERRORS[why] }); }

  private bind(room: Room<any, any>, seat?: string) {
    this.clear();
    this.room = room;
    if (seat) keepSeat({ code: room.roomId, seat });
    const g = useGame.getState();
    g.set({ me: room.sessionId, screen: "lobby", result: null, dead: null, link: "ok", invite: null, error: null });
    // Friends often share the address bar, so keep it a working invite link without reloading the page.
    window.history.replaceState(null, "", `/join/${room.roomId}`);
    const save = () => sessionStorage.setItem(TOKEN_KEY, room.reconnectionToken);
    save();
    // What happens in a match does not concern somebody in the lobby.
    const ev = () => (this.waiting ? null : this.events);
    room.reconnection.minUptime = 1000;
    room.reconnection.maxRetries = 15;
    room.reconnection.maxDelay = 4000;
    room.onStateChange(() => { this.heard = performance.now(); this.syncLobby(); if (this.state) this.events?.state(this.state); });
    room.onMessage("ack", (m: AckMsg) => ev()?.ack(m));
    room.onMessage("inv", (m: InvMsg) => ev()?.inv(m));
    room.onMessage("shot", (m: ShotMsg) => ev()?.shot(m));
    room.onMessage("hit", (m: HitMsg) => ev()?.hit(m));
    room.onMessage("damage", (m: DamageMsg) => ev()?.damage(m));
    room.onMessage("kill", (m: KillMsg) => ev()?.kill(m));
    room.onMessage("spawn", (m: SpawnMsg) => ev()?.spawn(m));
    room.onMessage("result", (m: ResultMsg) => ev()?.result(m));
    room.onMessage("picked", (m: PickedMsg) => ev()?.picked(m));
    room.onMessage("spit", (m: SpitMsg) => ev()?.spit(m));
    room.onMessage("knife", (m: KnifeMsg) => ev()?.knife(m));
    room.onMessage("nade", (m: NadeMsg) => ev()?.nade(m));
    room.onMessage("boom", (m: BoomMsg) => ev()?.boom(m));
    room.onMessage("help", (id: string) => ev()?.help(id));
    room.onMessage("mark", (m: [string, number, number] | [string]) => ev()?.mark(m));
    room.onMessage("boon", (k: string) => ev()?.boon(k));
    room.onMessage("dead", (m: Uint8Array) => ev()?.hear(m));
    room.onMessage("emote", ([id, k]: [string, number]) => ev()?.emote(id, k));
    room.onMessage("recalled", (t: string) => useGame.getState().toast(t, "good"));
    room.onMessage("notice", (t: string) => useGame.getState().toast(t, "bad"));
    room.onMessage("pong", (t: number) => { this.heard = performance.now(); this.ping = Math.round(performance.now() - t); });
    room.onDrop(() => useGame.getState().set({ link: "dropped" }));
    room.onReconnect(() => { room.reconnection.enqueuedMessages = []; this.heard = performance.now(); save(); this.events?.reset(); useGame.getState().set({ link: "ok" }); });
    room.onLeave((code) => {
      if (this.room !== room) return;
      this.clear();
      if (code === LEAVE_KICKED || code === LEAVE_MOVED) dropSeat(code === LEAVE_MOVED);
      useGame.getState().set({
        screen: "menu", lobby: null, result: null, dead: null, paused: false, kitOpen: false, link: "ok",
        error: code === LEAVE_KICKED ? "The host removed you from the room." : code === LEAVE_MOVED ? "You are playing this match in another window now." : "You lost connection to the room.",
      });
    });
    this.heard = this.looked = performance.now();
    this.pinger = setInterval(() => {
      const now = performance.now();
      // The page itself was asleep or busy: give the server a moment to be heard first.
      if (now - this.looked > 4000) this.heard = Math.max(this.heard, now - 3500);
      this.looked = now;
      if (!room.connection.isOpen) return;
      // A phone that changes networks keeps a dead connection open for minutes. Nobody answers on it, so a new one is made.
      if (now - this.heard > SILENCE_MS) { this.heard = now; room.connection.close(TRY_AGAIN); return; }
      room.send("ping", now);
    }, 2000);
    this.syncLobby();
  }

  private clear() {
    if (this.pinger) clearInterval(this.pinger);
    this.pinger = null;
    this.room = null;
    this.lobbyKey = "";
    this.events?.reset();
    sessionStorage.removeItem(TOKEN_KEY);
    input.unlock();
    window.history.replaceState(null, "", "/");
  }

  /** Copies lobby-level data into React state, only when it changed. */
  private syncLobby() {
    const s = this.state;
    if (!s?.players) return;
    const players = [...s.players.values()].map(({ id, name, bot, slot, woman, look, ready, connected, loaded, team, inMatch, out }) => ({ id, name, bot, slot, woman, look, ready, connected, loaded, team, playing: s.phase !== "lobby" && inMatch && !out }));
    const me = s.players.get(this.id), running = s.phase !== "lobby";
    const { map, size, mode, duration, target, squad, zombies, recall, bots, skill } = s;
    const lobby: LobbyInfo = { code: s.code, phase: this.phase, running, back: running && !!me?.inMatch && me.out && s.phase !== "ended", map, size, mode, duration, target, squad, zombies, recall, bots, skill, hostId: s.hostId, players };
    const k = JSON.stringify(lobby);
    if (k === this.lobbyKey) return;
    this.lobbyKey = k;
    useGame.getState().set({ lobby });
  }
}
/** What a room is told about whoever enters it. */
const who = () => { const { nickname, woman, look, kit } = useSettings.getState(); return { nickname, woman, look, kit }; };
/**
 * The seat in the room: a random word that only this browser and the server know. Whoever has it can go back to the running match.
 * Each tab keeps its own, and the latest one is also kept for a page that was closed.
 */
interface Held { code: string; seat: string }
const SEAT_KEY = "dropzone:seat";
const newSeat = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
function savedSeat(): Held | null {
  try { const v = JSON.parse(sessionStorage.getItem(SEAT_KEY) ?? localStorage.getItem(SEAT_KEY) ?? "null") as Held | null; return v?.code && v.seat ? v : null; } catch { return null; }
}
function keepSeat(h: Held) { try { const v = JSON.stringify(h); sessionStorage.setItem(SEAT_KEY, v); localStorage.setItem(SEAT_KEY, v); } catch { /* storage is off: rejoining is not possible then */ } }
/** `here` forgets it in this tab only: another one has taken it over. */
function dropSeat(here = false) { try { const own = savedSeat(); sessionStorage.removeItem(SEAT_KEY); if (!here && own && (JSON.parse(localStorage.getItem(SEAT_KEY) ?? "null") as Held | null)?.seat === own.seat) localStorage.removeItem(SEAT_KEY); } catch { /* as above */ } }
const askRoom = (code: string, seat: string | null) => fetch(`${SERVER_URL}/rooms/${code}`, { signal: AbortSignal.timeout(20000), headers: seat ? { [SEAT_HEADER]: seat } : undefined });
class Refusal extends Error { constructor(public why: keyof typeof ERRORS) { super(why); } }

export const net = new Net();
