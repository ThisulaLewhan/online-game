import { describe, expect, it } from "vitest";
import { placeLabels, type Named } from "../lib/mapLabels";

const width = (t: string, s: number) => t.length * s * 0.5;
describe("names on the map", () => {
  it("never writes two over each other and always writes the big places", () => {
    const list: Named[] = [];
    for (let i = 0; i < 40; i++) list.push({ text: `Place ${i}`, x: (i * 137) % 400, y: (i * 211) % 400, r: 12, size: 14, tone: i < 6 ? "big" : "town", must: i < 6 });
    const out = placeLabels(list, width);
    for (let i = 0; i < 6; i++) expect(out.some((o) => o.text === `Place ${i}`)).toBe(true);
    expect(out.length).toBeGreaterThan(12);
    for (const a of out) for (const b of out) if (a !== b) expect(Math.abs(a.tx - b.tx) >= (a.w + b.w) / 2 || Math.abs(a.ty - b.ty) >= (a.size + b.size) / 2, `${a.text} over ${b.text}`).toBe(true);
  });
});
