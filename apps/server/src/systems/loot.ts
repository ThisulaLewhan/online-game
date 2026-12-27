import { AMMO, ARMOR_VALUE, MAX_MEDKITS, WEAPONS, isAmmo, isHelmet, isWeapon, type GunId, type LootKind, type PickedMsg, type Rng, type ZoneCircle, type World } from "@dropzone/shared";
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
  ["rifle", 8], ["ak", 6], ["smg", 7], ["pdw", 6], ["shotgun", 6], ["auto12", 3], ["pistol", 7], ["magnum", 4], ["lmg", 4], ["dmr", 4], ["scout", 3], ["sniper", 2],
  ["ammo556", 8], ["ammo762", 6], ["ammo9", 8], ["shells", 5], ["medkit", 15], ["vest1", 9], ["vest2", 5], ["helmet1", 8], ["helmet2", 4],
];
const ARENA_TABLE: [LootKind, number][] = [...TABLE.filter(([k]) => isWeapon(k)), ["medkit", 20], ["vest1", 10], ["vest2", 6], ["helmet1", 9], ["helmet2", 5]];
const draw = (rng: Rng, table: [LootKind, number][]) => {
  let r = rng.next() * table.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of table) if ((r -= w) <= 0) return k;
  return table[table.length - 1][0];
};

export function scatterLoot(state: RoomState, world: World, rng: Rng, fill: number, guns: GunId[]) {
  const calibres = new Set(guns.map((g) => WEAPONS[g].ammo));
  const table = TABLE.filter(([k]) => (isWeapon(k) ? guns.includes(k) : !isAmmo(k) || calibres.has(k)));
  state.loot.clear();
  for (const s of world.map.lootSpots) {
    if (!rng.chance(fill)) continue;
    const kind = draw(rng, table);
    if (isWeapon(kind)) {
      const w = WEAPONS[kind];
      dropLoot(state, world, kind, w.mag, s.x, s.y, s.z);
      // A gun always comes with a spare magazine or two.
      const a = rng.next() * 6.28;
      dropLoot(state, world, w.ammo!, AMMO[w.ammo!].pickup, s.x + Math.cos(a) * 0.55, s.y, s.z + Math.sin(a) * 0.55);
    } else dropLoot(state, world, kind, isAmmo(kind) ? AMMO[kind].pickup : 1, s.x, s.y, s.z);
  }
}

/** Fills the empty loot spots of an arena. Reserve ammunition comes with every spawn there, so none is laid out. */
export function stockArena(state: RoomState, world: World, rng: Rng, fill: number, guns: GunId[], c: ZoneCircle, vests: boolean) {
  const table = ARENA_TABLE.filter(([k]) => (isWeapon(k) ? guns.includes(k) : vests || k === "medkit")), taken = [...state.loot.values()];
  for (const s of world.map.lootSpots) {
    if (Math.hypot(s.x - c.x, s.z - c.z) > c.r - 3 || taken.some((l) => Math.hypot(l.x - s.x, l.z - s.z) < 1 && Math.abs(l.y - s.y) < 1.5) || !rng.chance(fill)) continue;
    const kind = draw(rng, table);
    dropLoot(state, world, kind, isWeapon(kind) ? WEAPONS[kind].mag : 1, s.x, s.y, s.z);
  }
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
  } else if (kind === "medkit") {
    if (inv.medkits >= MAX_MEDKITS) return { why: "Med kits are full" };
    inv.medkits++;
  } else {
    const slot = isHelmet(kind) ? "helmet" : "armor", v = n = ARMOR_VALUE[kind];
    if (p.state[slot] >= v) return { why: `Your ${slot === "helmet" ? "helmet" : "vest"} is better` };
    p.state[slot] = v;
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
  if (p.state.armor > ARMOR_VALUE.vest1) out.push(["vest2", 1]);
  if (p.state.helmet > ARMOR_VALUE.helmet1) out.push(["helmet2", 1]);
  out.forEach(([k, n], i) => {
    const a = (i / out.length) * 6.28;
    dropLoot(state, world, k, n, p.move.x + Math.cos(a) * 0.8, p.move.y, p.move.z + Math.sin(a) * 0.8);
  });
}
