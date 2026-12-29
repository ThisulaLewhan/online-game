import { expect, it } from "vitest";
import { MAPS, RECALL_TOWERS, defaultSettings, getWorld, hasRecall, mayRecall, mergeSettings, recallTowers, sizesOf, type MapId } from "../src";

const LEAST = { S: 180, L: 330, XL: 430, A: 0 };
it("stands a few recall towers far apart on open ground, on every map and size", { timeout: 240000 }, () => {
  for (const id of (Object.keys(MAPS) as MapId[]).filter((m) => !MAPS[m].arena)) for (const size of sizesOf(id)) {
    const w = getWorld(id, size), all = recallTowers(w), gaps = all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z)));
    console.error(id, size, Math.round(w.map.radius), "nearest pair", Math.round(Math.min(...gaps)));
    expect(all, `${id} ${size}`).toHaveLength(RECALL_TOWERS[size]);
    expect(Math.min(...gaps), `${id} ${size}`).toBeGreaterThan(LEAST[size]);
    for (const t of all) { expect(t.y).toBeGreaterThan(0.9); expect(w.clear(t.x, t.z, 4, t.y + 0.7, t.y + 9)).toBe(true); }
    if (size === "XL") expect(Math.min(...all.map((t) => Math.hypot(t.x, t.z)))).toBeLessThan(120);
    expect(w.movers).toHaveLength(0);
  }
});
it("offers recall in a royale with teams only, and remembers the choice", () => {
  const d = defaultSettings("classic"); expect(d.recall).toBe(true); expect(hasRecall(mergeSettings(d, { squad: 4 }))).toBe(true);
  expect(mayRecall(mergeSettings(d, { squad: 1 }))).toBe(false); expect(mayRecall(defaultSettings("tdm"))).toBe(false);
  const off = mergeSettings(d, { recall: false }); expect(hasRecall(off)).toBe(false); expect(mergeSettings(off, { squad: 2, recall: "yes" }).recall).toBe(false);
});
