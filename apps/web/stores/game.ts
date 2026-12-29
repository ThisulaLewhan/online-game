import type { Held } from "@/lib/throwables";
import { create } from "zustand";
import { MAX_HP } from "@dropzone/shared";
import type { GameModeId, ThrowKind, UseKind, VehicleKind, InvMsg, KillMsg, MapId, MatchSettings, Phase, ResultMsg, SightId } from "@dropzone/shared";

export type Screen = "menu" | "create" | "join" | "howto" | "settings" | "lobby" | "game";

export interface LobbyPlayer { id: string; name: string; /** played by the computer */ bot: boolean; slot: number; woman: boolean; look: number; ready: boolean; connected: boolean; loaded: boolean; team: number; /** in the running match right now */ playing: boolean }
export interface LobbyInfo extends MatchSettings {
  code: string; /** what goes on for this player: "lobby" also while the others play */ phase: Phase; hostId: string; players: LobbyPlayer[];
  /** the room has a match on, and whether this player may go back into it */
  running: boolean; back: boolean;
}

export interface Rank { id: string; name: string; slot: number; team: number; score: number; kills: number; deaths: number; alive: boolean; /** health of team mates and yourself, null for anyone else */ hp: number | null; down: boolean }
export interface Hud {
  mode: GameModeId; squad: number;
  /** seconds on the match timer, or null without one */
  timeLeft: number | null;
  /** score that ends the match, 0 for none */
  goal: number;
  ranks: Rank[]; /** points of every team */ teams: number[];
  /** seconds until the player returns, 0 when alive or out for good */
  back: number;
  safe: boolean; onTarget: boolean; scoped: boolean;
  /** looking through a sight without a tube, and which sight is on the weapon */
  sighted: boolean; sight: SightId;
  /** breath left to steady a scope, 0..1 */
  breath: number; holding: boolean;
  nextGun: string | null;
  hp: number; armor: number; helmet: number; alive: number; kills: number;
  zoneText: string; zoneTime: number; shrinking: boolean; outside: boolean; /** back into the zone: metres, and the turn to face it */ way: { far: number; turn: number };
  /** Hold the zone: who has the spot, seconds until it moves, metres to its edge, and which way it is from the view (radians, left is positive) */
  hold: { team: number; fight: boolean; left: number; far: number; turn: number } | null;
  elapsed: number; altitude: number | null; /** sitting in the plane: seconds until everyone has to be out, and how many still are */ plane: { left: number; aboard: number } | null; falling: boolean;
  /** jumping as a team: whether there is anybody to jump with, who leads (null: nobody yet), and whether that one flies for this player now */
  jump: { mates: number; lead: string | null; mine: boolean; tow: boolean } | null; heading: number;
  /** in the water, and air left in the lungs, 0..1 */
  swim: boolean; air: number;
  /** how worn out from running, 0..1 */
  worn: number;
  loot: { id: string; kind: string; n: number; y: number } | null;
  reload: number; heal: number;
  spread: number; blocked: boolean; aiming: boolean; stance: 0 | 1 | 2;
  watching: string | null; /** dead, with towers and a team mate who can still use them */ recall: boolean; fps: number; ping: number;
  /** kind of vest and helmet worn: 0, 1 or 2 */
  vestLevel: number; lidLevel: number; suit: boolean;
  use: Use | null; /** a second thing to do here, on its own key */ also: Use | null; ride: RideInfo | null;
  /** knocked down, and how far a team mate is with helping: 0..1, or null when nobody is */
  down: boolean; help: number | null; /** getting up on their own */ wind: boolean;
  /** zombie waves */
  wave: WaveInfo | null;
  /** reviving or refuelling: what and how far */
  busy: { text: string; t: number } | null;
  /** a grenade in the hand, and how hard it will be thrown */
  cook: { k: ThrowKind; p: number } | null;
  /** what is in the hand instead of the gun, for the fire control to use */
  held: Held | null;
  /** the kind thrown last, which comes to the hand first */
  pick: Held;
  /** maps that get dark: the time, how dark it is (0..1) and whether the own lamp is on */
  day: { clock: string; night: number; lamp: boolean } | null;
  /** on a zombie night: metres from which this player is noticed right now, by ear, or by eye while low and silent */
  noise: number | null;
  /** what the zombies know of this player: nothing, that they search, or that one is on to them */
  hunt: "" | "search" | "seen";
  /** a frag grenade lies close enough to hurt */
  nade: boolean;
  /** team mates who are down: name and metres away */
  fallen: { name: string; far: number }[];
}
/** Something in reach that the use key works on. */
export interface Use { k: UseKind; id: string; text: string; /** in points */ price?: number; /** why it cannot be had now */ why?: string; /** too few points */ poor?: boolean }
export interface WaveInfo {
  /** the wave that is on or comes next, how many have to be survived (0: no end), and how many zombies are left */
  n: number; goal: number; left: number;
  /** seconds until it begins, null while it is on */
  wait: number | null;
  /** health of the warden in percent, 0 without one */
  boss: number; points: number; perks: number;
  /** what is left of double points and of one hit, 0..1 */
  double: number; onehit: number;
}
/** What the driver and passengers need to know about their vehicle. */
export interface RideInfo { kind: VehicleKind; name: string; speed: number; hp: number; fuel: number; seat: number; seats: number; taken: boolean[] }
/** How long a line about a kill stays on the screen. */
export const FEED_MS = 6000;
export interface Feed extends KillMsg { key: number }
export interface Toast { key: number; text: string; tone: "info" | "good" | "bad" }

interface GameStore {
  screen: Screen;
  /** where Settings and How to play return to */
  back: Screen;
  loaded: number;
  worldReady: boolean;
  /** the map this browser has ready, as map and size in one word, and the one it is building */
  mapReady: string | null;
  mapLoading: MapId | null;
  busy: string | null;
  error: string | null;
  invite: string | null;
  me: string | null;
  lobby: LobbyInfo | null;
  link: "ok" | "dropped";
  hud: Hud;
  inv: InvMsg | null;
  feed: Feed[];
  toasts: Toast[];
  /** items just picked up */
  taken: { key: number; kind: string; n: number }[];
  result: ResultMsg | null;
  paused: boolean;
  mapOpen: boolean;
  /** choosing weapons */
  kitOpen: boolean;
  /** what the player carries, with a way to drop it */
  /** places marked on the map, by player */
  pins: Record<string, { x: number; z: number }>;
  bag: boolean;
  /** full scoreboard, held open with Tab */
  board: boolean;
  dead: { by: string; weapon: KillMsg["weapon"]; place: number; back: boolean } | null;
  hit: { key: number; head: boolean; killed: boolean; down: boolean } | null;
  hurt: { key: number; angle: number | null; dmg: number } | null;
  set: (p: Partial<GameStore>) => void;
  go: (s: Screen) => void;
  toast: (text: string, tone?: Toast["tone"]) => void;
}

export const EMPTY_HUD: Hud = {
  mode: "classic", squad: 4, timeLeft: null, goal: 0, ranks: [], teams: [], back: 0, safe: false, onTarget: false, scoped: false, sighted: false, sight: "iron", breath: 1, holding: false, nextGun: null,
  hp: MAX_HP, armor: 0, helmet: 0, alive: 0, kills: 0, zoneText: "", zoneTime: 0, shrinking: false, outside: false, way: { far: 0, turn: 0 }, hold: null, elapsed: 0, altitude: null, plane: null, falling: false, jump: null, heading: 0,
  swim: false, air: 1, worn: 0, loot: null, reload: 0, heal: 0, spread: 0, blocked: false, aiming: false, stance: 0, watching: null, recall: false, fps: 0, ping: 0, vestLevel: 0, lidLevel: 0, suit: false, use: null, also: null, ride: null, down: false, help: null, wind: false, wave: null, busy: null, cook: null, held: null, pick: "frag", day: null, noise: null, hunt: "", nade: false, fallen: [],
};
let key = 1;
export const nextKey = () => key++;

export const useGame = create<GameStore>()((set, get) => ({
  screen: "menu", back: "menu", loaded: 0, worldReady: false, mapReady: null, mapLoading: null, busy: null, error: null, invite: null, me: null, lobby: null, link: "ok",
  hud: EMPTY_HUD, inv: null, feed: [], toasts: [], taken: [], result: null, paused: false, mapOpen: false, kitOpen: false, pins: {}, bag: false, board: false, dead: null, hit: null, hurt: null,
  set: (p) => set(p),
  go: (screen) => {
    const cur = get().screen;
    set({ screen, error: null, back: screen === "settings" || screen === "howto" ? (cur === "settings" || cur === "howto" ? get().back : cur) : get().back });
  },
  toast: (text, tone = "info") => {
    const t = { key: nextKey(), text, tone };
    set({ toasts: [...get().toasts.slice(-3), t] });
    setTimeout(() => set({ toasts: get().toasts.filter((x) => x.key !== t.key) }), 2600);
  },
}));
