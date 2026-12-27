import { type AirDrop, type Flight } from "@dropzone/shared";
import { input } from "@/game/systems/input";
import type { Client, Room } from "@colyseus/sdk";
import {
  CODE_ALPHABET, CODE_LENGTH, LEAVE_KICKED, PROTOCOL, ROOM_NAME, SERVER_ERR,
  type AckMsg, type BoomMsg, type NadeMsg, type VehicleKind, type DamageMsg, type HitMsg, type InvMsg, type MatchSettings, type SpawnMsg, type JoinErrorCode, type KillMsg, type PickedMsg, type ResultMsg, type RoomInfo, type ShotMsg,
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
const TOKEN_KEY = "dropzone-session";

/** The parts of the synced state the client reads. Mirrors apps/server/src/schemas/state.ts. */
export interface NetPlayer {
  id: string; name: string; slot: number; woman: boolean; ready: boolean; loaded: boolean; connected: boolean; inMatch: boolean; alive: boolean;
  x: number; y: number; z: number; yaw: number; pitch: number; hp: number; armor: number; helmet: number; weapon: string; flags: number; kills: number;
  deaths: number; score: number; team: number; backAt: number; safe: boolean;
  /** worn vest and helmet: 0 none, 1 light, 2 heavy */
  vest: number; lid: number; suit: boolean;
  /** vehicle and seat, empty on foot */
  ride: string; seat: number;
  /** when the revive under way is done, 0 without one */
  help: number;
}
export interface NetVehicle { kind: VehicleKind; x: number; y: number; z: number; yaw: number; pitch: number; roll: number; steer: number; speed: number; hp: number; fuel: number; wreck: boolean; s0: string; s1: string; s2: string; s3: string }
export interface NetSmoke { x: number; y: number; z: number; at: number }
export interface NetLoot { kind: string; n: number; x: number; y: number; z: number }
export interface NetState extends MatchSettings {
  code: string; phase: LobbyInfo["phase"]; endAt: number; teamA: number; teamB: number; hostId: string; time: number; startAt: number; alive: number;
  zone: { x: number; z: number; r: number; nx: number; nz: number; nr: number; stage: number; shrinking: boolean; until: number };
  hold: { x: number; y: number; z: number; r: number; team: number; fight: boolean; until: number };
  flight: Flight;
  players: Map<string, NetPlayer>;
  loot: Map<string, NetLoot>;
  /** doors that are not shut */
  doors: Map<string, number>;
  /** light wooden things that broke, by number */
  broken: Map<string, number>;
  vehicles: Map<string, NetVehicle>;
  smokes: Map<string, NetSmoke>;
  drops: Map<string, AirDrop>;
}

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
  nade(m: NadeMsg): void;
  boom(m: BoomMsg): void; help(id: string): void; mark(m: [string, number, number] | [string]): void;
  emote(id: string, k: number): void;
  reset(): void;
}

const ERRORS: Record<JoinErrorCode | "OUTDATED", string> = {
  INVALID: `Room codes are ${CODE_LENGTH} letters and numbers. Check it and try again.`,
  NOT_FOUND: "No room has that code. It may have closed when everyone left.",
  FULL: "That room already has six players.",
  STARTED: "That match has already started. Ask your friends to invite you to the next one.",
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

  get state(): NetState | null { return this.room ? (this.room.state as unknown as NetState) : null; }
  get id() { return this.room?.sessionId ?? ""; }
  get isHost() { return !!this.room && this.state?.hostId === this.id; }
  send(type: string, payload?: unknown) { this.room?.send(type, payload as any); }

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
    await this.enter("Creating room", async () => (await this.client()).create(ROOM_NAME, { ...who(), ...settings }));
  }

  async join(raw: string) {
    const code = raw.trim().toUpperCase();
    if (code.length !== CODE_LENGTH || [...code].some((c) => !CODE_ALPHABET.includes(c))) return this.fail("INVALID");
    await this.enter("Joining room", async () => {
      // Ask over plain HTTP first: it separates "no such room" from "server unreachable".
      const res = await fetch(`${SERVER_URL}/rooms/${code}`, { signal: AbortSignal.timeout(20000) });
      if (res.status === 404) throw new Refusal("NOT_FOUND");
      if (!res.ok) throw new Refusal("UNREACHABLE");
      const info = (await res.json()) as RoomInfo;
      if (info.started) throw new Refusal("STARTED");
      if (info.players >= info.max) throw new Refusal("FULL");
      return (await this.client()).joinById(code, who());
    });
  }

  /** After a page refresh, slip back into the seat the server is holding. */
  async resume(): Promise<boolean> {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!token) return false;
    sessionStorage.removeItem(TOKEN_KEY);
    try {
      useGame.getState().set({ busy: "Rejoining your room" });
      this.bind(await (await this.client()).reconnect(token));
      return true;
    } catch {
      return false;
    } finally {
      useGame.getState().set({ busy: null });
    }
  }

  async leave() {
    const r = this.room;
    this.clear();
    useGame.getState().set({ screen: "menu", lobby: null, result: null, dead: null, paused: false, mapOpen: false, kitOpen: false, error: null });
    await r?.leave().catch(() => {});
  }

  private async enter(label: string, open: () => Promise<Room<any, any>>) {
    const g = useGame.getState();
    if (g.busy) return;
    g.set({ busy: label, error: null });
    try {
      if (!(await this.probe())) throw new Refusal("OUTDATED");
      this.bind(await open());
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

  private bind(room: Room<any, any>) {
    this.clear();
    this.room = room;
    const g = useGame.getState();
    g.set({ me: room.sessionId, screen: "lobby", result: null, dead: null, link: "ok", invite: null, error: null });
    // Friends often share the address bar, so keep it a working invite link without reloading the page.
    window.history.replaceState(null, "", `/join/${room.roomId}`);
    const save = () => sessionStorage.setItem(TOKEN_KEY, room.reconnectionToken);
    save();
    const ev = () => this.events;
    room.reconnection.minUptime = 1000;
    room.reconnection.maxRetries = 12;
    room.reconnection.maxDelay = 4000;
    room.onStateChange(() => { this.syncLobby(); if (this.state) ev()?.state(this.state); });
    room.onMessage("ack", (m: AckMsg) => ev()?.ack(m));
    room.onMessage("inv", (m: InvMsg) => ev()?.inv(m));
    room.onMessage("shot", (m: ShotMsg) => ev()?.shot(m));
    room.onMessage("hit", (m: HitMsg) => ev()?.hit(m));
    room.onMessage("damage", (m: DamageMsg) => ev()?.damage(m));
    room.onMessage("kill", (m: KillMsg) => ev()?.kill(m));
    room.onMessage("spawn", (m: SpawnMsg) => ev()?.spawn(m));
    room.onMessage("result", (m: ResultMsg) => ev()?.result(m));
    room.onMessage("picked", (m: PickedMsg) => ev()?.picked(m));
    room.onMessage("nade", (m: NadeMsg) => ev()?.nade(m));
    room.onMessage("boom", (m: BoomMsg) => ev()?.boom(m));
    room.onMessage("help", (id: string) => ev()?.help(id));
    room.onMessage("mark", (m: [string, number, number] | [string]) => ev()?.mark(m));
    room.onMessage("emote", ([id, k]: [string, number]) => ev()?.emote(id, k));
    room.onMessage("notice", (t: string) => useGame.getState().toast(t, "bad"));
    room.onMessage("pong", (t: number) => { this.ping = Math.round(performance.now() - t); });
    room.onDrop(() => useGame.getState().set({ link: "dropped" }));
    room.onReconnect(() => { save(); ev()?.reset(); useGame.getState().set({ link: "ok" }); });
    room.onLeave((code) => {
      if (this.room !== room) return;
      this.clear();
      useGame.getState().set({
        screen: "menu", lobby: null, result: null, dead: null, paused: false, kitOpen: false, link: "ok",
        error: code === LEAVE_KICKED ? "The host removed you from the room." : "You lost connection to the room.",
      });
    });
    this.pinger = setInterval(() => room.connection.isOpen && room.send("ping", performance.now()), 2000);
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
    const players = [...s.players.values()].map(({ id, name, slot, woman, ready, connected, loaded, team }) => ({ id, name, slot, woman, ready, connected, loaded, team }));
    const { map, size, mode, duration, target, squad } = s;
    const lobby: LobbyInfo = { code: s.code, phase: s.phase, map, size, mode, duration, target, squad, hostId: s.hostId, players };
    const k = JSON.stringify(lobby);
    if (k === this.lobbyKey) return;
    this.lobbyKey = k;
    useGame.getState().set({ lobby });
  }
}
/** What a room is told about whoever enters it. */
const who = () => { const { nickname, woman, kit } = useSettings.getState(); return { nickname, woman, kit }; };
class Refusal extends Error { constructor(public why: keyof typeof ERRORS) { super(why); } }

export const net = new Net();
