import {
  AMMO, ARMOR_VALUE, AWM_ROUNDS, carryMax, AUTO_RANGE, MAX_CANS, MAX_FLARES, MAX_FRAGS, MAX_MEDKITS, MAX_SMOKES, MAX_STONES, WATER_LEVEL, WEAPONS, isAmmo, isHelmet, isWeapon, RARE, canReach, sampleGrid, sees,
  type ArmorId, type DropWhat, type GunId, type LootKind, type MapSize, type PickedMsg, type Rng, type Spot, type World, type ZoneCircle,
} from "@dropzone/shared";
import { LootState, type RoomState } from "../schemas/state";
import type { Combatant } from "./player";

let nextId = 1;

/** Metres along one side of a square of the lookup below. */
const PATCH = 16;
const patchOf = (x: number, z: number) => Math.floor(x / PATCH) * 4096 + Math.floor(z / PATCH);
/** Which items lie in which square, for each room. A large map holds thousands of them, far too many to go through for everybody who looks for one. */
const patches = new WeakMap<RoomState, Map<number, string[]>>();
/** Calls `f` for the items in the squares that a circle touches. What has been taken since it was put down is forgotten on the way. */
export function lootNear(state: RoomState, x: number, z: number, r: number, f: (l: LootState, id: string) => void) {
  const all = patches.get(state); if (!all) return;
  for (let px = Math.floor((x - r) / PATCH); px <= Math.floor((x + r) / PATCH); px++) for (let pz = Math.floor((z - r) / PATCH); pz <= Math.floor((z + r) / PATCH); pz++) {
    const list = all.get(px * 4096 + pz); if (!list) continue;
    // From the back, as `f` may take the item it is given.
    for (let i = list.length - 1; i >= 0; i--) { const l = state.loot.get(list[i]); if (l) f(l, list[i]); else list.splice(i, 1); }
  }
}

export function dropLoot(state: RoomState, world: World, kind: LootKind, n: number, x: number, y: number, z: number) {
  const l = new LootState();
  l.kind = kind; l.n = n; l.x = x; l.z = z;
  // What falls into a river floats.
  l.y = Math.max(world.groundAt(x, z, y + 0.7), WATER_LEVEL - 0.1);
  const id = String(nextId++);
  state.loot.set(id, l);
  let all = patches.get(state); if (!all) patches.set(state, (all = new Map()));
  const k = patchOf(x, z), list = all.get(k); if (list) list.push(id); else all.set(k, [id]);
  return id;
}

const TABLE: [LootKind, number][] = [
  ["rifle", 6], ["scar", 6], ["ak", 6], ["smg", 7], ["pdw", 6], ["shotgun", 6], ["auto12", 3], ["pistol", 7], ["magnum", 4], ["lmg", 2], ["dmr", 4], ["scout", 3], ["sniper", 2],
  ["ammo556", 8], ["ammo762", 6], ["ammo9", 8], ["ammo50", 3], ["shells", 5], ["medkit", 15], ["frag", 7], ["smoke", 5], ["fuelcan", 9], ["vest1", 9], ["vest2", 5], ["helmet1", 8], ["helmet2", 4],
];
const ARENA_TABLE: [LootKind, number][] = [...TABLE.filter(([k]) => isWeapon(k)), ["medkit", 20], ["frag", 7], ["smoke", 5], ["vest1", 10], ["vest2", 6], ["helmet1", 9], ["helmet2", 5]];
const draw = (rng: Rng, table: [LootKind, number][]) => {
  let r = rng.next() * table.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of table) if ((r -= w) <= 0) return k;
  return table[table.length - 1][0];
};

/** Somewhere an item can lie and a hand can get to: level with the ground there, and nothing on top of it. */
const lies = (w: World, x: number, z: number, y: number) => Math.abs(w.groundAt(x, z, y + 0.35, 0.2) - y) < 0.12 && w.clear(x, z, 0.3, y + 0.1, y + 1.25);

const roofed = (w: World, x: number, y: number, z: number) => w.raycast(x, y + 1.3, z, 0, 1, 0, 14, false) < 14 && w.hitBox >= 0;

/** A new place for an item, in the same room as `s` but not the same spot every time. */
export function strew(w: World, rng: Rng, s: Spot): Spot {
  for (let i = 0; i < 8; i++) {
    const a = rng.next() * Math.PI * 2, d = 0.5 + rng.next() * 2.6, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (!lies(w, x, z, s.y)) continue;
    // Seen from where the item would have been, so it stays on this side of every wall.
    if (sees(w, s.x, s.y + 0.6, s.z, x, s.y + 0.5, z, 0.02) && roofed(w, x, s.y, z)) return { x, y: s.y, z };
  }
  return s;
}
/** Hidden finds in a full royale match, and how far apart they are at least. */
const HIDDEN: Record<MapSize, number> = { S: 8, L: 16, XL: 40, A: 0 };
/**
 * Places people walk past: patches of tall grass, the roofs that ladders lead to, and the tightest corners indoors. Worked out from
 * the map itself and different every match. Everybody can get to them, but nothing shows them from afar.
 */
export function hideaways(w: World, rng: Rng, n: number): Spot[] {
  const m = w.map, out: Spot[] = [], gap = m.size === "S" ? 45 : 90, dirs = Array.from({ length: 12 }, (_, i) => [Math.sin((i * Math.PI) / 6), Math.cos((i * Math.PI) / 6)]);
  const open = (s: Spot) => dirs.reduce((a, [x, z]) => a + w.raycast(s.x, s.y + 0.5, s.z, x, 0, z, 8), 0) / dirs.length;
  const pick = <T>(list: T[]) => list[Math.floor(rng.next() * list.length)];
  const grass = () => { const t = pick(m.tall); if (!t) return null; const y = m.height(t.x, t.z); return y > WATER_LEVEL + 0.4 && Math.hypot(t.x, t.z) < m.radius * 0.85 && lies(w, t.x, t.z, y) ? { x: t.x, y, z: t.z } : null; };
  const roof = () => {
    const l = pick(m.ladders); if (!l) return null;
    for (let i = 0; i < 14; i++) {
      const a = rng.next() * Math.PI * 2, d = 1.4 + rng.next() * 4, x = l.x + Math.sin(a) * d, z = l.z + Math.cos(a) * d, y = w.groundAt(x, z, l.y1 + 0.5, 0.2);
      if (Math.abs(y - l.y1) < 0.5 && lies(w, x, z, y) && sees(w, l.x - l.nx * 0.8, l.y1 + 1.5, l.z - l.nz * 0.8, x, y + 1.2, z)) return { x, y, z };
    }
    return null;
  };
  const nook = () => { const s = pick(m.lootSpots); let best: Spot | null = null, low = 2.1; for (let i = 0; i < 6; i++) { const q = strew(w, rng, s), o = open(q); if (o < low && lies(w, q.x, q.z, q.y)) { low = o; best = q; } } return best; };
  const kinds = [nook, grass, roof];
  for (let i = 0; out.length < n && i < n * 40; i++) {
    const s = kinds[(out.length + (i % 13 === 12 ? 1 : 0)) % 3]();
    if (s && !out.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < gap)) out.push(s);
  }
  return out;
}

/** Finds laid out in a full royale match; guns bring ammunition on top. */
const ROLLS: Record<MapSize, number> = { S: 270, L: 520, XL: 2300, A: 0 };
export function scatterLoot(state: RoomState, world: World, rng: Rng, fill: number, guns: GunId[], horde = false, night = false) {
  // Those who have zombies to fight as well find twice the ammunition, and more of it.
  const much = horde ? 2 : 1;
  const calibres = new Set(guns.map((g) => WEAPONS[g].ammo));
  const table = TABLE.filter(([k]) => !RARE.includes(k)).filter(([k]) => (isWeapon(k) ? guns.includes(k) : !isAmmo(k) || calibres.has(k)));
  state.loot.clear(); patches.delete(state);
  // Every item is in a building. Maps with fewer rooms put more in each, so all of them hold about the same.
  const spots = world.map.lootSpots, plain = spots.filter((s) => !s.rich).length, each = Math.min(2.2, Math.max(0.75, (ROLLS[world.map.size] * fill) / Math.max(1, plain)));
  // The places that stand only once hold more than any other.
  const places = spots.flatMap((s) => { const m = s.rich ? Math.max(1.3, each) : each; return Array.from({ length: Math.floor(m) + (rng.chance(m % 1) ? 1 : 0) }, () => strew(world, rng, s)); });
  for (const s of places) {
    const kind = draw(rng, table);
    if (isWeapon(kind)) {
      const w = WEAPONS[kind];
      dropLoot(state, world, kind, w.mag, s.x, s.y, s.z);
      // A gun always comes with a spare magazine or two.
      const a = rng.next() * 6.28, x = s.x + Math.cos(a) * 0.55, z = s.z + Math.sin(a) * 0.55, ok = lies(world, x, z, s.y) && roofed(world, x, s.y, z) && sees(world, s.x, s.y + 0.6, s.z, x, s.y + 0.5, z, 0.02);
      dropLoot(state, world, w.ammo!, AMMO[w.ammo!].pickup * much, ok ? x : s.x, s.y, ok ? z : s.z);
    } else dropLoot(state, world, kind, isAmmo(kind) ? AMMO[kind].pickup * much : kind in ARMOR_VALUE ? ARMOR_VALUE[kind as ArmorId] : 1, s.x, s.y, s.z);
  }
  if (horde) {
    const boxes = table.filter(([k]) => isAmmo(k));
    for (const p of spots) if (rng.chance(0.3)) { const s = strew(world, rng, p), kind = draw(rng, boxes); if (isAmmo(kind)) dropLoot(state, world, kind, AMMO[kind].pickup * 2, s.x, s.y, s.z); }
  }
  // One prize in every hidden spot, in turns, so each kind is out there.
  const prizes = RARE.filter((k) => k !== "ghillie" && (!isWeapon(k) || guns.includes(k))), first = rng.int(prizes.length);
  // And two or three more in each of the big places, in rooms far from each other.
  const finds = world.map.pois.filter((p) => p.big).flatMap((p) => {
    const here = spots.filter((s) => s.rich && Math.hypot(s.x - p.x, s.z - p.z) < p.r + 4), got: Spot[] = [], want = 2 + rng.int(2);
    for (let i = 0; i < 40 && got.length < want && here.length; i++) { const s = rng.pick(here); if (got.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 14)) got.push(strew(world, rng, s)); }
    return got;
  });
  [...hideaways(world, rng, HIDDEN[world.map.size]), ...finds].forEach((s, i) => {
    const kind = prizes[(first + i) % prizes.length];
    dropLoot(state, world, kind, isWeapon(kind) ? WEAPONS[kind].mag : ARMOR_VALUE[kind as ArmorId], s.x, s.y, s.z);
    if (isWeapon(kind)) dropLoot(state, world, WEAPONS[kind].ammo!, AMMO[WEAPONS[kind].ammo!].pickup * 2, s.x, s.y, s.z);
    if (night && i % 5 === 2) dropLoot(state, world, "flare", 1, s.x + 0.3, s.y, s.z);
  });
}

/** Stones to throw: one here and there in woods and fields, and a few together at the foot of larger rocks. Never in a house or on a road. */
const STONES: Record<MapSize, [alone: number, piles: number]> = { S: [50, 14], L: [130, 40], XL: [320, 100], A: [0, 0] };
export function strewStones(state: RoomState, w: World, rng: Rng) {
  const m = w.map, [alone, piles] = STONES[m.size], got: { x: number; z: number }[] = [];
  const put = (x: number, z: number, n: number, gap: number) => {
    const y = m.height(x, z);
    if (y < WATER_LEVEL + 0.6 || Math.hypot(x, z) > m.radius * 0.96 || sampleGrid(m.grid, m.road, x, z) > 0.05 || sampleGrid(m.grid, m.pad, x, z) > 0.1 || !lies(w, x, z, y) || w.raycast(x, y + 1.3, z, 0, 1, 0, 14, false) < 14 || got.some((g) => Math.hypot(g.x - x, g.z - z) < gap)) return false;
    got.push({ x, z }); dropLoot(state, w, "stone", n, x, y, z); return true;
  };
  const rocks = m.rocks.filter((r) => r.sx > 1.2 && Math.abs(r.y - m.height(r.x, r.z)) < 2);
  for (let i = 0, n = 0; rocks.length && i < piles * 12 && n < piles; i++) { const r = rng.pick(rocks), a = rng.next() * Math.PI * 2, d = Math.max(r.sx, r.sz) + 0.5 + rng.next() * 0.9; if (put(r.x + Math.cos(a) * d, r.z + Math.sin(a) * d, 3 + rng.int(2), 20)) n++; }
  for (let i = 0, n = 0; i < alone * 20 && n < alone; i++) { const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * m.radius; if (put(Math.cos(a) * d, Math.sin(a) * d, 1, 18)) n++; }
}

/** Open ground inside a circle where a crate can come down: dry, fairly level, free all around and nothing overhead. */
export function dropSpot(w: World, rng: Rng, c: ZoneCircle): Spot | null {
  const m = w.map;
  for (let i = 0; i < 400; i++) {
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * c.r * 0.85, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
    if (Math.hypot(x, z) > m.radius * 0.88) continue;
    const y = m.height(x, z), low = Math.min(...[-2, 2].flatMap((o) => [m.height(x + o, z), m.height(x, z + o)])), high = Math.max(...[-2, 2].flatMap((o) => [m.height(x + o, z), m.height(x, z + o)]));
    if (y < WATER_LEVEL + 0.5 || high - low > 1.1 || !w.clear(x, z, 2.6, y + 0.6, y + 2.4) || w.raycast(x, y + 1.5, z, 0, 1, 0, 60, false) < 60) continue;
    return { x, y: Math.max(y, low), z };
  }
  return null;
}
/** What lies around a crate, drawn anew every time: three of the rare finds, a gun with its ammunition, and nothing ordinary. */
export function fillDrop(rng: Rng, guns: GunId[], suit: boolean, most = 3): [LootKind, number][] {
  const rare = RARE.filter((k) => !isWeapon(k) || guns.includes(k)), out: [LootKind, number][] = [];
  for (let i = rare.length - 1; i > 0; i--) { const j = rng.int(i + 1); [rare[i], rare[j]] = [rare[j], rare[i]]; }
  // The match has one suit for certain: the last crate brings it if none has yet.
  if (suit) rare.sort((a, b) => Number(b === "ghillie") - Number(a === "ghillie"));
  for (const k of rare.slice(0, most)) {
    if (!isWeapon(k)) { out.push([k, k in ARMOR_VALUE ? ARMOR_VALUE[k as ArmorId] : 1]); continue; }
    const w = WEAPONS[k]; out.push([k, w.mag], [w.ammo!, AMMO[w.ammo!].pickup * 2]);
  }
  return out;
}

/** The crate of the night has a flare gun and bandages on top, since the dead stand around it. */
export const fillNightDrop = (rng: Rng, guns: GunId[]): [LootKind, number][] => [...fillDrop(rng, guns, false), ["flare", 1], ["medkit", 1], ["frag", 1]];

/** What a flare brings: one rare find and something to patch up with. */
export const fillFlareDrop = (rng: Rng, guns: GunId[]): [LootKind, number][] => [...fillDrop(rng, guns, false, 1), ["medkit", 1], ["smoke", 1]];

/** Fills the empty loot spots of an arena. Reserve ammunition comes with every spawn there, so none is laid out. */
export function stockArena(state: RoomState, world: World, rng: Rng, fill: number, guns: GunId[], c: ZoneCircle, lays: (k: LootKind) => boolean) {
  const table = ARENA_TABLE.filter(([k]) => (isWeapon(k) ? guns.includes(k) : lays(k))), taken = [...state.loot.values()];
  for (const s of world.map.lootSpots) {
    if (Math.hypot(s.x - c.x, s.z - c.z) > c.r - 3 || taken.some((l) => Math.hypot(l.x - s.x, l.z - s.z) < 3.2 && Math.abs(l.y - s.y) < 1.5) || !rng.chance(fill)) continue;
    const kind = draw(rng, table), at = strew(world, rng, s);
    dropLoot(state, world, kind, isWeapon(kind) ? WEAPONS[kind].mag : kind in ARMOR_VALUE ? ARMOR_VALUE[kind as ArmorId] : 1, at.x, at.y, at.z);
  }
}

const housed = new Map<string, World["map"]["lootSpots"]>();
/** Places of a map that have a roof over them. */
function underRoof(world: World) {
  const key = world.map.key, have = housed.get(key); if (have) return have;
  const all = world.map.lootSpots.filter((s) => roofed(world, s.x, s.y, s.z)); housed.set(key, all); return all;
}
/** Snipers only, where nothing else heals: brings the med kits that lie inside houses back up to `want`, each time in other rooms. */
export function stockHouses(state: RoomState, world: World, rng: Rng, want: number) {
  const kits = [...state.loot.values()].filter((l) => l.kind === "medkit"), people = [...state.players.values()].filter((p) => p.alive);
  const free = underRoof(world).filter((s) => !people.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 6));
  let lie = kits.filter((l) => underRoof(world).some((s) => Math.hypot(s.x - l.x, s.z - l.z) < 2 && Math.abs(s.y - l.y) < 1)).length;
  while (lie < want && free.length) {
    const [s] = free.splice(rng.int(free.length), 1); if (kits.some((l) => Math.hypot(l.x - s.x, l.z - s.z) < 2 && Math.abs(l.y - s.y) < 1.5)) continue;
    dropLoot(state, world, "medkit", 1, s.x, s.y, s.z); lie++;
  }
}

/** Snipers only: lays the one AWM of the match on open ground as near to the middle of the map as there is some. */
export function layPrize(state: RoomState, world: World) {
  const m = world.map;
  for (let r = 0; r < 25; r += 0.5) for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, y = m.height(x, z);
    if (lies(world, x, z, y) && world.clear(x, z, 0.6, y + 0.3, y + 1.8)) return dropLoot(state, world, "sniper", AWM_ROUNDS, x, y, z);
  }
  return dropLoot(state, world, "sniper", AWM_ROUNDS, 0, m.height(0, 0), 0);
}
/** What somebody leaves behind in that mode: the bullets of the Kar98k, and the AWM if they had it and it still has some. */
export function leaveRounds(state: RoomState, world: World, p: Combatant) {
  const { x, y, z } = p.move, inv = p.inv, kar = inv.slots.find((s) => s?.w === "scout"), awm = inv.slots.find((s) => s?.w === "sniper");
  const n = (kar?.mag ?? 0) + inv.ammo.ammo762, left = awm ? awm.mag + (awm.own ?? 0) : 0;
  if (left > 0) dropLoot(state, world, "sniper", left, x, y, z);
  return n > 0 ? dropLoot(state, world, "ammo762", n, x + 0.4, y, z) : null;
}

const LIMITS = { medkit: ["medkits", MAX_MEDKITS, "Med kits"], frag: ["frags", MAX_FRAGS, "Frag grenades"], smoke: ["smokes", MAX_SMOKES, "Smoke grenades"], fuelcan: ["cans", MAX_CANS, "Fuel cans"], flare: ["flares", MAX_FLARES, "Flare guns"], stone: ["stones", MAX_STONES, "Stones"] } as const;

/**
 * Whether this is something nobody would leave behind: rounds for a gun they carry, better armour, medicine and
 * grenades up to the limit, and a gun for an empty hand. Fuel cans and swapping guns stay the player's choice.
 */
export function wants(mode: string, p: Combatant, l: { kind: string; n: number }, horde = false) {
  const kind = l.kind as LootKind, inv = p.inv;
  if (isWeapon(kind)) return inv.slots.includes(null) && !inv.slots.some((s) => s?.w === kind) && !p.healUntil && !p.busy;
  if (isAmmo(kind)) return inv.ammo[kind] < carryMax(mode, inv, kind, horde) && inv.slots.some((s) => s && WEAPONS[s.w].ammo === kind);
  if (kind === "fuelcan") return false;
  if (kind === "ghillie") return !p.state.suit;
  if (kind in LIMITS) { const [slot, max] = LIMITS[kind as keyof typeof LIMITS]; return inv[slot] < max; }
  return p.state[isHelmet(kind) ? "helmet" : "armor"] < l.n;
}
/** Picks up what lies at someone's feet and is worth having. Things they put down themselves and what an air drop brought (`crate`) stay there. */
export function gather(state: RoomState, world: World, p: Combatant, crate?: Set<string>) {
  const m = p.move, out: PickedMsg[] = [];
  const by: [string, LootState][] = []; lootNear(state, m.x, m.z, AUTO_RANGE, (l, id) => by.push([id, l]));
  for (const [id, l] of by.reverse()) {
    if (Math.abs(l.x - m.x) > AUTO_RANGE || Math.abs(l.z - m.z) > AUTO_RANGE || Math.hypot(l.x - m.x, l.z - m.z) > AUTO_RANGE || p.shun.has(id) || crate?.has(id) || !wants(state.mode, p, l, state.zombies) || !canReach(world, m, l)) continue;
    out.push(takeLoot(state, world, p, id));
  }
  return out;
}

/** Takes off the vest or helmet and leaves it on the ground with whatever protection it has left. */
export function dropWorn(state: RoomState, world: World, p: Combatant, worn: "armor" | "helmet", x = p.move.x, z = p.move.z) {
  const level = worn === "armor" ? "vest" : "lid", kind = (worn === "armor" ? "vest" : "helmet") + p.state[level] as ArmorId;
  if (p.state[level] && p.state[worn] > 0) p.shun.add(dropLoot(state, world, kind, p.state[worn], x, p.move.y, z));
  p.state[level] = 0; p.state[worn] = 0;
}

/** Puts something from the inventory on the ground, an arm's length ahead when there is room. */
export function dropItem(state: RoomState, world: World, p: Combatant, what: DropWhat) {
  const m = p.move, inv = p.inv, fx = m.x - Math.sin(p.state.yaw) * 0.9, fz = m.z - Math.cos(p.state.yaw) * 0.9, ahead = lies(world, fx, fz, world.groundAt(fx, fz, m.y + 0.3)) && sees(world, m.x, m.y + 0.8, m.z, fx, m.y + 0.8, fz, 0.02), x = ahead ? fx : m.x, z = ahead ? fz : m.z;
  if (what === "slot0" || what === "slot1") {
    const i = what === "slot0" ? 0 : 1, s = inv.slots[i];
    if (!s || s.w === "fists") return false;
    if (i === inv.active) p.cancelActions();
    inv.slots[i] = null;
    p.shun.add(dropLoot(state, world, s.w, s.mag, x, m.y, z));
  } else if (what === "vest" || what === "helmet") { if (!p.state[what === "vest" ? "vest" : "lid"]) return false; dropWorn(state, world, p, what === "vest" ? "armor" : "helmet", x, z); }
  else if (what === "ghillie") { if (!p.state.suit) return false; p.state.suit = false; p.shun.add(dropLoot(state, world, what, 1, x, m.y, z)); }
  else if (isAmmo(what)) { const n = Math.min(inv.ammo[what], AMMO[what].pickup); if (!n) return false; inv.ammo[what] -= n; p.shun.add(dropLoot(state, world, what, n, x, m.y, z)); }
  else if (Object.hasOwn(LIMITS, what)) { const slot = LIMITS[what][0]; if (!inv[slot]) return false; if (what === "medkit") p.cancelActions(); inv[slot]--; p.shun.add(dropLoot(state, world, what, 1, x, m.y, z)); }
  else return false;
  p.invDirty = true;
  p.publish();
  return true;
}

/** Applies a pickup. Says what was taken and how much, or why nothing was. */
export function takeLoot(state: RoomState, world: World, p: Combatant, id: string): PickedMsg {
  const l = state.loot.get(id);
  if (!l) return { why: "Already taken" };
  const kind = l.kind as LootKind, inv = p.inv;
  let n = l.n;
  if (isWeapon(kind)) {
    let slot: 0 | 1 = inv.active;
    if (inv.slots[slot]) {
      const other: 0 | 1 = slot === 0 ? 1 : 0;
      if (!inv.slots[other]) slot = other;
      else { const old = inv.slots[slot]!; if (old.w !== "fists") p.shun.add(dropLoot(state, world, old.w, old.mag, p.move.x, p.move.y, p.move.z)); }
    }
    const wasEmpty = !inv.slots[inv.active];
    // The AWM of a sniper match has bullets of its own, and `n` counts all of them.
    const mag = Math.min(l.n, WEAPONS[kind].mag);
    inv.slots[slot] = state.mode === "sniper" && kind === "sniper" ? { w: kind, mag, own: l.n - mag } : { w: kind, mag: l.n };
    if (wasEmpty || slot === inv.active) { inv.active = slot; p.cancelActions(); }
  } else if (isAmmo(kind)) {
    const took = p.addAmmo(kind, l.n, carryMax(state.mode, inv, kind, state.zombies));
    if (!took) return { why: `${AMMO[kind].name} is full` };
    n = took;
    if (took < l.n) { l.n -= took; p.invDirty = true; return { kind, n }; }
  } else if (kind === "ghillie") {
    if (p.state.suit) return { why: "You already wear one" };
    p.state.suit = true;
  } else if (kind in LIMITS) {
    const [slot, max, name] = LIMITS[kind as keyof typeof LIMITS];
    if (inv[slot] >= max) return { why: `${name} are full` };
    n = Math.min(l.n || 1, max - inv[slot]); inv[slot] += n;
    // A few stones lie together. What the pockets do not hold stays there.
    if (n < l.n) { l.n -= n; p.invDirty = true; return { kind, n }; }
  } else {
    const [worn, level, name] = isHelmet(kind) ? (["helmet", "lid", "helmet"] as const) : (["armor", "vest", "vest"] as const);
    // `n` is what is left of the piece, so a worn-out one never replaces a better one.
    if (p.state[worn] >= l.n) return { why: `Your ${name} is better` };
    dropWorn(state, world, p, worn);
    p.state[worn] = l.n; p.state[level] = Number(kind.slice(-1));
  }
  state.loot.delete(id);
  p.invDirty = true;
  return { kind, n };
}

export function spillInventory(state: RoomState, world: World, p: Combatant) {
  const out: [LootKind, number][] = [];
  for (const s of p.inv.slots) if (s && s.w !== "fists") out.push([s.w, s.mag]);
  for (const k of Object.keys(AMMO) as (keyof typeof AMMO)[]) if (p.inv.ammo[k] > 0) out.push([k, p.inv.ammo[k]]);
  if (p.state.suit) { p.state.suit = false; out.push(["ghillie", 1]); }
  for (let i = 0; i < p.inv.medkits; i++) out.push(["medkit", 1]);
  for (const [n, kind] of [[p.inv.frags, "frag"], [p.inv.smokes, "smoke"], [p.inv.cans, "fuelcan"], [p.inv.flares, "flare"], [p.inv.stones, "stone"]] as const) for (let i = 0; i < n; i++) out.push([kind, 1]);
  dropWorn(state, world, p, "armor", p.move.x + 0.4); dropWorn(state, world, p, "helmet", p.move.x - 0.4);
  out.forEach(([k, n], i) => {
    const a = (i / out.length) * 6.28;
    dropLoot(state, world, k, n, p.move.x + Math.cos(a) * 0.8, p.move.y, p.move.z + Math.sin(a) * 0.8);
  });
}
