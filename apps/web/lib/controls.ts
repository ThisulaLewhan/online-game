/** Where the on-screen controls sit. Plain numbers and no page access, so the rules can be tested on their own. */
/** What the screen shows during a match. It can be moved like the buttons, and counts as a rectangle of this size, scaled. */
export const HUD_SIZE = { map: [108, 160], info: [210, 32], feed: [150, 44], menu: [48, 48], lamp: [48, 48], med: [44, 52], guns: [212, 52], throw: [44, 52], health: [308, 44], progress: [208, 28] } as const;
export type HudId = keyof typeof HUD_SIZE;
export const HUD_IDS = Object.keys(HUD_SIZE) as HudId[];
export const PAD_IDS = ["stick", "fire", "fire2", "aim", "jump", "crouch", "prone", "reload", "zoom", "breath", "loot", "use", "bag"] as const;
export type PadId = (typeof PAD_IDS)[number];
export type ControlId = HudId | PadId;
export const CONTROL_IDS: ControlId[] = [...HUD_IDS, ...PAD_IDS];
export const isHud = (id: ControlId): id is HudId => id in HUD_SIZE;
/** The game is played sideways only, so a shape is just a size class. */
export type Shape = "phone-wide" | "tablet-wide";
/** Centre of a control, in CSS pixels from the left or right edge (or the middle) and from the bottom (or the top) of the usable area. `size` is its height. */
export interface Place { side: "l" | "r" | "c"; top?: boolean; x: number; y: number; size: number; alpha: number }
export type Layout = Record<ControlId, Place>;
export interface Box { x: number; y: number; w: number; h: number }
/** Usable area: the screen minus notches and the home bar. `l`, `r`, `t` and `b` say how much screen there is beyond it: things may be moved out there, up to the glass edge. */
export interface Frame { w: number; h: number; l?: number; r?: number; t?: number; b?: number }

export const CONTROL_NAMES: Record<ControlId, string> = {
  map: "Map and team", info: "Time and score", feed: "Kill messages", menu: "Menu", lamp: "Lamp", med: "Med kits", guns: "Guns", throw: "Grenades", health: "Health", progress: "Reload and heal bar",
  stick: "Move", fire: "Shoot", fire2: "Shoot, other thumb", aim: "Aim", jump: "Jump", crouch: "Crouch", prone: "Lie down", reload: "Reload",
  zoom: "Zoom", breath: "Hold breath", loot: "Pick up", use: "Use: doors, vehicles, revive", bag: "Bag",
};
export const SIZE: Record<ControlId, [number, number]> = {
  ...Object.fromEntries(HUD_IDS.map((k) => [k, [Math.round(HUD_SIZE[k][1] * 0.6), Math.round(HUD_SIZE[k][1] * 1.7)]])) as Record<HudId, [number, number]>,
  stick: [84, 190], fire: [52, 130], fire2: [40, 110], aim: [40, 100], jump: [40, 100], crouch: [38, 90], prone: [38, 90], reload: [38, 90], zoom: [38, 90], breath: [38, 90], loot: [34, 70], use: [32, 66], bag: [38, 90],
};
export const ALPHA: [number, number] = [0.25, 1];

const p = (side: "l" | "r", x: number, y: number, size: number): Place => ({ side, x, y, size, alpha: 1 });
/** Placed as players know it from the big phone shooters: a second trigger over the stick, the bag in the corner under it, and
 *  aim, jump and lie down in a column at the edge with fire, crouch and reload beside them. Guns, med kits and grenades are in the bar at the bottom. */
type Pads = Record<PadId, Place>;
const PHONE: Pads = {
  stick: p("l", 120, 96, 112), fire: p("r", 131, 106, 78), fire2: p("l", 42, 194, 56), aim: p("r", 48, 186, 56), jump: p("r", 48, 116, 54), crouch: p("r", 128, 32, 52), prone: p("r", 58, 44, 52), reload: p("r", 192, 34, 48),
  zoom: p("r", 46, 246, 48), breath: p("l", 116, 194, 48), loot: p("r", 172, 218, 42), use: p("r", 172, 268, 38), bag: p("l", 36, 34, 48),
};
const TABLET: Pads = Object.fromEntries(Object.entries(PHONE).map(([k, v]) => [k, { ...v, x: Math.round(v.x * 1.25 + 8), y: Math.round(v.y * 1.25 + 40), size: Math.round(v.size * 1.22) }])) as Pads;
const DEFAULTS: Record<Shape, Pads> = { "phone-wide": PHONE, "tablet-wide": TABLET };
/** The map at the top left, the clock in the middle, menu and lamp at the right, and at the bottom health, above it guns, above those what takes time. Smaller on a small phone. */
function hudLayout(shape: Shape, f: Frame): Record<HudId, Place> {
  const k = shape === "tablet-wide" ? 1 : Math.min(0.95, Math.max(0.74, (f.w - 470) / 308));
  const at = (id: HudId, side: Place["side"], x: number, y: number, top = false): Place => ({ side, top, x, y, size: HUD_SIZE[id][1] * k, alpha: 1 });
  const row = 9 + 70 * k;
  return {
    map: at("map", "l", 8 + 54 * k, 6 + 80 * k, true), info: at("info", "c", 0, 6 + 16 * k, true), feed: at("feed", "r", 16 + 123 * k, 6 + 22 * k, true), menu: at("menu", "r", 8 + 24 * k, 6 + 24 * k, true), lamp: at("lamp", "r", 8 + 24 * k, 12 + 72 * k, true),
    health: at("health", "c", 0, 6 + 22 * k), med: at("med", "c", -132 * k, row), guns: at("guns", "c", 0, row), throw: at("throw", "c", 132 * k, row), progress: at("progress", "c", 0, row + 6 + 40 * k),
  };
}

export const shapeOf = (w: number, h: number): Shape => (Math.min(w, h) >= 600 ? "tablet-wide" : "phone-wide");
/** The other hand: only the buttons change sides, what there is to read stays. */
export const mirror = (l: Partial<Layout>): Layout => Object.fromEntries(CONTROL_IDS.flatMap((k) => { const v = l[k]; return v ? [[k, isHud(k) ? v : { ...v, side: v.side === "l" ? "r" : "l" }]] : []; })) as Layout;
export const defaultLayout = (shape: Shape, left: boolean, f: Frame): Layout => {
  // Buttons take the same share of a small phone as of a normal one.
  const s = shape === "phone-wide" ? Math.min(1, Math.max(0.85, f.w / 780)) : 1, pads = Object.fromEntries(PAD_IDS.map((k) => { const v = DEFAULTS[shape][k]; return [k, s === 1 ? v : { ...v, x: Math.round(v.x * s), y: Math.round(v.y * s), size: Math.round(v.size * s) }]; })) as Pads;
  const l = { ...hudLayout(shape, f), ...pads }; return left ? mirror(l) : l; };

/** The pickup card and the use button are wide strips with words on them; everything else is round. */
export const LOOT_WIDTH = 3.9, USE_WIDTH = 3.6;
export const isStrip = (id: ControlId) => id === "loot" || id === "use";
export const widthOf = (id: ControlId, size: number) => size * (id === "loot" ? LOOT_WIDTH : id === "use" ? USE_WIDTH : isHud(id) ? HUD_SIZE[id][0] / HUD_SIZE[id][1] : 1);
export function boxOf(id: ControlId, v: Place, f: Frame): Box {
  const w = widthOf(id, v.size), cx = v.side === "l" ? v.x : v.side === "r" ? f.w - v.x : f.w / 2 + v.x, cy = v.top ? v.y : f.h - v.y;
  return { x: cx - w / 2, y: cy - v.size / 2, w, h: v.size };
}
export function placeAt(id: ControlId, v: Place, cx: number, cy: number, f: Frame): Place {
  // What there is to read also keeps to the middle or to the top, whichever is close, on any screen.
  const hud = isHud(id), side = hud && Math.abs(cx - f.w / 2) < f.w / 6 ? "c" : cx < f.w / 2 ? "l" : "r", top = hud && cy < f.h / 2;
  return { ...v, side, ...(hud ? { top } : {}), x: Math.round(side === "l" ? cx : side === "r" ? f.w - cx : cx - f.w / 2), y: Math.round(top ? cy : f.h - cy) };
}
const GAP = 4;
const meets = (a: Box, b: Box, gap = GAP) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/** Round controls may sit corner to corner; only strips and panels count as full rectangles. */
function touches(a: ControlId, A: Box, b: ControlId, B: Box) {
  // The parts of the display may stand edge to edge.
  const hud = +isHud(a) + +isHud(b);
  if (!meets(A, B, hud === 2 ? -3 : hud ? 0 : GAP)) return false;
  if (hud || isStrip(a) || isStrip(b)) return true;
  return Math.hypot(A.x + A.w / 2 - B.x - B.w / 2, A.y + A.h / 2 - B.y - B.h / 2) < (A.w + B.w) / 2 + GAP;
}
const SLIP = 0.6; // places are whole pixels, so half of an odd width may stick out
const inside = (b: Box, f: Frame) => b.x >= -(f.l ?? 0) - SLIP && b.y >= -(f.t ?? 0) - SLIP && b.x + b.w <= f.w + (f.r ?? 0) + SLIP && b.y + b.h <= f.h + (f.b ?? 0) + SLIP;

/** The one part of the screen everything stays clear of: the middle, where you aim. */
export const reserved = (f: Frame): Box[] => [{ x: f.w / 2 - 36, y: f.h / 2 - 36, w: 72, h: 72 }];

export function clashes(id: ControlId, v: Place, l: Partial<Layout>, f: Frame, no: Box[]): boolean {
  const b = boxOf(id, v, f);
  return !inside(b, f) || no.some((r) => meets(b, r, 0)) || CONTROL_IDS.some((k) => k !== id && l[k] && touches(id, b, k, boxOf(k, l[k]!, f)));
}
/** The closest free spot to where a control was dropped, or null when the screen has no room for it. */
export function settle(id: ControlId, v: Place, l: Partial<Layout>, f: Frame, no: Box[]): Place | null {
  const b = boxOf(id, v, f), w = b.w / 2, h = b.h / 2;
  const cx = Math.min(f.w + (f.r ?? 0) - w, Math.max(w - (f.l ?? 0), b.x + w)), cy = Math.min(f.h + (f.b ?? 0) - h, Math.max(h - (f.t ?? 0), b.y + h)), at = placeAt(id, v, cx, cy, f);
  // Already fine where it is: not even rounded.
  if (!clashes(id, v, l, f, no)) return v;
  if (!clashes(id, at, l, f, no)) return at;
  for (let r = 6; r < Math.max(f.w, f.h); r += 6) {
    const n = Math.max(12, Math.round(r / 3));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, q = placeAt(id, v, cx + Math.cos(a) * r, cy + Math.sin(a) * r, f);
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
    for (let s = 1; !v && s > 0.5; s -= 0.12) v = settle(k, s === 1 ? l[k] : { ...l[k], size: Math.round(l[k].size * s) }, out, f, no);
    out[k] = v ?? l[k];
  }
  return out as Layout;
}

/** Whatever was in storage, reduced to values that make sense. */
export function cleanPlace(id: ControlId, raw: unknown): Place | null {
  const v = raw as Place | null;
  if (!v || typeof v !== "object" || (v.side !== "l" && v.side !== "r" && !(v.side === "c" && isHud(id))) || ![v.x, v.y, v.size, v.alpha].every(Number.isFinite)) return null;
  const c = (n: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, n));
  return { side: v.side, ...(isHud(id) ? { top: v.top === true } : {}), x: c(v.x, [v.side === "c" ? -3000 : -200, 3000]), y: c(v.y, [-200, 3000]), size: c(v.size, SIZE[id]), alpha: c(v.alpha, ALPHA) };
}
