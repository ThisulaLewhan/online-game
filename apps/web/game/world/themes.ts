import * as THREE from "three";
import type { ArenaId, GameMap, MapId, RoyaleId, World } from "@dropzone/shared";

type RGB = [number, number, number];
/** Everything that makes one map look different from another. Colours in shader code are linear, hex strings are sRGB. */
export interface Theme {
  /** direction towards the sun */
  sun: RGB; sunColor: string; sunPower: number;
  skyLight: string; groundLight: string; fill: number;
  haze: string; fog: number;
  zenith: RGB; middle: RGB; clouds: number;
  exposure: number;
  /** ground texture layers used for open ground and under trees: 0 grass, 1 leaf litter, 3 rock, 4 sand */
  ground: number; under: number;
  tints: { ground: RGB; under: RGB; dirt: RGB; road: RGB; rock: RGB };
  /** 1 turns the brown dirt texture into grey paving */
  paved: number;
  /** below this height the ground turns to beach, above that one to snow */
  beach: number; snow: number;
  dry: number;
  /** 0 bare rock, 1 with moss and lichen */
  moss: number;
  blades: { density: number; root: RGB; tip: RGB; dry: RGB };
  tall: { root: string; tip: string };
  leaves: string; needles: string; stone: string;
  /** shadows, highlights and strength of the colour grade */
  grade: { lift: RGB; gain: RGB; saturation: number; contrast: number };
  /** top-down map: open ground, forest, high ground */
  chart: { ground: RGB; forest: RGB; high: RGB; road: string };
  /** where the squad stands in the lobby, from the middle of the first place on the map */
  stage: { x: number; z: number; yaw: number };
  /** slow orbit behind the menus: centre and heights as seen from the first place, and radius */
  view: { x: number; z: number; r: number; y: number; look: number };
}

const green = { ground: 0, under: 1, tints: { ground: [0.76, 1.26, 0.62], under: [0.62, 0.7, 0.45], dirt: [0.72, 0.86, 0.95], road: [0.72, 0.86, 0.95], rock: [0.92, 0.86, 0.95] } as Theme["tints"], paved: 0.3 };

const ROYALE: Record<RoyaleId, Theme> = {
  island: {
    ...green, sun: [-0.52, 0.5, 0.42], sunColor: "#ffe2b8", sunPower: 3.9, skyLight: "#b9cbe0", groundLight: "#6b6446", fill: 0.95,
    haze: "#aeb9b9", fog: 0.0021, zenith: [0.105, 0.235, 0.42], middle: [0.3, 0.47, 0.62], clouds: 0.47, exposure: 1.16,
    beach: 2.9, snow: 999, dry: 0.75, moss: 0.8,
    blades: { density: 1, root: [0.062, 0.092, 0.024], tip: [0.17, 0.25, 0.062], dry: [0.32, 0.285, 0.115] }, tall: { root: "#4c5a24", tip: "#a9ab5c" },
    leaves: "#dfe6bd", needles: "#d3e0c6", stone: "#c3c8c6",
    grade: { lift: [0, 0.004, 0.01], gain: [1.03, 1, 0.96], saturation: 1.05, contrast: 1.05 },
    chart: { ground: [132, 136, 90], forest: [90, 104, 66], high: [150, 146, 120], road: "#cdbf98" },
    stage: { x: 12, z: 42, yaw: 2.356 }, view: { x: -5, z: 0, r: 118, y: 38, look: -1 },
  },
  valley: {
    ...green, tints: { ground: [0.62, 1.34, 0.46], under: [0.6, 0.78, 0.42], dirt: [0.74, 0.8, 0.82], road: [0.8, 0.84, 0.84], rock: [0.86, 0.88, 0.86] },
    sun: [0.62, 0.42, -0.36], sunColor: "#ffdca0", sunPower: 4.1, skyLight: "#c2d6ea", groundLight: "#5f6a38", fill: 1,
    haze: "#c3cfc4", fog: 0.0026, zenith: [0.09, 0.26, 0.5], middle: [0.32, 0.54, 0.7], clouds: 0.52, exposure: 1.12,
    beach: 2.1, snow: 999, dry: 0.35, moss: 0.8,
    blades: { density: 1.2, root: [0.045, 0.095, 0.02], tip: [0.15, 0.3, 0.055], dry: [0.3, 0.32, 0.1] }, tall: { root: "#41601f", tip: "#a5b84f" },
    leaves: "#d2ecaa", needles: "#c6dfb4", stone: "#bcc3b4",
    grade: { lift: [0, 0.006, 0.004], gain: [1.03, 1.02, 0.94], saturation: 1.14, contrast: 1.03 },
    chart: { ground: [122, 146, 78], forest: [72, 98, 52], high: [138, 146, 104], road: "#d8c9a0" },
    stage: { x: 7, z: 14, yaw: 5.105 }, view: { x: 30, z: 0, r: 96, y: 36, look: 0 },
  },
  desert: {
    ground: 4, under: 4, tints: { ground: [1.62, 1.28, 0.86], under: [1.5, 1.16, 0.76], dirt: [1.18, 1, 0.78], road: [1.3, 1.12, 0.9], rock: [1.45, 1.06, 0.78] }, paved: 0.25,
    sun: [0.38, 0.66, 0.52], sunColor: "#fff0d2", sunPower: 4.7, skyLight: "#cfdcec", groundLight: "#a48355", fill: 0.9,
    haze: "#d9c7a6", fog: 0.0025, zenith: [0.12, 0.29, 0.52], middle: [0.5, 0.6, 0.66], clouds: 0.68, exposure: 0.98,
    beach: 2.4, snow: 999, dry: 0.15, moss: 0,
    blades: { density: 0.16, root: [0.17, 0.12, 0.05], tip: [0.42, 0.33, 0.15], dry: [0.5, 0.38, 0.18] }, tall: { root: "#8a713f", tip: "#d9bf7e" },
    leaves: "#cfc790", needles: "#cfd0a0", stone: "#e2b88c",
    grade: { lift: [0.008, 0.003, 0], gain: [1.05, 1, 0.92], saturation: 1.04, contrast: 1.07 },
    chart: { ground: [206, 178, 128], forest: [190, 160, 112], high: [172, 126, 86], road: "#efe0b8" },
    stage: { x: 6, z: 46, yaw: 3.927 }, view: { x: 0, z: 0, r: 92, y: 34, look: 0 },
  },
  urban: {
    ground: 2, under: 1, tints: { ground: [0.9, 0.92, 0.96], under: [0.62, 0.7, 0.45], dirt: [0.98, 0.98, 1], road: [0.4, 0.42, 0.46], rock: [0.9, 0.9, 0.92] }, paved: 0.9,
    sun: [-0.7, 0.34, -0.3], sunColor: "#ffcfa0", sunPower: 3.6, skyLight: "#b4bfcc", groundLight: "#5b5850", fill: 1.4,
    haze: "#b5afa6", fog: 0.0042, zenith: [0.2, 0.27, 0.36], middle: [0.42, 0.45, 0.48], clouds: 0.4, exposure: 1.18,
    beach: 1.2, snow: 999, dry: 0.2, moss: 0.5,
    blades: { density: 0.22, root: [0.06, 0.08, 0.03], tip: [0.18, 0.21, 0.08], dry: [0.3, 0.27, 0.13] }, tall: { root: "#54602f", tip: "#aaa562" },
    leaves: "#d8d3a0", needles: "#c8d0b4", stone: "#b9b9b4",
    grade: { lift: [0.002, 0.005, 0.012], gain: [1.03, 0.99, 0.94], saturation: 0.86, contrast: 1.08 },
    chart: { ground: [150, 148, 140], forest: [120, 130, 100], high: [150, 148, 140], road: "#77777a" },
    stage: { x: 22.5, z: 9, yaw: Math.PI * 1.03 }, view: { x: 0, z: 0, r: 74, y: 36, look: 0 },
  },
  mountain: {
    ...green, tints: { ground: [0.72, 0.98, 0.64], under: [0.58, 0.62, 0.46], dirt: [0.7, 0.78, 0.86], road: [0.74, 0.8, 0.88], rock: [0.86, 0.92, 1.04] },
    sun: [0.5, 0.36, 0.58], sunColor: "#ffe8cf", sunPower: 4.2, skyLight: "#c4d8f2", groundLight: "#6d7072", fill: 1.32,
    haze: "#b9c8d6", fog: 0.0023, zenith: [0.06, 0.18, 0.42], middle: [0.28, 0.46, 0.68], clouds: 0.5, exposure: 1.06,
    beach: 1.9, snow: 34, dry: 0.4, moss: 0.15,
    blades: { density: 0.75, root: [0.05, 0.08, 0.03], tip: [0.15, 0.21, 0.08], dry: [0.29, 0.28, 0.15] }, tall: { root: "#4b5a2f", tip: "#9ba46a" },
    leaves: "#cfdcb4", needles: "#c2d6c4", stone: "#b9c4cf",
    grade: { lift: [0, 0.004, 0.014], gain: [0.98, 1, 1.05], saturation: 0.98, contrast: 1.06 },
    chart: { ground: [122, 132, 104], forest: [82, 98, 78], high: [226, 232, 238], road: "#cfc9b6" },
    stage: { x: 19, z: -4, yaw: -2.2 }, view: { x: 10, z: -20, r: 104, y: 78, look: 44 },
  },
};

/** The arenas borrow the ground, light and plants of the island they would belong to. */
const ARENAS: Record<ArenaId, Theme> = {
  depot: { ...ROYALE.urban, sun: [-0.62, 0.52, -0.4], fill: 1.1, fog: 0.003, stage: { x: -22, z: -2, yaw: 0.99 }, view: { x: 0, z: 0, r: 62, y: 34, look: 0 } },
  ruins: { ...ROYALE.valley, stage: { x: -16, z: 4, yaw: 0 }, view: { x: 0, z: 0, r: 64, y: 32, look: 0 } },
  library: { ...ROYALE.island, fill: 3.2, exposure: 1.35, beach: 1.6, stage: { x: 0, z: 4.6, yaw: Math.PI }, view: { x: 0, z: 0, r: 58, y: 30, look: 2 } },
  town: { ...ROYALE.island, sun: [0.55, 0.46, 0.4], sunColor: "#ffdcae", beach: 1.6, stage: { x: -5, z: -4, yaw: -2.2 }, view: { x: 0, z: 0, r: 72, y: 36, look: 0 } },
  ward: { ...ROYALE.urban, sun: [-0.5, 0.55, 0.5], fill: 1.3, stage: { x: 0, z: 23, yaw: Math.PI }, view: { x: 0, z: 0, r: 60, y: 34, look: 0 } },
  range: { ...ROYALE.desert, stage: { x: -24, z: -6, yaw: 0.8 }, view: { x: 0, z: 0, r: 104, y: 40, look: 0 } },
};
export const THEMES: Record<MapId, Theme> = { ...ROYALE, ...ARENAS };

/** The look of one map at one size: higher snow on higher hills, and positions in the world. */
export function themeOf(map: GameMap): Theme {
  const t = THEMES[map.id], large = map.size === "L" || map.size === "XL", p = map.pois[0], y = map.height(p.x, p.z);
  return {
    ...t, snow: t.snow < 900 ? t.snow * map.lift : t.snow,
    fog: t.fog * (large ? 0.78 : 1),
    stage: { ...t.stage, x: p.x + t.stage.x, z: p.z + t.stage.z }, view: { ...t.view, x: p.x + t.view.x, z: p.z + t.view.z, y: y + t.view.y, look: y + t.view.look },
  };
}

/** The spot nearest to the planned one where the lobby squad and the camera in front of it have nothing in their way. */
export function clearStage(world: World, stage: Theme["stage"]): Theme["stage"] {
  const { yaw } = stage, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const open = (x: number, z: number, bushes: boolean) => {
    const y = world.map.height(x, z);
    if (y < 1) return false;
    for (let out = -4.7; out <= 7; out += 1.3) for (let side = -3.2; side <= 3.2; side += 1.6) {
      const px = x + fx * out + rx * side, pz = z + fz * out + rz * side;
      if (Math.abs(world.map.height(px, pz) - y) > 0.55 || !world.clear(px, pz, 0.8, y + 0.65, y + 2.4)) return false;
    }
    // Nobody wants to stand up to the chest in grass or in a bush there.
    const near = (t: { x: number; z: number }) => Math.hypot(t.x - x - fx * 1.5, t.z - z - fz * 1.5) < 4.5;
    return !world.map.tall.some(near) && (bushes || !world.map.bushes.some(near));
  };
  // Indoors the place was picked by hand.
  if (world.map.id === "library") return stage;
  // Where every open place has a bush, one with a bush has to do.
  for (const bushes of [false, true]) for (let d = 0; d <= 60; d += 2) for (let i = 0, n = d ? 12 : 1; i < n; i++) {
    const a = (i / n) * Math.PI * 2, x = stage.x + Math.cos(a) * d, z = stage.z + Math.sin(a) * d;
    if (open(x, z, bushes)) return { x, z, yaw };
  }
  return stage;
}

/** Read by every shader that needs the sun or the horizon. Changing map changes these in place. */
export const SUN_DIR = new THREE.Vector3(...THEMES.island.sun).normalize();
export const HAZE = new THREE.Color(THEMES.island.haze);
export function applyTheme(t: Theme) { SUN_DIR.set(...t.sun).normalize(); HAZE.set(t.haze); }
