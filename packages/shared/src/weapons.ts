import { clamp, makeRng } from "./rng";

export type WeaponId = "fists" | "rifle" | "scar" | "ak" | "smg" | "pdw" | "shotgun" | "auto12" | "pistol" | "magnum" | "lmg" | "dmr" | "scout" | "sniper";
export type GunId = Exclude<WeaponId, "fists">;
export type AmmoId = "ammo556" | "ammo762" | "ammo9" | "ammo50" | "shells";
export type WeaponClass = "melee" | "assault" | "smg" | "shotgun" | "pistol" | "lmg" | "dmr" | "sniper";

/** Order matters: match settings store the allowed classes as one bit each. */
export const CLASS_IDS = ["assault", "smg", "shotgun", "pistol", "lmg", "dmr", "sniper"] as const;
export const CLASS_NAMES: Record<(typeof CLASS_IDS)[number], string> = {
  assault: "Assault rifles", smg: "SMGs", shotgun: "Shotguns", pistol: "Pistols", lmg: "Machine guns", dmr: "DMRs", sniper: "Snipers",
};
export const ALL_CLASSES = (1 << CLASS_IDS.length) - 1;

export interface WeaponDef {
  id: WeaponId;
  name: string;
  kind: string;
  cls: WeaponClass;
  damage: number;
  pellets: number;
  headMult: number;
  /** ms between shots */
  interval: number;
  auto: boolean;
  mag: number;
  reloadMs: number;
  ammo: AmmoId | null;
  range: number;
  /** cone half-angle in radians */
  hipSpread: number;
  aimSpread: number;
  falloffStart: number;
  falloffEnd: number;
  falloffMin: number;
  /** camera kick in radians per shot */
  kick: number;
  /** sights this weapon takes, weakest first. The player switches between them. */
  sights: readonly SightId[];
  /** the one it is found with */
  sight: SightId;
}

export type SightId = "iron" | "reddot" | "holo" | "x2" | "x4" | "x6" | "x8";
export interface SightDef {
  name: string;
  /** what the player reads next to the reticle */
  short: string;
  /** how much larger things look than from the hip */
  zoom: number;
  /** a tube to look through: the view around it goes dark */
  tube: boolean;
}
/** Sights only change the view. Spread and damage stay the same with each, so the server has nothing to check. */
export const SIGHTS: Record<SightId, SightDef> = {
  iron: { name: "Iron sights", short: "Iron", zoom: 1.35, tube: false },
  reddot: { name: "Red dot", short: "1x dot", zoom: 1.5, tube: false },
  holo: { name: "Holographic", short: "1x holo", zoom: 1.7, tube: false },
  x2: { name: "2x scope", short: "2x", zoom: 2, tube: true },
  x4: { name: "4x scope", short: "4x", zoom: 4, tube: true },
  x6: { name: "6x scope", short: "6x", zoom: 6, tube: true },
  x8: { name: "8x scope", short: "8x", zoom: 8, tube: true },
};
/** Vertical field of view, in degrees, that shows things `zoom` times larger than `base` does. */
export const zoomFov = (base: number, zoom: number) => (Math.atan(Math.tan((base * Math.PI) / 360) / zoom) * 360) / Math.PI;
/** The next sight up or down, stopping at the ends. `wrap` starts over instead, for controls with one direction. */
export function stepSight(w: WeaponDef, now: SightId, by: 1 | -1, wrap = false): SightId {
  const n = w.sights.length, i = w.sights.indexOf(now) + by;
  return w.sights[wrap ? (i + n) % n : clamp(i, 0, n - 1)];
}

const deg = Math.PI / 180;

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: {
    id: "fists", name: "Fists", kind: "Unarmed", cls: "melee", damage: 32, pellets: 1, headMult: 1.4, interval: 600, auto: true,
    mag: 0, reloadMs: 0, ammo: null, range: 2.1, hipSpread: 0, aimSpread: 0,
    falloffStart: 99, falloffEnd: 100, falloffMin: 1, kick: 0, sights: ["iron"], sight: "iron",
  },
  // 5.56 rifle: quick and easy to hold on target
  rifle: {
    id: "rifle", name: "M416", kind: "Assault rifle", cls: "assault", damage: 24, pellets: 1, headMult: 1.8, interval: 86, auto: true,
    mag: 30, reloadMs: 2100, ammo: "ammo556", range: 420, hipSpread: 2.3 * deg, aimSpread: 0.28 * deg,
    falloffStart: 90, falloffEnd: 240, falloffMin: 0.6, kick: 0.0104, sights: ["reddot", "holo", "x2", "x4", "x6"], sight: "reddot",
  },
  // slower than the M416, but steadier and it hits a little harder
  scar: {
    id: "scar", name: "SCAR-L", kind: "Assault rifle", cls: "assault", damage: 27.5, pellets: 1, headMult: 1.8, interval: 100, auto: true,
    mag: 30, reloadMs: 2350, ammo: "ammo556", range: 430, hipSpread: 2.6 * deg, aimSpread: 0.22 * deg,
    falloffStart: 110, falloffEnd: 270, falloffMin: 0.65, kick: 0.0088, sights: ["reddot", "holo", "x2", "x4"], sight: "holo",
  },
  ak: {
    id: "ak", name: "AKM", kind: "Assault rifle", cls: "assault", damage: 33, pellets: 1, headMult: 1.8, interval: 108, auto: true,
    mag: 30, reloadMs: 2600, ammo: "ammo762", range: 420, hipSpread: 3 * deg, aimSpread: 0.48 * deg,
    falloffStart: 80, falloffEnd: 220, falloffMin: 0.6, kick: 0.0195, sights: ["iron", "reddot", "holo", "x2"], sight: "iron",
  },
  smg: {
    id: "smg", name: "MP5", kind: "Submachine gun", cls: "smg", damage: 21, pellets: 1, headMult: 1.6, interval: 75, auto: true,
    mag: 30, reloadMs: 1950, ammo: "ammo9", range: 220, hipSpread: 1.8 * deg, aimSpread: 0.6 * deg,
    falloffStart: 32, falloffEnd: 110, falloffMin: 0.5, kick: 0.0058, sights: ["iron", "reddot", "holo", "x2"], sight: "holo",
  },
  pdw: {
    id: "pdw", name: "UZI", kind: "Submachine gun", cls: "smg", damage: 16.8, pellets: 1, headMult: 1.6, interval: 50, auto: true,
    mag: 25, reloadMs: 1700, ammo: "ammo9", range: 170, hipSpread: 2.3 * deg, aimSpread: 1.1 * deg,
    falloffStart: 16, falloffEnd: 65, falloffMin: 0.45, kick: 0.0066, sights: ["iron", "reddot"], sight: "iron",
  },
  shotgun: {
    id: "shotgun", name: "M870", kind: "Pump shotgun", cls: "shotgun", damage: 13.5, pellets: 9, headMult: 1.4, interval: 850, auto: false,
    mag: 5, reloadMs: 2900, ammo: "shells", range: 70, hipSpread: 3.5 * deg, aimSpread: 2.5 * deg,
    falloffStart: 10, falloffEnd: 38, falloffMin: 0.2, kick: 0.045, sights: ["iron", "reddot"], sight: "iron",
  },
  auto12: {
    id: "auto12", name: "Saiga-12", kind: "Automatic shotgun", cls: "shotgun", damage: 8, pellets: 8, headMult: 1.3, interval: 320, auto: true,
    mag: 8, reloadMs: 2900, ammo: "shells", range: 55, hipSpread: 4.6 * deg, aimSpread: 3.6 * deg,
    falloffStart: 8, falloffEnd: 30, falloffMin: 0.2, kick: 0.028, sights: ["iron", "reddot", "holo"], sight: "iron",
  },
  pistol: {
    id: "pistol", name: "Glock 17", kind: "Pistol", cls: "pistol", damage: 24, pellets: 1, headMult: 1.8, interval: 135, auto: false,
    mag: 17, reloadMs: 1450, ammo: "ammo9", range: 160, hipSpread: 1.5 * deg, aimSpread: 0.5 * deg,
    falloffStart: 25, falloffEnd: 80, falloffMin: 0.5, kick: 0.015, sights: ["iron", "reddot"], sight: "iron",
  },
  magnum: {
    id: "magnum", name: "Desert Eagle", kind: "Heavy pistol", cls: "pistol", damage: 56, pellets: 1, headMult: 1.9, interval: 330, auto: false,
    mag: 7, reloadMs: 1950, ammo: "ammo50", range: 190, hipSpread: 2.1 * deg, aimSpread: 0.42 * deg,
    falloffStart: 30, falloffEnd: 100, falloffMin: 0.55, kick: 0.044, sights: ["iron", "reddot"], sight: "iron",
  },
  lmg: {
    id: "lmg", name: "M249", kind: "Light machine gun", cls: "lmg", damage: 23, pellets: 1, headMult: 1.6, interval: 75, auto: true,
    mag: 100, reloadMs: 5400, ammo: "ammo556", range: 420, hipSpread: 3.9 * deg, aimSpread: 0.6 * deg,
    falloffStart: 90, falloffEnd: 240, falloffMin: 0.65, kick: 0.0095, sights: ["iron", "reddot", "holo", "x2", "x4"], sight: "iron",
  },
  dmr: {
    id: "dmr", name: "SKS", kind: "Marksman rifle", cls: "dmr", damage: 50, pellets: 1, headMult: 1.9, interval: 260, auto: false,
    mag: 10, reloadMs: 2700, ammo: "ammo762", range: 500, hipSpread: 3.6 * deg, aimSpread: 0.13 * deg,
    falloffStart: 160, falloffEnd: 400, falloffMin: 0.75, kick: 0.023, sights: ["iron", "x2", "x4", "x6"], sight: "x4",
  },
  scout: {
    id: "scout", name: "Kar98k", kind: "Bolt-action rifle", cls: "sniper", damage: 84, pellets: 1, headMult: 2.2, interval: 1350, auto: false,
    mag: 5, reloadMs: 3100, ammo: "ammo762", range: 560, hipSpread: 4 * deg, aimSpread: 0.05 * deg,
    falloffStart: 250, falloffEnd: 520, falloffMin: 0.8, kick: 0.036, sights: ["iron", "x4", "x6"], sight: "x4",
  },
  sniper: {
    id: "sniper", name: "AWM", kind: "Bolt-action sniper", cls: "sniper", damage: 120, pellets: 1, headMult: 2.5, interval: 1750, auto: false,
    mag: 5, reloadMs: 3700, ammo: "ammo762", range: 680, hipSpread: 5.5 * deg, aimSpread: 0.02 * deg,
    falloffStart: 420, falloffEnd: 680, falloffMin: 0.9, kick: 0.055, sights: ["x4", "x6", "x8"], sight: "x6",
  },
};

export const AMMO: Record<AmmoId, { name: string; pickup: number; max: number }> = {
  ammo556: { name: "5.56 mm", pickup: 30, max: 180 },
  ammo762: { name: "7.62 mm", pickup: 20, max: 120 },
  ammo9: { name: "9 mm", pickup: 35, max: 210 },
  ammo50: { name: ".50 AE", pickup: 14, max: 56 },
  shells: { name: "12 gauge", pickup: 8, max: 40 },
};

export const GUNS = (Object.keys(WEAPONS) as WeaponId[]).filter((k): k is GunId => k !== "fists");
export type ArmorId = "vest1" | "vest2" | "helmet1" | "helmet2";
export type GearId = "medkit" | "frag" | "smoke" | "fuelcan";
export type LootKind = GunId | AmmoId | GearId | ArmorId;
/** How much damage each piece soaks up before it is gone. */
export const ARMOR_VALUE: Record<ArmorId, number> = { vest1: 60, vest2: 120, helmet1: 40, helmet2: 80 };
export const isHelmet = (k: string) => k === "helmet1" || k === "helmet2";

export const isWeapon = (k: string): k is GunId => k !== "fists" && k in WEAPONS;
export const isAmmo = (k: string): k is AmmoId => k in AMMO;

export function lootLabel(kind: string): string {
  if (isWeapon(kind)) return WEAPONS[kind].name;
  if (isAmmo(kind)) return AMMO[kind].name;
  if (kind === "medkit") return "Med kit";
  if (kind === "frag") return "Frag grenade";
  if (kind === "smoke") return "Smoke grenade";
  if (kind === "fuelcan") return "Fuel can";
  if (kind === "vest1") return "Light vest";
  if (kind === "vest2") return "Heavy vest";
  return kind === "helmet1" ? "Light helmet" : "Heavy helmet";
}

export function damageAt(w: WeaponDef, dist: number) {
  const t = clamp((dist - w.falloffStart) / (w.falloffEnd - w.falloffStart), 0, 1);
  return w.damage * (1 + (w.falloffMin - 1) * t);
}

export function spreadFor(w: WeaponDef, aiming: boolean, speed: number, stance: number, airborne: boolean) {
  let s = aiming ? w.aimSpread : w.hipSpread;
  s *= 1 + Math.min(speed, 7) * (aiming ? 0.16 : 0.09);
  s *= stance > 1.5 ? 0.55 : stance > 0.5 ? 0.75 : 1;
  if (airborne) s *= 2.4;
  return s;
}

export type Vec3 = [number, number, number];

/** Same seed gives the same pellets on both sides, so predicted tracers match the server's rays. */
export function pelletDirs(w: WeaponDef, seed: number, dir: Vec3, spread: number): Vec3[] {
  const rng = makeRng(Math.imul(seed + 1, 2654435761));
  const [dx, dy, dz] = dir;
  const h = Math.hypot(dx, dz) || 1e-6;
  const rx = -dz / h, rz = dx / h;
  const ux = -rz * dy, uy = rz * dx - rx * dz, uz = rx * dy;
  const out: Vec3[] = [];
  for (let i = 0; i < w.pellets; i++) {
    const a = rng.next() * Math.PI * 2;
    const m = Math.sqrt(rng.next()) * Math.tan(spread);
    const cx = Math.cos(a) * m, cy = Math.sin(a) * m;
    const x = dx + rx * cx + ux * cy, y = dy + uy * cy, z = dz + rz * cx + uz * cy;
    const l = Math.hypot(x, y, z);
    out.push([x / l, y / l, z / l]);
  }
  return out;
}
