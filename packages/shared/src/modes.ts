import { MAX_PLAYERS } from "./constants";
import { MAPS, isMapSize, layoutOf, type MapId, type MapSize } from "./maps";
import { ZONE_SECONDS } from "./zone";
import { ALL_CLASSES, CLASS_IDS, GUNS, WEAPONS, type GunId } from "./weapons";

export type GameModeId = "ffa" | "killrace" | "gungame" | "tdm" | "sniper" | "chamber" | "survival" | "hold" | "classic" | "duo" | "blitz";

export interface GameMode {
  id: GameModeId;
  name: string;
  summary: string;
  /** Battle royale drops onto the whole map with a closing zone. Every other mode is fought inside one arena. */
  royale: boolean;
  /** eliminated players come back */
  respawns: boolean;
  teams: boolean;
  /** how many teams there can be, and how many players fit in each. 0 is no limit. */
  sides: number;
  crew: number;
  /** what the match counts toward, if the host can set it */
  hasTarget: boolean;
  /** a match of this mode always has an end of its own, so the timer may be switched off */
  endless: boolean;
  /** the host may choose weapon classes */
  picksWeapons: boolean;
  /** starting values when the host selects the mode; minutes, points, seconds */
  duration: number;
  target: number;
  respawn: number;
  zoneTime: number;
  lootFill: number;
  startPistol: boolean;
}

const arena = { royale: false, respawns: true, teams: false, sides: 2, crew: 0, hasTarget: true, endless: false, picksWeapons: true, duration: 10, target: 20, respawn: 3, zoneTime: 1, lootFill: 0.9, startPistol: false };
const royale = { ...arena, royale: true, respawns: false, hasTarget: false, endless: true, duration: 0, target: 0, respawn: 0 };

export const MODES: Record<GameModeId, GameMode> = {
  ffa: { ...arena, id: "ffa", name: "Free for all", summary: "Everyone for themselves. Most kills when time runs out wins." },
  killrace: { ...arena, id: "killrace", name: "Kill race", summary: "First player to the kill target wins.", endless: true, duration: 0, target: 10, respawn: 2 },
  gungame: { ...arena, id: "gungame", name: "Gun game", summary: "Every kill hands you the next weapon. First to finish the list wins.", hasTarget: false, endless: true, duration: 0, target: 0, respawn: 2 },
  tdm: { ...arena, teams: true, id: "tdm", name: "Team deathmatch", summary: "Two teams, with knockdowns and revives. The higher score wins.", target: 30 },
  sniper: { ...arena, id: "sniper", name: "Snipers only", summary: "Sniper rifles and nothing else. Most kills wins.", picksWeapons: false, target: 15 },
  chamber: { ...arena, id: "chamber", name: "One in the chamber", summary: "One bullet, and it always kills. Each kill earns another. Fists when you run dry.", picksWeapons: false, target: 10 },
  survival: { ...arena, id: "survival", name: "Survival arena", summary: "One life each and no closing zone. Last player alive wins.", respawns: false, hasTarget: false, endless: true, target: 0, respawn: 0 },
  hold: { ...arena, teams: true, id: "hold", name: "Hold the zone", summary: "Two teams fight over a marked spot that moves every minute. Every second your team holds it alone is a point.", duration: 15, target: 100, respawn: 5 },
  classic: { ...royale, teams: true, id: "classic", name: "Classic royale", summary: "Two teams on the whole map with one closing zone. Pick up knocked teammates. Last team standing wins.", duration: 20, lootFill: 0.9 },
  duo: { ...royale, teams: true, sides: 4, crew: 2, id: "duo", name: "Duo royale", summary: "Teams of two on the whole map. Pick up your partner when they are knocked down. Last pair standing wins.", duration: 20, lootFill: 0.9 },
  blitz: { ...royale, id: "blitz", name: "Blitz royale", summary: "Everyone alone, jumping out with a pistol. The zone closes in about 5 minutes.", zoneTime: 0.5, lootFill: 0.95, startPistol: true },
};

export const DURATIONS = [5, 10, 15, 20, 30, 0] as const;
export const TARGETS = [5, 10, 15, 20, 30, 0] as const;
/** Classic and duo royale: minutes until the zone has closed completely, which ends every match. */
export const ROYALE_MINUTES = [15, 20, 25] as const;
/** Hold the zone: points to win. */
export const HOLD_TARGETS = [50, 100, 150, 200] as const;
export const durationsOf = (mode: GameModeId): readonly number[] => (mode === "classic" || mode === "duo" ? ROYALE_MINUTES : MODES[mode].royale ? [] : DURATIONS);
export const targetsOf = (mode: GameModeId): readonly number[] => (mode === "hold" ? HOLD_TARGETS : mode === "killrace" ? TARGETS.filter((t) => t) : MODES[mode].hasTarget ? TARGETS : []);
/** How much the zone's schedule is stretched or squeezed. */
export const zonePace = (s: { mode: GameModeId; duration: number }) => (MODES[s.mode].royale && s.duration ? (s.duration * 60) / ZONE_SECONDS : MODES[s.mode].zoneTime);
export const RESPAWNS = [1, 2, 3, 5, 10] as const;
export const RANDOM_AREA = -1;

/** Everything the host can change in the lobby. 0 means "no limit" for duration and target. */
export interface MatchSettings {
  map: MapId;
  size: MapSize;
  mode: GameModeId;
  minPlayers: number;
  duration: number;
  target: number;
  respawn: number;
  /** index into the map's locations, or RANDOM_AREA */
  area: number;
  /** bit per entry of CLASS_IDS */
  weapons: number;
  /** survival arena only: close the arena in over time */
  shrink: boolean;
}

export const defaultSettings = (mode: GameModeId): MatchSettings => {
  const m = MODES[mode];
  return { map: "island", size: "L", mode, minPlayers: 2, duration: m.duration, target: m.target, respawn: m.respawn, area: 0, weapons: ALL_CLASSES, shrink: false };
};

/** Applies a request from the network to valid settings. Anything malformed or not allowed in the mode is ignored. */
export function mergeSettings(cur: MatchSettings, raw: unknown): MatchSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  let s = { ...cur };
  if (typeof o.mode === "string" && Object.hasOwn(MODES, o.mode) && o.mode !== s.mode) {
    // A new mode brings its own limits; the rest of the room's choices carry over.
    const d = defaultSettings(o.mode as GameModeId);
    s = { ...s, mode: d.mode, duration: d.duration, target: d.target, respawn: d.respawn };
  }
  // Locations belong to a map, so a new map starts at its first one.
  if (typeof o.map === "string" && Object.hasOwn(MAPS, o.map) && o.map !== s.map) { s.map = o.map as MapId; if (s.area !== RANDOM_AREA) s.area = 0; }
  if (isMapSize(o.size) && o.size !== s.size) {
    // The same place has another number on the other size, and may not be there at all.
    const name = s.area === RANDOM_AREA ? "" : layoutOf(s.map, s.size).areas[s.area];
    s.size = o.size;
    if (name) s.area = Math.max(0, layoutOf(s.map, s.size).areas.indexOf(name));
  }
  const areas = layoutOf(s.map, s.size).areas.length;
  const m = MODES[s.mode], int = (v: unknown): v is number => Number.isInteger(v);
  const one = (list: readonly number[], v: unknown): v is number => int(v) && list.includes(v);
  if (int(o.minPlayers)) s.minPlayers = Math.max(1, Math.min(MAX_PLAYERS, o.minPlayers));
  if (int(o.area) && o.area >= RANDOM_AREA && o.area < areas) s.area = o.area;
  if (int(o.weapons) && (o.weapons & ALL_CLASSES) !== 0) s.weapons = o.weapons & ALL_CLASSES;
  if (typeof o.shrink === "boolean") s.shrink = o.shrink;
  if (one(durationsOf(s.mode), o.duration)) s.duration = o.duration;
  if (m.royale) return s;
  if (m.respawns && one(RESPAWNS, o.respawn)) s.respawn = o.respawn;
  if (one(targetsOf(s.mode), o.target)) s.target = o.target;
  // A race without a finish line, or a match with no way to end, is not allowed.
  if (s.mode === "killrace" && !s.target) s.target = cur.mode === "killrace" && cur.target ? cur.target : m.target;
  if (!m.endless && !s.duration && !s.target) { if (one(TARGETS, o.target)) s.duration = m.duration; else s.target = m.target; }
  return s;
}

/** Guns the current settings allow. */
export function allowedGuns(s: Pick<MatchSettings, "mode" | "weapons">): GunId[] {
  if (s.mode === "sniper") return GUNS.filter((g) => WEAPONS[g].cls === "sniper");
  if (s.mode === "chamber") return ["pistol"];
  return GUNS.filter((g) => s.weapons & (1 << CLASS_IDS.indexOf(WEAPONS[g].cls as (typeof CLASS_IDS)[number])));
}

/** Gun game order: easy guns first, the bolt-action rifle last. */
const LADDER: GunId[] = ["rifle", "smg", "ak", "scar", "pdw", "lmg", "shotgun", "auto12", "dmr", "magnum", "pistol", "scout", "sniper"];
export const gunLadder = (s: Pick<MatchSettings, "mode" | "weapons">) => { const ok = allowedGuns(s); return LADDER.filter((g) => ok.includes(g)); };

/** Score that ends the match, or 0. */
export const goalOf = (s: Pick<MatchSettings, "mode" | "weapons" | "target">) => (s.mode === "gungame" ? gunLadder(s).length : MODES[s.mode].hasTarget ? s.target : 0);

export const TEAM_NAMES = ["Orange", "Blue", "Green", "Red"] as const;
export const sidesLabel = (m: GameMode) => (!m.teams ? "Everyone for themselves" : m.crew === 2 ? "Teams of two" : "Two teams");
/** The next team with a free place for someone in team `mine`, or null. `all` holds everyone's team, theirs included. */
export function nextTeam(m: GameMode, all: number[], mine: number): number | null {
  for (let i = 1; i < m.sides; i++) { const t = (mine + i) % m.sides; if (!m.crew || all.filter((x) => x === t).length < m.crew) return t; }
  return null;
}
/** Where someone new belongs, given how many are in each team. Pairs fill up once there are two teams to play each other. */
export function seatTeam(m: GameMode, n: number[]) {
  if (!m.crew) return n.indexOf(Math.min(...n));
  const half = n.filter((k) => k).length > 1 ? n.findIndex((k) => k > 0 && k < m.crew) : -1;
  return half >= 0 ? half : Math.max(0, n.indexOf(0));
}
/** Why these teams cannot play each other yet, or null. */
export function teamGap(m: GameMode, all: number[]): string | null {
  if (!m.teams || all.length < 2 || new Set(all).size > 1) return null;
  return m.sides > 2 ? "Everyone is in the same team" : `${TEAM_NAMES[1 - all[0]]} team needs a player`;
}

export interface Standing { score: number; deaths: number; damage: number }
/** Higher score first, then fewer deaths, then more damage. */
export const byRank = (a: Standing, b: Standing) => b.score - a.score || a.deaths - b.deaths || b.damage - a.damage;
