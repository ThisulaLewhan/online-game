import { expect, it } from "vitest";
import { AMMO, RARE, carryMax, type AmmoId } from "../src";

it("doubles what fits into the pockets where zombies are about, and nowhere else", () => {
  const inv = { slots: [null, null] };
  for (const k of Object.keys(AMMO) as AmmoId[]) {
    expect(carryMax("classic", inv, k)).toBe(AMMO[k].max);
    expect(carryMax("classic", inv, k, true)).toBe(AMMO[k].max * 2);
    expect(carryMax("waves", inv, k)).toBe(AMMO[k].max * 2);
  }
});
it("counts the M249 among the rare finds, like the AWM", () => { expect(RARE).toContain("lmg"); expect(RARE).toContain("sniper"); });
