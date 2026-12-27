import {
  AMMO, ARMOR_VALUE, MAX_CANS, MAX_FRAGS, MAX_MEDKITS, MAX_SMOKES, WEAPONS, isAmmo, isHelmet, isWeapon, sees,
  type ArmorId, type DropWhat, type GunId, type LootKind, type PickedMsg, type Rng, type Spot, type World, type ZoneCircle,
} from "@dropzone/shared";
import { LootState, type RoomState } from "../schemas/state";
import type { Combatant } from "./player";

let nextId = 1;

export function dropLoot(state: RoomState, world: World, kind: LootKind, n: number, x: number, y: number, z: number) {
  const l = new LootState();
  l.kind = kind; l.n = n; l.x = x; l.z = z;
  l.y = world.groundAt(x, z, y + 0.7);
  const id = String(nextId++);
  state.loot.set(id, l);
  return id;
}

const TABLE: [LootKind, number][] = [
  ["rifle", 6], ["scar", 6], ["ak", 6], ["smg", 7], ["pdw", 6], ["shotgun", 6], ["auto12", 3], ["pistol", 7], ["magnum", 4], ["lmg", 4], ["dmr", 4], ["scout", 3], ["sniper", 2],
  ["ammo556", 8], ["ammo762", 6], ["ammo9", 8], ["ammo50", 3], ["shells", 5], ["medkit", 15], ["frag", 7], ["smoke", 5], ["fuelcan", 6], ["vest1", 9], ["vest2", 5], ["helmet1", 8], ["helmet2", 4],
];
const ARENA_TABLE: [LootKind, number][] = [...TABLE.filter(([k]) => isWeapon(k)), ["medkit", 20], ["frag", 7], ["smoke", 5], ["vest1", 10], ["vest2", 6], ["helmet1", 9], ["helmet2", 5]];
const draw = (rng: Rng, table: [LootKind, number][]) => {
  let r = rng.next() * table.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of table) if ((r -= w) <= 0) return k;
  return table[table.length - 1][0];
};

/** Somewhere an item can lie and a hand can get to: level with the ground there, and nothing on top of it. */
const lies = (w: World, x: number, z: number, y: number) => Math.abs(w.groundAt(x, z, y + 0.35, 0.2) - y) < 0.12 && w.clear(x, z, 0.3, y + 0.1, y + 1.25);

/** A new place for an item, in the same room or yard as `s` but not the same spot every time. */
export function strew(w: World, rng: Rng, s: Spot): Spot {
  for (let i = 0; i < 8; i++) {
    const a = rng.next() * Math.PI * 2, d = 0.5 + rng.next() * 2.6, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (!lies(w, x, z, s.y)) continue;
    // Seen from where the item would have been, so it stays on this side of every wall.
    if (sees(w, s.x, s.y + 0.6, s.z, x, s.y + 0.5, z, 0.02)) return { x, y: s.y, z };
  }
  return s;
}
/** Places out in the open that are different in every match: around buildings, and along the way between them. */
export function wildSpots(w: World, rng: Rng, n: number): Spot[] {
  const out: Spot[] = [], { map } = w;
  for (let i = 0; i < n * 14 && out.length < n; i++) {
    const p = rng.chance(0.65) ? rng.pick(map.pois) : null, a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * (p ? p.r + 6 : map.radius - 14), x = (p?.x ?? 0) + Math.cos(a) * d, z = (p?.z ?? 0) + Math.sin(a) * d, y = map.height(x, z);
    if (y < 0.8 || Math.hypot(x, z) > map.radius - 10 || !lies(w, x, z, y)) continue;
    // not on a cliff, and open enough to walk up to from some side
    if ([[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([u, v]) => Math.abs(map.height(x + u, z + v) - y) > 1.1)) continue;
    let ways = 0;
    for (let k = 0; k < 8; k++) if (w.raycast(x, y + 0.8, z, Math.cos(k * 0.785), 0.1, Math.sin(k * 0.785), 4) >= 4) ways++;
    if (ways >= 4) out.push({ x, y, z });
  }
  return out;
}

export function scatterLoot(state: RoomState, world: World, rng: Rng, fill: number, guns: GunId[]) {
  const calibres = new Set(guns.map((g) => WEAPONS[g].ammo));
  const table = TABLE.filter(([k]) => (isWeapon(k) ? guns.includes(k) : !isAmmo(k) || calibres.has(k)));
  state.loot.clear();
  const fixed = world.map.lootSpots.filter(() => rng.chance(fill * 0.82)).map((s) => strew(world, rng, s));
  for (const s of [...fixed, ...wildSpots(world, rng, Math.round(45 * fill))]) {
    const kind = draw(rng, table);
    if (isWeapon(kind)) {
      const w = WEAPONS[kind];
      dropLoot(state, world, kind, w.mag, s.x, s.y, s.z);
      // A gun always comes with a spare magazine or two.
      const a = rng.next() * 6.28, x = s.x + Math.cos(a) * 0.55, z = s.z + Math.sin(a) * 0.55, ok = lies(world, x, z, s.y);
      dropLoot(state, world, w.ammo!, AMMO[w.ammo!].pickup, ok ? x : s.x, s.y, ok ? z : s.z);
    } else dropLoot(state, world, kind, isAmmo(kind) ? AMMO[kind].pickup : kind in ARMOR_VALUE ? ARMOR_VALUE[kind as ArmorId] : 1, s.x, s.y, s.z);
  }
}

/** Fills the empty loot spots of an arena. Reserve ammunition comes with every spawn there, so none is laid out. */
export function stockArena(state: RoomState, world: World, rng: Rng, fill: number, guns: GunId[], c: ZoneCircle, vests: boolean) {
  const table = ARENA_TABLE.filter(([k]) => (isWeapon(k) ? guns.includes(k) : vests || k === "medkit" || k === "smoke")), taken = [...state.loot.values()];
  for (const s of world.map.lootSpots) {
    if (Math.hypot(s.x - c.x, s.z - c.z) > c.r - 3 || taken.some((l) => Math.hypot(l.x - s.x, l.z - s.z) < 3.2 && Math.abs(l.y - s.y) < 1.5) || !rng.chance(fill)) continue;
    const kind = draw(rng, table), at = strew(world, rng, s);
    dropLoot(state, world, kind, isWeapon(kind) ? WEAPONS[kind].mag : kind in ARMOR_VALUE ? ARMOR_VALUE[kind as ArmorId] : 1, at.x, at.y, at.z);
  }
}

const LIMITS = { medkit: ["medkits", MAX_MEDKITS, "Med kits"], frag: ["frags", MAX_FRAGS, "Frag grenades"], smoke: ["smokes", MAX_SMOKES, "Smoke grenades"], fuelcan: ["cans", MAX_CANS, "Fuel cans"] } as const;

/** Takes off the vest or helmet and leaves it on the ground with whatever protection it has left. */
export function dropWorn(state: RoomState, world: World, p: Combatant, worn: "armor" | "helmet", x = p.move.x, z = p.move.z) {
  const level = worn === "armor" ? "vest" : "lid", kind = (worn === "armor" ? "vest" : "helmet") + p.state[level] as ArmorId;
  if (p.state[level] && p.state[worn] > 0) dropLoot(state, world, kind, p.state[worn], x, p.move.y, z);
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
    dropLoot(state, world, s.w, s.mag, x, m.y, z);
  } else if (what === "vest" || what === "helmet") { if (!p.state[what === "vest" ? "vest" : "lid"]) return false; dropWorn(state, world, p, what === "vest" ? "armor" : "helmet", x, z); }
  else if (isAmmo(what)) { const n = Math.min(inv.ammo[what], AMMO[what].pickup); if (!n) return false; inv.ammo[what] -= n; dropLoot(state, world, what, n, x, m.y, z); }
  else if (Object.hasOwn(LIMITS, what)) { const slot = LIMITS[what][0]; if (!inv[slot]) return false; if (what === "medkit") p.cancelActions(); inv[slot]--; dropLoot(state, world, what, 1, x, m.y, z); }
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
      else { const old = inv.slots[slot]!; if (old.w !== "fists") dropLoot(state, world, old.w, old.mag, p.move.x, p.move.y, p.move.z); }
    }
    const wasEmpty = !inv.slots[inv.active];
    inv.slots[slot] = { w: kind, mag: l.n };
    if (wasEmpty || slot === inv.active) { inv.active = slot; p.cancelActions(); }
  } else if (isAmmo(kind)) {
    const took = p.addAmmo(kind, l.n);
    if (!took) return { why: `${AMMO[kind].name} is full` };
    n = took;
    if (took < l.n) { l.n -= took; p.invDirty = true; return { kind, n }; }
  } else if (kind in LIMITS) {
    const [slot, max, name] = LIMITS[kind as keyof typeof LIMITS];
    if (inv[slot] >= max) return { why: `${name} are full` };
    inv[slot]++; n = 1;
  } else {
    const [worn, level, name] = isHelmet(kind) ? (["helmet", "lid", "helmet"] as const) : (["armor", "vest", "vest"] as const);
    // `n` is what is left of the piece, so a worn-out one never replaces a better one.
    if (p.state[worn] >= l.n) return { why: `Your ${name} is better` };
    dropWorn(state, world, p, worn);
    p.state[worn] = l.n; p.state[level] = kind.endsWith("2") ? 2 : 1;
  }
  state.loot.delete(id);
  p.invDirty = true;
  return { kind, n };
}

export function spillInventory(state: RoomState, world: World, p: Combatant) {
  const out: [LootKind, number][] = [];
  for (const s of p.inv.slots) if (s && s.w !== "fists") out.push([s.w, s.mag]);
  for (const k of Object.keys(AMMO) as (keyof typeof AMMO)[]) if (p.inv.ammo[k] > 0) out.push([k, p.inv.ammo[k]]);
  for (let i = 0; i < p.inv.medkits; i++) out.push(["medkit", 1]);
  for (const [n, kind] of [[p.inv.frags, "frag"], [p.inv.smokes, "smoke"], [p.inv.cans, "fuelcan"]] as const) for (let i = 0; i < n; i++) out.push([kind, 1]);
  dropWorn(state, world, p, "armor", p.move.x + 0.4); dropWorn(state, world, p, "helmet", p.move.x - 0.4);
  out.forEach(([k, n], i) => {
    const a = (i / out.length) * 6.28;
    dropLoot(state, world, k, n, p.move.x + Math.cos(a) * 0.8, p.move.y, p.move.z + Math.sin(a) * 0.8);
  });
}
