import { create } from "zustand";
import { persist } from "zustand/middleware";
import { FIRST_LOADOUT, type Loadout } from "@dropzone/shared";
import { isTouch } from "@/lib/device";

export type Quality = "low" | "medium" | "high";
export interface Settings {
  nickname: string;
  /** plays as a woman instead of a man; chosen in the lobby */
  woman: boolean;
  /** which character, or null for one that nobody else in the room starts with */
  look: number | null;
  /** main gun and sidearm for the modes that let players choose */
  kit: Loadout;
  sensitivity: number;
  aimSensitivity: number;
  /** look speed through scopes of 2x and more, on top of the reduction for their zoom */
  scopeSensitivity: number;
  /** where the view goes when aiming with iron sights, a red dot or a holographic sight */
  sightView: "sight" | "shoulder";
  /** what the mouse wheel does to the zoom while aiming */
  wheel: "up" | "down" | "off";
  /** touch: one tap keeps aiming, or only while the finger is down */
  aimHold: boolean;
  /** short buzz on button presses, where the phone supports it */
  haptics: boolean;
  /** thumb look speed on touch devices */
  touchSensitivity: number;
  /** frame limit on touch devices; 30 runs cooler and saves battery */
  mobileFps: 30 | 60;
  invertY: boolean;
  /** gentle pull toward an opponent who is almost under the crosshair */
  aimAssist: boolean;
  /** shooting with a scoped weapon looks through the scope by itself */
  autoScope: boolean;
  quality: Quality | null;
  /** lets the game lower render resolution when frames run long */
  adaptive: boolean;
  volume: number; /** lobby and loading screens, as a part of the volume */ music: number;
  muted: boolean;
  showFps: boolean;
  /** desktop: the small list of keys in the corner of a match */
  keyHints: boolean;
}
export const useSettings = create<Settings & { set: (p: Partial<Settings>) => void }>()(
  persist(
    (set) => ({
      nickname: "", keyHints: true, woman: false, look: null, kit: FIRST_LOADOUT, sensitivity: 1, aimSensitivity: 0.7, scopeSensitivity: 1, sightView: "sight", wheel: "up", aimHold: false, haptics: true, touchSensitivity: 1, mobileFps: 60, invertY: false, aimAssist: true, autoScope: false, quality: null, adaptive: true, volume: 0.7, music: 0.6, muted: false, showFps: false,
      set: (p) => set(p),
    }),
    { name: "dropzone-settings" },
  ),
);

/** First-run guess from the GPU name, core count and memory. */
export function detectQuality(): Quality {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return "low";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    if (isTouch()) {
      // iOS hides the model. Any iPhone that can run WebGL 2 at all handles the middle tier.
      if (/apple|adreno \(tm\) (6[4-9]|7[0-2])\d|mali-g(7[6-9]|[67]1\d)|immortalis|xclipse/.test(gpu)) return "medium";
      return /adreno \(tm\) (7[3-9]\d|8\d\d)/.test(gpu) ? "high" : "low";
    }
    if (/swiftshader|llvmpipe|basic render|software/.test(gpu)) return "low";
    if (/rtx|radeon rx [5-9]|radeon pro|arc\W+[ab]\d|apple m\d|gtx 1[06]/.test(gpu)) return "high";
    if (/intel|uhd|hd graphics|mali|adreno/.test(gpu) && !/iris|xe/.test(gpu)) return "low";
    return navigator.hardwareConcurrency >= 6 ? "medium" : "low";
  } catch {
    return "medium";
  }
}
export const activeQuality = (): Quality => useSettings.getState().quality ?? "medium";

export interface QualitySpec { dpr: number; shadow: number; shadowRange: number; grass: number; grassRange: number; treeNear: number; view: number; antialias: boolean; terrainNormals: boolean; /** pixels per side of ground textures */ tex: number; /** normal maps on buildings, rocks and bark */ normals: boolean; /** frames between shadow updates */ shadowEvery: number; /** 0 draws straight to the screen, 1 adds bloom and colour grading, 2 also contact shading and sun shafts */ post: 0 | 1 | 2; /** metres at which furniture and trim disappear */ detail: number }
export const QUALITY: Record<Quality, QualitySpec> = {
  low: { dpr: 0.85, shadow: 0, shadowRange: 0, grass: 0, grassRange: 0, treeNear: 28, view: 420, antialias: false, terrainNormals: false, tex: 512, normals: true, shadowEvery: 1, post: 0, detail: 45 },
  medium: { dpr: 1, shadow: 1024, shadowRange: 42, grass: 16000, grassRange: 40, treeNear: 55, view: 620, antialias: true, terrainNormals: true, tex: 512, normals: true, shadowEvery: 1, post: 1, detail: 75 },
  high: { dpr: 1.5, shadow: 2048, shadowRange: 62, grass: 42000, grassRange: 58, treeNear: 95, view: 800, antialias: true, terrainNormals: true, tex: 512, normals: true, shadowEvery: 1, post: 2, detail: 120 },
};
/** Phones and tablets: small screens hide a lot, and heat is the real limit, so every tier is far lighter. */
const MOBILE: Record<Quality, QualitySpec> = {
  low: { dpr: 0.9, shadow: 0, shadowRange: 0, grass: 0, grassRange: 0, treeNear: 12, view: 420, antialias: false, terrainNormals: false, tex: 256, normals: false, shadowEvery: 1, post: 0, detail: 26 },
  medium: { dpr: 1.25, shadow: 0, shadowRange: 0, grass: 3000, grassRange: 20, treeNear: 18, view: 420, antialias: true, terrainNormals: false, tex: 512, normals: false, shadowEvery: 1, post: 0, detail: 34 },
  high: { dpr: 1.6, shadow: 1024, shadowRange: 24, grass: 7000, grassRange: 26, treeNear: 28, view: 500, antialias: true, terrainNormals: true, tex: 512, normals: true, shadowEvery: 2, post: 0, detail: 48 },
};
export const qualitySpec = (q: Quality) => (isTouch() ? MOBILE : QUALITY)[q];
