import { AMMO, ARMOR_VALUE, MAX_MEDKITS, WEAPONS, isAmmo, isWeapon, type LootKind, type Rng, type World } from "@dropzone/shared";
import { LootState, type RoomState } from "../schemas/state";
import type { Combatant } from "./player";

let nextId = 1;

export function dropLoot(state: RoomState, world: World, kind: LootKind, n: number, x: number, y: number, z: number) {
  const l = new LootState();
  l.kind = kind; l.n = n; l.x = x; l.z = z;
  l.y = world.groundAt(x, z, y + 0.7);
  state.loot.set(String(nextId++), l);
}

const TABLE: [LootKind, number][] = [
  ["rifle", 13], ["smg", 13], ["shotgun", 10], ["pistol", 11],
  ["ammo556", 9], ["ammo9", 9], ["shells", 6], ["medkit", 15], ["vest1", 9], ["vest2", 5],
];
const TOTAL = TABLE.reduce((a, [, w]) => a + w, 0);

export function scatterLoot(state: RoomState, world: World, rng: Rng, fill: number) {
  state.loot.clear();
  for (const s of world.map.lootSpots) {
    if (!rng.chance(fill)) continue;
    let r = rng.next() * TOTAL, kind: LootKind = "medkit";
    for (const [k, w] of TABLE) { if ((r -= w) <= 0) { kind = k; break; } }
    if (isWeapon(kind)) {
      const w = WEAPONS[kind];
      dropLoot(state, world, kind, w.mag, s.x, s.y, s.z);
      // A gun always comes with a spare magazine or two.
      const a = rng.next() * 6.28;
      dropLoot(state, world, w.ammo!, AMMO[w.ammo!].pickup, s.x + Math.cos(a) * 0.55, s.y, s.z + Math.sin(a) * 0.55);
    } else dropLoot(state, world, kind, isAmmo(kind) ? AMMO[kind].pickup : 1, s.x, s.y, s.z);
  }
}

/** Applies a pickup. Returns a refusal reason, or null when the item was taken. */
export function takeLoot(state: RoomState, world: World, p: Combatant, id: string): string | null {
  const l = state.loot.get(id);
  if (!l) return "Already taken";
  const kind = l.kind as LootKind, inv = p.inv;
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
    if (!took) return `${AMMO[kind].name} is full`;
    if (took < l.n) { l.n -= took; p.invDirty = true; return null; }
  } else if (kind === "medkit") {
    if (inv.medkits >= MAX_MEDKITS) return "Med kits are full";
    inv.medkits++;
  } else {
    const v = ARMOR_VALUE[kind];
    if (p.state.armor >= v) return "Your vest is better";
    p.state.armor = v;
  }
  state.loot.delete(id);
  p.invDirty = true;
  return null;
}

export function spillInventory(state: RoomState, world: World, p: Combatant) {
  const out: [LootKind, number][] = [];
  for (const s of p.inv.slots) if (s && s.w !== "fists") out.push([s.w, s.mag]);
  for (const k of Object.keys(AMMO) as (keyof typeof AMMO)[]) if (p.inv.ammo[k] > 0) out.push([k, p.inv.ammo[k]]);
  for (let i = 0; i < p.inv.medkits; i++) out.push(["medkit", 1]);
  if (p.state.armor > 50) out.push(["vest2", 1]);
  out.forEach(([k, n], i) => {
    const a = (i / out.length) * 6.28;
    dropLoot(state, world, k, n, p.move.x + Math.cos(a) * 0.8, p.move.y, p.move.z + Math.sin(a) * 0.8);
  });
}
