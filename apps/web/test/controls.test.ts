import { describe, expect, it } from "vitest";
import { CONTROL_IDS, SIZE, boxOf, clashes, cleanPlace, defaultLayout, fit, mirror, reserved, settle, shapeOf, type Frame, type Layout } from "../lib/controls";

const SCREENS: [string, number, number][] = [["small phone", 667, 375], ["phone", 844, 390], ["phone with notch", 760, 380], ["long phone", 932, 430], ["short browser window", 740, 320], ["tablet", 1180, 820], ["small tablet", 1024, 600]];
const frameOf = (w: number, h: number): Frame => ({ w, h });
const free = (l: Layout, f: Frame) => CONTROL_IDS.filter((k) => clashes(k, l[k], l, f, reserved(f)));

describe("touch layout", () => {
  for (const [name, w, h] of SCREENS) for (const left of [false, true]) it(`${name}, ${left ? "left" : "right"}-handed: nothing overlaps`, () => {
    const f = frameOf(w, h), l = fit(defaultLayout(shapeOf(w, h), left), f);
    expect(free(l, f)).toEqual([]);
    for (const k of CONTROL_IDS) expect(l[k].size, k).toBeGreaterThanOrEqual(36);
  });
  it("keeps the main controls where the defaults put them on a normal phone", () => {
    const f = frameOf(844, 390), d = defaultLayout("phone-wide", false), l = fit(d, f);
    for (const k of ["stick", "fire", "aim", "jump", "crouch", "use", "bag", "prone", "reload"] as const) expect(l[k]).toEqual(d[k]);
  });
  it("repairs a layout with everything piled up, at the largest size", () => {
    const f = frameOf(844, 390), d = defaultLayout("phone-wide", false);
    const l = fit(Object.fromEntries(CONTROL_IDS.map((k) => [k, { ...d[k], side: "r", x: 100, y: 100, size: SIZE[k][1] }])) as Layout, f);
    for (const k of CONTROL_IDS) { const b = boxOf(k, l[k], f); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(f.w); }
    expect(free(l, f)).toEqual([]);
  });
  it("moves a control dropped on the map or off the screen to a free place", () => {
    const f = frameOf(844, 390), l = defaultLayout("phone-wide", false), no = reserved(f);
    for (const [x, y] of [[60, 330], [-50, 900], [5000, -20]]) { const v = settle("jump", { ...l.jump, side: "l", x, y }, l, f, no)!; expect(clashes("jump", v, l, f, no)).toBe(false); }
  });
  it("mirrors both ways", () => { const d = defaultLayout("phone-wide", false); expect(mirror(mirror(d))).toEqual(d); expect(defaultLayout("phone-wide", true).fire.side).toBe("l"); });
  it("rejects or limits damaged saved values", () => {
    expect(cleanPlace("fire", null)).toBeNull(); expect(cleanPlace("fire", { side: "x", x: 1, y: 1, size: 60, alpha: 1 })).toBeNull(); expect(cleanPlace("fire", { side: "l", x: "1", y: 1, size: 60, alpha: 1 })).toBeNull();
    expect(cleanPlace("fire", { side: "l", x: 1, y: 1, size: 9000, alpha: 0 })).toEqual({ side: "l", x: 1, y: 1, size: SIZE.fire[1], alpha: 0.25 });
  });
});
