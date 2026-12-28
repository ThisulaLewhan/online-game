import { create } from "zustand";
import { persist } from "zustand/middleware";
import { CONTROL_IDS, cleanPlace, defaultLayout, type Layout, type Shape } from "@/lib/controls";

/** What the player moved, per screen shape. Anything not in here follows the defaults. Kept on this device only. */
type Moved = Partial<Record<Shape, Partial<Layout>>>;
interface Controls { left: boolean; moved: Moved; save: (shape: Shape, left: boolean, l: Layout | null) => void }
const SHAPES: Shape[] = ["phone-wide", "tablet-wide"];

export const useControls = create<Controls>()(
  persist(
    (set, get) => ({
      left: false, moved: {},
      save: (shape, left, l) => {
        const moved: Moved = { ...get().moved };
        // Changing hands turns the other screen shapes around too, custom places included.
        if (left !== get().left) for (const s of SHAPES) if (moved[s]) moved[s] = Object.fromEntries(Object.entries(moved[s]!).map(([k, v]) => [k, { ...v, side: v.side === "l" ? "r" : "l" }]));
        if (l) moved[shape] = l; else delete moved[shape];
        set({ left, moved });
      },
    }),
    {
      name: "dropzone-controls", version: 1,
      // The controls have new places since version 1: what was moved before no longer fits among them. The hand stays as chosen.
      migrate: (raw) => ({ left: (raw as Partial<Controls> | undefined)?.left === true, moved: {} }) as unknown as Controls,
      merge: (raw, now) => {
        const r = raw as Partial<Controls> | undefined, moved: Moved = {};
        for (const s of SHAPES) { const m = r?.moved?.[s]; if (m && typeof m === "object") moved[s] = Object.fromEntries(CONTROL_IDS.flatMap((k) => { const v = cleanPlace(k, m[k]); return v ? [[k, v]] : []; })); }
        return { ...now, left: r?.left === true, moved };
      },
    },
  ),
);
export const layoutFor = (shape: Shape, left: boolean, moved: Moved): Layout => ({ ...defaultLayout(shape, left), ...moved[shape] });
