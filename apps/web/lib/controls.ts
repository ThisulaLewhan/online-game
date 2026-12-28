/** Where the on-screen controls sit. Plain numbers and no page access, so the rules can be tested on their own. */
export const CONTROL_IDS = ["stick", "fire", "fire2", "aim", "jump", "crouch", "prone", "reload", "zoom", "breath", "loot", "use", "bag"] as const;
export type ControlId = (typeof CONTROL_IDS)[number];
/** The game is played sideways only, so a shape is just a size class. */
export type Shape = "phone-wide" | "tablet-wide";
/** Centre of a control, in CSS pixels from the left or right edge and from the bottom of the usable area. */
export interface Place { side: "l" | "r"; x: number; y: number; size: number; alpha: number }
export type Layout = Record<ControlId, Place>;
export interface Box { x: number; y: number; w: number; h: number }
/** Usable area: the screen minus notches and the home bar. */
export interface Frame { w: number; h: number }

export const CONTROL_NAMES: Record<ControlId, string> = {
  stick: "Move", fire: "Shoot", fire2: "Shoot, other thumb", aim: "Aim", jump: "Jump", crouch: "Crouch", prone: "Lie down", reload: "Reload",
  zoom: "Zoom", breath: "Hold breath", loot: "Pick up", use: "Use: doors, vehicles, revive", bag: "Bag",
};
export const SIZE: Record<ControlId, [number, number]> = {
  stick: [84, 190], fire: [52, 130], fire2: [40, 110], aim: [40, 100], jump: [40, 100], crouch: [38, 90], prone: [38, 90], reload: [38, 90], zoom: [38, 90], breath: [38, 90], loot: [40, 76], use: [36, 70], bag: [38, 90],
};
export const ALPHA: [number, number] = [0.25, 1];

const p = (side: "l" | "r", x: number, y: number, size: number): Place => ({ side, x, y, size, alpha: 1 });
/** Placed as players know it from the big phone shooters: a second trigger over the stick, the bag in the corner under it, and
 *  aim, jump and lie down in a column at the edge with fire, crouch and reload beside them. Guns, med kits and grenades are in the bar at the bottom. */
const PHONE: Layout = {
  stick: p("l", 120, 96, 112), fire: p("r", 131, 106, 78), fire2: p("l", 42, 194, 56), aim: p("r", 48, 186, 56), jump: p("r", 48, 116, 54), crouch: p("r", 128, 32, 52), prone: p("r", 58, 44, 52), reload: p("r", 192, 34, 48),
  zoom: p("r", 46, 246, 48), breath: p("l", 116, 194, 48), loot: p("r", 206, 226, 50), use: p("r", 172, 280, 44), bag: p("l", 36, 34, 48),
};
const TABLET: Layout = Object.fromEntries(Object.entries(PHONE).map(([k, v]) => [k, { ...v, x: Math.round(v.x * 1.25 + 8), y: Math.round(v.y * 1.25 + 40), size: Math.round(v.size * 1.22) }])) as Layout;
export const DEFAULTS: Record<Shape, Layout> = { "phone-wide": PHONE, "tablet-wide": TABLET };

export const shapeOf = (w: number, h: number): Shape => (Math.min(w, h) >= 600 ? "tablet-wide" : "phone-wide");
const flip = (v: Place): Place => ({ ...v, side: v.side === "l" ? "r" : "l" });
export const mirror = (l: Layout): Layout => Object.fromEntries(CONTROL_IDS.map((k) => [k, flip(l[k])])) as Layout;
export const defaultLayout = (shape: Shape, left: boolean): Layout => (left ? mirror(DEFAULTS[shape]) : DEFAULTS[shape]);

/** The pickup card and the use button are wide strips with words on them; everything else is round. */
export const LOOT_WIDTH = 4.6, USE_WIDTH = 3.8;
export const isStrip = (id: ControlId) => id === "loot" || id === "use";
export const widthOf = (id: ControlId, size: number) => size * (id === "loot" ? LOOT_WIDTH : id === "use" ? USE_WIDTH : 1);
export function boxOf(id: ControlId, v: Place, f: Frame): Box {
  const w = widthOf(id, v.size), cx = v.side === "l" ? v.x : f.w - v.x;
  return { x: cx - w / 2, y: f.h - v.y - v.size / 2, w, h: v.size };
}
export function placeAt(v: Place, cx: number, cy: number, f: Frame): Place {
  const side = cx < f.w / 2 ? "l" : "r";
  return { ...v, side, x: Math.round(side === "l" ? cx : f.w - cx), y: Math.round(f.h - cy) };
}
const GAP = 4;
const meets = (a: Box, b: Box, gap = GAP) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/** Round controls may sit corner to corner; only strips and panels count as full rectangles. */
function touches(a: ControlId, A: Box, b: ControlId, B: Box) {
  if (!meets(A, B)) return false;
  if (isStrip(a) || isStrip(b)) return true;
  return Math.hypot(A.x + A.w / 2 - B.x - B.w / 2, A.y + A.h / 2 - B.y - B.h / 2) < (A.w + B.w) / 2 + GAP;
}
const inside = (b: Box, f: Frame) => b.x >= 0 && b.y >= 0 && b.x + b.w <= f.w && b.y + b.h <= f.h;

/** How wide the bar with health, guns, med kits and grenades is. The style sheet has the same sum in `--bar`. */
export const barWidth = (w: number) => Math.min(308, Math.max(232, w - 470));
/** Parts of the screen that controls stay clear of: map with the names under it, menu and lamp, clock, weapons and health, and the middle where you aim. */
export function reserved(f: Frame): Box[] {
  const mid = f.w / 2, bar = barWidth(f.w);
  return [
    { x: 8, y: 6, w: 108, h: 160 },
    { x: f.w - 56, y: 6, w: 48, h: 102 },
    { x: mid - 105, y: 6, w: 210, h: 32 },
    { x: mid - bar / 2, y: f.h - 112, w: bar, h: 112 },
    { x: mid - 48, y: f.h / 2 - 48, w: 96, h: 96 },
  ];
}

export function clashes(id: ControlId, v: Place, l: Partial<Layout>, f: Frame, no: Box[]): boolean {
  const b = boxOf(id, v, f);
  return !inside(b, f) || no.some((r) => meets(b, r, 0)) || CONTROL_IDS.some((k) => k !== id && l[k] && touches(id, b, k, boxOf(k, l[k]!, f)));
}
/** The closest free spot to where a control was dropped, or null when the screen has no room for it. */
export function settle(id: ControlId, v: Place, l: Partial<Layout>, f: Frame, no: Box[]): Place | null {
  const b = boxOf(id, v, f), w = b.w / 2, h = b.h / 2;
  const cx = Math.min(f.w - w, Math.max(w, b.x + w)), cy = Math.min(f.h - h, Math.max(h, b.y + h)), at = placeAt(v, cx, cy, f);
  if (!clashes(id, at, l, f, no)) return at;
  for (let r = 6; r < Math.max(f.w, f.h); r += 6) {
    const n = Math.max(12, Math.round(r / 3));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, q = placeAt(v, cx + Math.cos(a) * r, cy + Math.sin(a) * r, f);
      if (!clashes(id, q, l, f, no)) return q;
    }
  }
  return null;
}
/** A saved layout made to fit this very screen. Nothing overlaps; on a tiny screen controls shrink before they go. */
export function fit(l: Layout, f: Frame): Layout {
  const no = reserved(f), out: Partial<Layout> = {};
  for (const k of CONTROL_IDS) {
    let v: Place | null = null;
    for (let s = 1; !v && s > 0.5; s -= 0.12) v = settle(k, { ...l[k], size: Math.round(l[k].size * s) }, out, f, no);
    out[k] = v ?? l[k];
  }
  return out as Layout;
}

/** Whatever was in storage, reduced to values that make sense. */
export function cleanPlace(id: ControlId, raw: unknown): Place | null {
  const v = raw as Place | null;
  if (!v || typeof v !== "object" || (v.side !== "l" && v.side !== "r") || ![v.x, v.y, v.size, v.alpha].every(Number.isFinite)) return null;
  const c = (n: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, n));
  return { side: v.side, x: c(v.x, [0, 3000]), y: c(v.y, [0, 3000]), size: c(v.size, SIZE[id]), alpha: c(v.alpha, ALPHA) };
}
