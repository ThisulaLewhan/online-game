import { ARENA_IDS, MAP_IDS, WAVE_MAP, hasLamps, sizesOf, type MapId, type MapSize } from "./maps";
import { ZONE_SECONDS } from "./zone";
import { MAX_PLAYERS, SNIPER_ROUNDS } from "./constants";
import { AMMO, GUNS, WEAPONS, type AmmoId, type GunId } from "./weapons";

export type GameModeId = "classic" | "tdm" | "hold" | "gungame" | "sniper" | "survival" | "waves";

export interface GameMode {
  id: GameModeId;
  name: string;
  summary: string;
  /** Battle royale drops onto the whole map with a closing zone. Every other mode has small maps of its own. */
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
  /** starting values when the host selects the mode; minutes, points, seconds */
  duration: number;
  target: number;
  lootFill: number;
  /** players choose the two guns they start and come back with */
  loadout: boolean;
  /** team size the mode starts out with, one of SQUADS */
  squad: number;
}

/** Everybody in the room in one team, against the zone and the zombies. Only a royale and zombie waves can be played like that. */
export const ONE_TEAM = 10;
const arena = { royale: false, respawns: true, teams: false, sides: 2, crew: 0, hasTarget: true, endless: false, duration: 10, target: 20, lootFill: 0.9, loadout: false, squad: 1 };

export const MODES: Record<GameModeId, GameMode> = {
  classic: { ...arena, royale: true, respawns: false, hasTarget: false, endless: true, squad: 4, id: "classic", name: "Classic royale", summary: "Jump from the plane, find weapons and stay inside the closing zone. Alone, in pairs or in teams of up to 8. The last team standing wins.", duration: 25, target: 0 },
  tdm: { ...arena, squad: 0, loadout: true, id: "tdm", name: "Team deathmatch", summary: "Choose your weapons before it starts, and again after any death. Two teams have a base each, smaller teams and solo players start anywhere. The higher score wins.", target: 30 },
  hold: { ...arena, squad: 0, id: "hold", name: "Hold the zone", summary: "Everybody fights over a marked spot. Choose your weapons first. Every second one side holds it alone, it wins a point and the others lose one. No clock: the match runs until a side has the points.", endless: true, duration: 0, target: 100, loadout: true },
  gungame: { ...arena, id: "gungame", name: "Gun game", summary: "Every kill hands you the next weapon. The first player to finish the list wins, for their team too if they have one.", hasTarget: false, endless: true, duration: 0, target: 0 },
  sniper: { ...arena, id: "sniper", name: "Snipers only", summary: "Everyone has a Kar98k with 30 bullets, a light vest and a light helmet. The fallen leave their bullets behind, and the only AWM lies in the middle of the map. Only med kits heal. Most kills wins.", target: 15 },
  survival: { ...arena, id: "survival", name: "Survival", summary: "Choose your weapons and stay in the fight. You come straight back after every death. Most kills when time runs out wins.", loadout: true, target: 0 },
  waves: { ...arena, respawns: false, teams: true, sides: 1, crew: ONE_TEAM, squad: ONE_TEAM, endless: true, duration: 0, target: 0, lootFill: 0, id: "waves", name: "Zombie waves", summary: "Alone or together against the dead, wave after wave. Every hit earns points. Spend them on guns, gates and machines, board up the windows, and see how far you get." },
};

/** Players in one team, in every mode. 0 is two teams of any size. */
export const SQUADS = [1, 2, 3, 4, 5, 6, 7, 8, 0] as const;
export const squadsOf = (mode: GameModeId): readonly number[] => (mode === "waves" ? [ONE_TEAM] : MODES[mode].royale ? [...SQUADS, ONE_TEAM] : SQUADS);
/** Whether nobody in the match is an opponent. A royale like that is won by lasting until the final circle closes. */
export const isCoop = (m: GameMode) => m.teams && m.sides === 1;
export const SQUAD_NAMES: Record<number, string> = { 1: "Solo", 2: "Duo", 3: "Trio", 4: "Squad", 5: "Team of 5", 6: "Team of 6", 7: "Team of 7", 8: "Team of 8", 0: "Two teams", [ONE_TEAM]: "One team" };
/** Room for everybody in teams of that size. */
const SQUAD_SIDES: Record<number, number> = { 2: 5, 3: 4, 4: 3, 5: 2, 6: 2, 7: 2, 8: 2, 0: 2, [ONE_TEAM]: 1 };
/** Bots a royale has room for beside the people. */
export const ROYALE_BOTS = 50;
/** Teams of a royale: enough for everybody, bots included. */
const royaleSides = (n: number) => (n === 0 || n === ONE_TEAM ? SQUAD_SIDES[n] : Math.ceil((MAX_PLAYERS + ROYALE_BOTS) / n));
const played = new Map<string, GameMode>(Object.values(MODES).flatMap((m) => [...SQUADS, ONE_TEAM].map((n): [string, GameMode] => [`${m.id}${n}`, n === 1 ? { ...m, name: m.id === "tdm" ? "Deathmatch" : m.name } : { ...m, teams: true, sides: m.royale ? royaleSides(n) : SQUAD_SIDES[n], crew: n, ...(n === ONE_TEAM && m.royale && { summary: "Everybody jumps from the plane as one team, against the closing zone and the zombies if you switch them on. You win if somebody is still alive when the final circle closes." }) }])));
/** A mode as this room plays it: the host picks how large the teams are. */
export const rulesOf = (s: { mode: string; squad: number }): GameMode => played.get(`${s.mode}${s.squad}`) ?? MODES[s.mode as GameModeId];
/** The side somebody is on: their team, or in a match without teams a side of their own. */
export const sideOf = (m: GameMode, p: { team: number; slot: number }) => (m.teams ? p.team : p.slot);
/** Every arena can be played in every arena mode, and zombie waves have a map to themselves. The first ones suit the mode best, and the very first is what it starts out with. */
const ARENA_MAPS: Partial<Record<GameModeId, MapId[]>> = { tdm: ["depot", "ruins"], hold: ["town", "ruins"], gungame: ["library", "depot"], sniper: ["range", "town"], survival: ["depot", "library", "ruins"] };
const MAPS_OF = Object.fromEntries((Object.keys(MODES) as GameModeId[]).map((m) => [m, MODES[m].royale ? MAP_IDS : m === "waves" ? [WAVE_MAP] : [...new Set([...(ARENA_MAPS[m] ?? []), ...ARENA_IDS])]])) as Record<GameModeId, MapId[]>;
export const mapsOf = (mode: GameModeId): MapId[] => MAPS_OF[mode];

export const DURATIONS = [5, 10, 15, 20, 30, 0] as const;
export const TARGETS = [5, 10, 15, 20, 30, 0] as const;
/** Classic royale: minutes until the zone has closed completely, which ends every match. */
export const ROYALE_MINUTES = [15, 20, 25] as const;
/** The same on the extra large map, which takes longer to cross. */
const GRAND_MINUTES = [20, 25, 30] as const;
/** Hold the zone ends on points, zombie waves on a wave or with the last player. */
const NO_CLOCK = [0] as const;
/** Hold the zone: points to win. */
export const HOLD_TARGETS = [50, 100, 150, 200] as const;
/** Zombie waves: how many have to be survived, 0 for no end. */
export const WAVE_TARGETS = [10, 20, 30, 0] as const;
export const durationsOf = (mode: GameModeId, size: MapSize = "L"): readonly number[] => (MODES[mode].royale ? (size === "XL" ? GRAND_MINUTES : ROYALE_MINUTES) : mode === "hold" || mode === "waves" ? NO_CLOCK : DURATIONS);
export const targetsOf = (mode: GameModeId): readonly number[] => (mode === "hold" ? HOLD_TARGETS : mode === "waves" ? WAVE_TARGETS : MODES[mode].hasTarget ? TARGETS : []);
/** How much the zone's schedule is stretched or squeezed. */
export const zonePace = (s: { duration: number }) => (s.duration * 60) / ZONE_SECONDS;
/** Seconds until someone is back in an arena. */
export const RESPAWN_S = 4;

/** Everything the host can change in the lobby. 0 means "no limit" for duration and target. */
export interface MatchSettings {
  map: MapId;
  size: MapSize;
  mode: GameModeId;
  duration: number;
  target: number;
  /** players in a team, one of SQUADS */
  squad: number;
  /** the dead rise at night; only ever true where `mayHaunt` */
  zombies: boolean;
  /** towers call dead team mates back; only counts where `mayRecall` */
  recall: boolean;
  /** players the computer plays; only ever above 0 where `mayBots`. People come first: a bot leaves when there is no room for both */
  bots: number;
  /** how good they are, one of BOT_SKILLS */
  skill: number;
}

/** Names of the levels, from 0 on. */
export const BOT_SKILLS = ["Easy", "Normal", "Hard"] as const;
/** How many can play. An island has room for many more than an arena, unless everybody is in one team. */
export const maxBots = (s: Pick<MatchSettings, "mode" | "squad">) => (s.mode === "waves" ? 0 : MODES[s.mode].royale && s.squad !== ONE_TEAM ? ROYALE_BOTS : MAX_PLAYERS - 1);
/** What each level is like, in the words of the lobby. The numbers behind it are in the bots' own code. */
export const SKILL_NOTES = [
  "Easy: slow to notice you, and only up to 45 m away. They aim slowly, and often miss when you change direction. Easy bots rarely throw grenades or smoke, seldom wait in ambush and shoot as soon as they see somebody. At night their light is always on, and they fire at every zombie.",
  "Normal: they see up to 70 m, react in about half a second and aim fairly well, but fall behind when you keep moving from side to side. Normal bots take cover, look for you after you hide, flank, use some smoke, and sometimes keep watch from a house or a hill. At night they put the light out when somebody is near, and sneak past zombies or use the knife.",
  "Hard: they see up to 110 m, react in about a quarter of a second, and follow you quickly. They still overshoot when you turn, and have to fight the recoil. Hard bots with a sniper rifle camp in good places and wait a few seconds for a better shot. Others come for you, join the fights of others, use smoke, change places after shooting and leave early for the next circle. At night they mostly go without light and let nobody hear them among zombies.",
] as const;
/** Where bots can play: everywhere except in zombie waves. */
export const mayBots = (s: Pick<MatchSettings, "mode">) => s.mode !== "waves";

/** Whether the host can switch zombies on: in a royale on Military Island, at any size. */
export const mayHaunt = (s: Pick<MatchSettings, "mode" | "map">) => MODES[s.mode].royale && hasLamps(s.map);

export const defaultSettings = (mode: GameModeId): MatchSettings => {
  const m = MODES[mode], map = mapsOf(mode)[0];
  const size = sizesOf(map).at(-1)!;
  return { map, size, mode, duration: size === "XL" ? 30 : m.duration, target: m.target, squad: m.squad, zombies: false, recall: true, bots: 0, skill: 1 };
};

/** Applies a request from the network to valid settings. Anything malformed or not allowed in the mode is ignored. */
export function mergeSettings(cur: MatchSettings, raw: unknown): MatchSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  let s = { ...cur };
  if (typeof o.mode === "string" && Object.hasOwn(MODES, o.mode) && o.mode !== s.mode) {
    // A new mode brings its own limits; the rest of the room's choices carry over.
    const d = defaultSettings(o.mode as GameModeId);
    s = { ...s, mode: d.mode, duration: d.duration, target: d.target, squad: d.squad };
  }
  const maps = mapsOf(s.mode), was = s.size;
  if (typeof o.map === "string" && maps.includes(o.map as MapId)) s.map = o.map as MapId;
  if (!maps.includes(s.map)) s.map = maps[0];
  // Not every map comes in every size: a large one stays the largest there is.
  const sizes = sizesOf(s.map);
  if (sizes.includes(o.size as MapSize)) s.size = o.size as MapSize; else if (!sizes.includes(s.size)) s.size = sizes.at(-1)!;
  // The extra large map brings its half hour along, and takes it away again.
  if (MODES[s.mode].royale && s.size !== was) { if (s.size === "XL") s.duration = 30; else if (!durationsOf(s.mode, s.size).includes(s.duration)) s.duration = MODES[s.mode].duration; }
  if (typeof o.recall === "boolean") s.recall = o.recall;
  if (typeof o.zombies === "boolean") s.zombies = o.zombies;
  if (Number.isInteger(o.skill) && BOT_SKILLS[o.skill as number]) s.skill = o.skill as number;
  if (!mayHaunt(s)) s.zombies = false;
  const m = MODES[s.mode], one = (list: readonly number[], v: unknown): v is number => list.includes(v as number);
  if (one(squadsOf(s.mode), o.squad)) s.squad = o.squad;
  if (Number.isInteger(o.bots) && (o.bots as number) >= 0 && (o.bots as number) <= maxBots(s)) s.bots = o.bots as number;
  s.bots = Math.min(s.bots, maxBots(s));
  if (one(durationsOf(s.mode, s.size), o.duration)) s.duration = o.duration;
  if (m.royale) return s;
  if (one(targetsOf(s.mode), o.target)) s.target = o.target;
  // A match with no way to end is not allowed.
  if (!m.endless && !s.duration && !s.target) { if (one(TARGETS, o.target)) s.duration = m.duration; else s.target = m.target || 20; }
  return s;
}

/** Guns that can turn up in a mode. */
export const allowedGuns = (s: { mode: string }): GunId[] => (s.mode === "sniper" ? GUNS.filter((g) => WEAPONS[g].cls === "sniper") : GUNS);

/** Main gun and sidearm for the modes where players choose. */
export type Loadout = [GunId, GunId];
export const SIDEARMS = GUNS.filter((g) => WEAPONS[g].cls === "pistol");
export const MAIN_GUNS = GUNS.filter((g) => WEAPONS[g].cls !== "pistol");
export const FIRST_LOADOUT: Loadout = ["rifle", "pistol"];
/** A choice that came over the network, or null when it is not one. */
export const cleanLoadout = (raw: unknown): Loadout | null =>
  Array.isArray(raw) && raw.length === 2 && MAIN_GUNS.includes(raw[0]) && SIDEARMS.includes(raw[1]) ? [raw[0], raw[1]] : null;

/** How much more ammunition everybody can carry while there are zombies to fight. */
export const HORDE_POCKETS = 2;
/** The most somebody can carry of a kind of ammunition, besides what is loaded. With snipers only the loaded rounds count too. `horde`: there are zombies in this match. */
export const carryMax = (mode: string, inv: { slots: ({ w: string; mag: number } | null)[] }, kind: AmmoId, horde = false) =>
  mode === "sniper" && kind === WEAPONS.scout.ammo ? Math.max(0, SNIPER_ROUNDS - (inv.slots.find((s) => s?.w === "scout")?.mag ?? 0)) : AMMO[kind].max * (horde || mode === "waves" ? HORDE_POCKETS : 1);

/** Whether something carried can be put down. Where the mode hands out the guns, they stay with the player. */
export const mayDrop = (mode: string, what: string) => !(what.startsWith("slot") && (mode === "gungame" || mode === "sniper" || mode === "waves"));

/** Gun game order: easy guns first, the bolt-action rifle last. */
export const LADDER: GunId[] = ["rifle", "smg", "ak", "scar", "pdw", "lmg", "shotgun", "auto12", "dmr", "magnum", "pistol", "scout", "sniper"];
/** Score that ends the match, or 0. */
export const goalOf = (s: Pick<MatchSettings, "mode" | "target">) => (s.mode === "gungame" ? LADDER.length : MODES[s.mode].hasTarget ? s.target : 0);

export const TEAM_NAMES = ["Orange", "Blue", "Green", "Red", "Purple"] as const;
/** People sit in the teams with a colour. The ones after that hold nothing but bots. */
export const teamName = (t: number) => TEAM_NAMES[t] ? `${TEAM_NAMES[t]} team` : `Team ${t + 1}`;
/** The next team with a free place for someone in team `mine`, or null. `all` holds everyone's team, theirs included. */
export function nextTeam(m: GameMode, all: number[], mine: number): number | null {
  const n = m.crew ? Math.min(m.sides, Math.ceil(MAX_PLAYERS / m.crew)) : m.sides;
  for (let i = 1; i < n; i++) { const t = (mine + i) % n; if (!m.crew || all.filter((x) => x === t).length < m.crew) return t; }
  return null;
}
/** Where someone new belongs, given how many are in each team. Small teams fill up once there are two teams to play each other. */
export function seatTeam(m: GameMode, n: number[]) {
  // Two teams stay even, also when each could hold nearly everybody.
  if (!m.crew || m.sides === 2) return n.indexOf(Math.min(...n));
  const half = n.filter((k) => k).length > 1 ? n.findIndex((k) => k > 0 && k < m.crew) : -1;
  return half >= 0 ? half : Math.max(0, n.indexOf(0));
}
/** Why these teams cannot play each other yet, or null. */
export function teamGap(m: GameMode, all: number[]): string | null {
  if (!m.teams || isCoop(m) || all.length < 2 || new Set(all).size > 1) return null;
  return m.sides > 2 ? "Everyone is in the same team" : `${TEAM_NAMES[1 - all[0]]} team needs a player`;
}

export interface Standing { score: number; deaths: number; damage: number }
/** Higher score first, then fewer deaths, then more damage. */
export const byRank = (a: Standing, b: Standing) => b.score - a.score || a.deaths - b.deaths || b.damage - a.damage;
