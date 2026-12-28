import type { GameMap } from "./map";
import { MAX_SMOKES, MAX_FRAGS, MAX_MEDKITS } from "./constants";
import { ARMOR_VALUE, WEAPONS, isWeapon, lootLabel, type GunId } from "./weapons";
import { carryMax } from "./modes";
import type { InvMsg } from "./protocol";
import { Z_KIND_HP, ZK } from "./zombies";

/** Zombie waves: everybody in the room against the dead, on a map of its own. */
export const isWaves = (s: { mode: string }) => s.mode === "waves";
/** Share of a day it always is there: the middle of the night. */
export const WAVE_HOUR = 0.47;

/** Seconds before the first wave, between two of them, and after one with a warden in it. */
export const FIRST_BREAK_S = 12, BREAK_S = 14, BOSS_BREAK_S = 20;
/** Every so many waves a warden comes along. */
export const BOSS_EVERY = 5;
export const START_POINTS = 500;
/** What a hit, a kill, a kill in the head and a kill with the knife pay, a board that was nailed back up, and a warden to everybody. */
export const PAY = { hit: 10, kill: 60, head: 100, knife: 130, board: 10, warden: 1000 } as const;
/** Boards on a window, how long one takes to nail up and to tear off, and how many a player is paid for in one wave. */
export const BOARDS = 5, BOARD_MS = 700, TEAR_MS = 1100, BOARDS_PAID = 12;
/** The supply crate: how long it searches, how long it holds out what it found, and how often it gives before it may move. */
export const CRATE_ROLL_MS = 3200, CRATE_HOLD_MS = 12000, CRATE_USES = 4;
/** What the knife does to them here, how long one of them gets faster by a scream, and how much harder they bite with the waves. */
export const WAVE_SLASH = 130, FURY_MS = 6000;
export const waveBite = (n: number) => Math.min(2.4, 1.25 + 0.06 * n);
/** Up on their own after so long, with a second wind. */
export const WIND_MS = 6000;
/** How often somebody who plays alone can have it. */
export const WIND_MOST = 3;

/** How many come in a wave. */
export const waveSize = (n: number, players: number) => Math.round((5 + 2.3 * n) * (1 + 0.55 * (players - 1)));
/** How many are on their feet at once, so that neither the server nor a phone notices them. */
export const waveCrowd = (n: number, players: number) => Math.min(38, 9 + n + 4 * (players - 1));
/** How much more one of them takes than in the first wave: evenly at first, then faster and faster. */
export const waveTough = (n: number) => (n <= 10 ? 1 + 0.15 * (n - 1) : 2.35 * 1.09 ** (n - 10));
/** Share of them that run. */
export const waveRunners = (n: number) => Math.min(0.92, Math.max(0, (n - 2) * 0.12));
export const isBossWave = (n: number) => n > 0 && n % BOSS_EVERY === 0;
export const bossHp = (n: number, players: number) => Math.round(1700 * (1 + 0.55 * (n / BOSS_EVERY - 1)) * (1 + 0.6 * (players - 1)));
/** Kinds by wave, out of a hundred: the first ones are all hollow. */
export function waveKind(n: number, roll: number): number {
  const climbers = n < 3 ? 0 : Math.min(18, 5 + n), spitters = n < 4 ? 0 : Math.min(14, 2 + n), screamers = n < 6 ? 0 : 5;
  return roll * 100 < climbers ? ZK.CLIMBER : roll * 100 < climbers + spitters ? ZK.SPITTER : roll * 100 < climbers + spitters + screamers ? ZK.SCREAMER : ZK.HOLLOW;
}
export const waveHp = (n: number, kind: number) => Math.round(Z_KIND_HP[kind] * waveTough(n));

export type PerkId = "skin" | "hands" | "wind" | "hard";
export interface Perk { name: string; does: string; price: number; bit: number }
export const PERKS: Record<PerkId, Perk> = {
  wind: { name: "Second Wind", does: "Get back up on your own once", price: 500, bit: 1 },
  skin: { name: "Iron Skin", does: "Bites hurt 40% less", price: 2500, bit: 2 },
  hands: { name: "Quick Hands", does: "Reload in half the time", price: 2500, bit: 4 },
  hard: { name: "Hard Hitter", does: "Every bullet hits half as hard again", price: 3000, bit: 8 },
};
export const PERK_IDS = Object.keys(PERKS) as PerkId[];
export const hasPerk = (perks: number, id: PerkId) => !!(perks & PERKS[id].bit);
/** Reloading takes this share of the usual time. */
export const reloadShare = (perks: number) => (hasPerk(perks, "hands") ? 0.5 : 1);

/** What a gun is worth after the workbench, and what each round there costs. */
export const TUNED = [1, 2.2, 4] as const;
export const TUNE_PRICE = [4000, 9000] as const;
export const tunedName = (name: string, up = 0) => (up ? `${name} Mk ${up + 1}` : name);

/** What the dead leave behind now and then, and how long it lies there and lasts. */
export type BoonId = "ammo" | "double" | "onehit" | "blast" | "boards";
export const BOONS: Record<BoonId, { name: string; does: string }> = {
  ammo: { name: "Full ammo", does: "Everybody's bullets are filled up" },
  double: { name: "Double points", does: "Twice the points for 30 seconds" },
  onehit: { name: "One hit", does: "Everything kills for 30 seconds" },
  blast: { name: "Shockwave", does: "Every zombie on its feet falls" },
  boards: { name: "Carpenter", does: "Every window is boarded up again" },
};
export const BOON_IDS = Object.keys(BOONS) as BoonId[];
export const BOON_LIES_MS = 26000, BOON_LASTS_MS = 30000, BOON_REACH = 1.6, BOONS_A_WAVE = 3;

/** Something on a wall or on the ground that is used with points. */
export type StationKind = "gun" | "perk" | "gear" | "crate" | "bench" | "power";
export interface Station { k: StationKind; /** which gun, perk or thing */ what: string; x: number; y: number; z: number; /** where its front looks, as for a door */ yaw: number; price: number }
/** A boarded window in the outer wall: the middle of the sill, and the way in. */
export interface Breach { x: number; y: number; z: number; /** points into the grounds */ nx: number; nz: number; region: number }
export interface WaveSite { stations: Station[]; breaches: Breach[]; /** soft ground they climb out of */ graves: [x: number, y: number, z: number, region: number][]; /** areas that a gate joins, by door */ gates: { door: number; a: number; b: number; price: number }[]; /** the grounds by area: x and z from, x and z to */ areas: [number, number, number, number][] }
export const areaAt = (site: WaveSite, x: number, z: number) => site.areas.findIndex(([a, b, c, d]) => x >= a && x <= c && z >= b && z <= d);

/** How close somebody has to be to a station or a window. */
export const STATION_REACH = 2.3;
/** Only from the front: many of them have another area behind the wall. */
export const atStation = (s: { x: number; y: number; z: number }, m: { x: number; y: number; z: number; yaw?: number }, slack = 0) =>
  Math.hypot(s.x - m.x, s.z - m.z) < STATION_REACH + slack && Math.abs(s.y - m.y) < 2.2 && (m.yaw === undefined || (s.x - m.x) * Math.sin(m.yaw) + (s.z - m.z) * Math.cos(m.yaw) > -0.1);
export const gateOf = (map: GameMap, door: number) => map.waves?.gates.find((g) => g.door === door) ?? null;
/** Areas that can be reached from where everybody starts, given which gates are open. */
export function openAreas(site: WaveSite, open: (door: number) => boolean): Set<number> {
  const out = new Set([0]);
  for (let i = 0; i < site.gates.length; i++) for (const g of site.gates) if (open(g.door) && (out.has(g.a) || out.has(g.b))) { out.add(g.a); out.add(g.b); }
  return out;
}

/** The rolling, holding or resting crate. */
export interface CrateNow { /** which of its places it stands at */ crate: number; /** who paid for what is in it, or "" */ by: string; gun: string; at: number }
export interface Wallet { points: number; perks: number; power: boolean; inv: InvMsg; /** worn */ armor: number; helmet: number; id: string; alone: boolean; /** second winds bought or given so far */ winds: number; crate: CrateNow; now: number }
/** `why` is set when it cannot be had right now. Only points can be missing: then `poor`. */
export interface Offer { text: string; price: number; why?: string; poor?: boolean }

const ammoFull = (inv: InvMsg, g: GunId) => { const s = inv.slots.find((q) => q?.w === g), kind = WEAPONS[g].ammo; return !!s && !!kind && s.mag >= WEAPONS[g].mag && inv.ammo[kind] >= carryMax("waves", inv, kind); };
/** What a station would do for somebody, with the price. The browser shows it and the server goes by it. */
export function offerAt(s: Station, i: number, w: Wallet): Offer | null {
  const sell = (text: string, price: number, why?: string): Offer => ({ text, price, ...(why ? { why } : w.points < price ? { poor: true } : {}) });
  if (s.k === "gun" && isWeapon(s.what)) {
    const own = w.inv.slots.find((q) => q?.w === s.what), name = WEAPONS[s.what].name;
    if (!own) return sell(name, s.price);
    // Bullets for a better gun cost more.
    return sell(`${name} bullets`, Math.round((s.price * (0.5 + (own.up ?? 0) * 0.75)) / 50) * 50, ammoFull(w.inv, s.what) ? "Your bullets are full" : undefined);
  }
  if (s.k === "perk") {
    const id = s.what as PerkId, p = PERKS[id];
    if (hasPerk(w.perks, id)) return sell(p.name, p.price, "You have it");
    if (id === "wind" && w.alone && w.winds >= WIND_MOST) return sell(p.name, p.price, "Used up for this match");
    return sell(`${p.name}: ${p.does.toLowerCase()}`, p.price, id !== "wind" && !w.power ? "Needs power" : undefined);
  }
  if (s.k === "gear") {
    if (s.what === "vest2") return sell("Heavy vest and helmet", s.price, w.armor >= ARMOR_VALUE.vest2 && w.helmet >= ARMOR_VALUE.helmet2 ? "Yours are as good as new" : undefined);
    const [n, most] = s.what === "medkit" ? [w.inv.medkits, MAX_MEDKITS] : s.what === "frag" ? [w.inv.frags, MAX_FRAGS] : [w.inv.smokes, MAX_SMOKES];
    return sell(lootLabel(s.what), s.price, n >= most ? "You cannot carry more" : undefined);
  }
  if (s.k === "crate") {
    if (Number(s.what) !== w.crate.crate) return null;
    if (!w.crate.by) return sell("Supply crate: a gun of any kind", s.price);
    if (w.now < w.crate.at) return sell("Supply crate", 0, "Searching");
    return w.crate.by === w.id && isWeapon(w.crate.gun) ? sell(`Take ${WEAPONS[w.crate.gun].name}`, 0) : sell("Supply crate", 0, "Somebody else paid for it");
  }
  if (s.k === "bench") {
    const slot = w.inv.slots[w.inv.active], up = slot?.up ?? 0;
    if (!w.power) return sell("Workbench: a better gun", TUNE_PRICE[0], "Needs power");
    if (!slot || !isWeapon(slot.w)) return sell("Workbench: a better gun", TUNE_PRICE[0], "Take a gun in your hand");
    return up >= TUNE_PRICE.length ? sell(WEAPONS[slot.w].name, 0, "It cannot get any better") : sell(`Improve ${tunedName(WEAPONS[slot.w].name, up)}`, TUNE_PRICE[up]);
  }
  return w.power ? null : sell("Turn on the power", 0);
}
/** What the crate gives, the better guns less often. */
export const CRATE_GUNS: [GunId, number][] = [["rifle", 10], ["scar", 10], ["ak", 10], ["smg", 9], ["pdw", 8], ["shotgun", 9], ["auto12", 7], ["lmg", 3], ["dmr", 8], ["magnum", 6], ["scout", 5], ["sniper", 3]];
