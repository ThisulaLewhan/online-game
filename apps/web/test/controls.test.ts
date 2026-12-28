import { describe, expect, it } from "vitest";
import { CONTROL_IDS, HUD_IDS, PAD_IDS, SIZE, boxOf, clashes, cleanPlace, defaultLayout, fit, mirror, placeAt, reserved, settle, shapeOf, type Frame, type Layout } from "../lib/controls";

const SCREENS: [string, number, number][] = [["small phone", 667, 375], ["phone", 844, 390], ["phone with notch", 760, 380], ["long phone", 932, 430], ["short browser window", 740, 320], ["tablet", 1180, 820], ["small tablet", 1024, 600]];
const frameOf = (w: number, h: number): Frame => ({ w, h });
const free = (l: Layout, f: Frame) => CONTROL_IDS.filter((k) => clashes(k, l[k], l, f, reserved(f)));

describe("touch layout", () => {
  for (const [name, w, h] of SCREENS) for (const left of [false, true]) it(`${name}, ${left ? "left" : "right"}-handed: nothing overlaps`, () => {
    const f = frameOf(w, h), l = fit(defaultLayout(shapeOf(w, h), left, f), f);
    expect(free(l, f)).toEqual([]);
    for (const k of PAD_IDS) expect(l[k].size, k).toBeGreaterThanOrEqual(k === "loot" || k === "use" ? 30 : 36);
  });
  it("keeps the main controls where the defaults put them on a normal phone", () => {
    const f = frameOf(844, 390), d = defaultLayout("phone-wide", false, f), l = fit(d, f);
    for (const k of [...HUD_IDS, "stick", "fire", "aim", "jump", "crouch", "use", "loot", "bag", "prone", "reload"] as const) expect(l[k]).toEqual(d[k]);
  });
  it("repairs a layout with everything piled up, at the largest size", () => {
    const f = frameOf(844, 390), d = defaultLayout("phone-wide", false, f);
    const l = fit(Object.fromEntries(CONTROL_IDS.map((k) => [k, { ...d[k], side: "r", x: 100, y: 100, size: HUD_IDS.includes(k as "map") ? d[k].size : SIZE[k][1] * 0.85 }])) as Layout, f);
    for (const k of CONTROL_IDS) { const b = boxOf(k, l[k], f); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(f.w); }
    expect(free(l, f)).toEqual([]);
  });
  it("moves a control dropped on the map or off the screen to a free place", () => {
    const f = frameOf(844, 390), l = defaultLayout("phone-wide", false, f), no = reserved(f);
    for (const [x, y] of [[60, 330], [-50, 900], [5000, -20]]) { const v = settle("jump", { ...l.jump, side: "l", x, y }, l, f, no)!; expect(clashes("jump", v, l, f, no)).toBe(false); }
  });
  it("mirrors both ways", () => { const f = frameOf(844, 390), d = defaultLayout("phone-wide", false, f), m = defaultLayout("phone-wide", true, f); expect(mirror(mirror(d))).toEqual(d); expect(m.fire.side).toBe("l"); expect(m.map).toEqual(d.map); });
  it("lets everything on the play screen go to the very edge of the glass, notch or not", () => {
    const f: Frame = { w: 760, h: 370, l: 44, r: 44, t: 0, b: 20 }, l = fit(defaultLayout("phone-wide", false, f), f);
    for (const id of CONTROL_IDS) for (const [x, y] of [[-500, 190], [1500, 190], [300, -500], [300, 1500]]) {
      const only = { [id]: l[id] }, v = settle(id, placeAt(id, l[id], x, y, f), only, f, [])!, b = boxOf(id, v, f);
      const gaps = [b.x + 44, 804 - b.x - b.w, b.y, 390 - b.y - b.h];
      expect(Math.min(...gaps), id).toBeGreaterThanOrEqual(-1); expect(Math.min(...gaps), id).toBeLessThanOrEqual(1);
    }
  });
  it("keeps what was moved before when it knows nothing of the display yet", () => {
    const f = frameOf(844, 390), old = { fire: { side: "r" as const, x: 150, y: 120, size: 80, alpha: 1 } };
    const l = fit({ ...defaultLayout("phone-wide", false, f), ...old }, f); expect(l.fire).toEqual(old.fire); expect(free(l, f)).toEqual([]);
  });
  it("rejects or limits damaged saved values", () => {
    expect(cleanPlace("fire", null)).toBeNull(); expect(cleanPlace("fire", { side: "x", x: 1, y: 1, size: 60, alpha: 1 })).toBeNull(); expect(cleanPlace("fire", { side: "l", x: "1", y: 1, size: 60, alpha: 1 })).toBeNull();
    expect(cleanPlace("fire", { side: "l", x: 1, y: 1, size: 9000, alpha: 0 })).toEqual({ side: "l", x: 1, y: 1, size: SIZE.fire[1], alpha: 0.25 });
  });
});
