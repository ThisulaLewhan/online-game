import { clamp, makeRng } from "./rng";

export type WeaponId = "fists" | "rifle" | "smg" | "shotgun" | "pistol";
export type AmmoId = "ammo556" | "ammo9" | "shells";

export interface WeaponDef {
  id: WeaponId;
  name: string;
  kind: string;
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
  aimFov: number;
}

const deg = Math.PI / 180;

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: {
    id: "fists", name: "Fists", kind: "Unarmed", damage: 20, pellets: 1, headMult: 1.4, interval: 600, auto: true,
    mag: 0, reloadMs: 0, ammo: null, range: 2.1, hipSpread: 0, aimSpread: 0,
    falloffStart: 99, falloffEnd: 100, falloffMin: 1, kick: 0, aimFov: 60,
  },
  rifle: {
    id: "rifle", name: "KR-7", kind: "Assault rifle", damage: 31, pellets: 1, headMult: 2.1, interval: 95, auto: true,
    mag: 30, reloadMs: 2300, ammo: "ammo556", range: 420, hipSpread: 2.4 * deg, aimSpread: 0.3 * deg,
    falloffStart: 90, falloffEnd: 240, falloffMin: 0.6, kick: 0.0105, aimFov: 38,
  },
  smg: {
    id: "smg", name: "Wasp 9", kind: "Submachine gun", damage: 23, pellets: 1, headMult: 1.8, interval: 70, auto: true,
    mag: 35, reloadMs: 1900, ammo: "ammo9", range: 220, hipSpread: 1.9 * deg, aimSpread: 0.75 * deg,
    falloffStart: 30, falloffEnd: 100, falloffMin: 0.5, kick: 0.0062, aimFov: 46,
  },
  shotgun: {
    id: "shotgun", name: "Breacher 12", kind: "Shotgun", damage: 13, pellets: 9, headMult: 1.4, interval: 820, auto: false,
    mag: 6, reloadMs: 2700, ammo: "shells", range: 70, hipSpread: 3.6 * deg, aimSpread: 2.6 * deg,
    falloffStart: 10, falloffEnd: 38, falloffMin: 0.2, kick: 0.045, aimFov: 48,
  },
  pistol: {
    id: "pistol", name: "M19", kind: "Pistol", damage: 26, pellets: 1, headMult: 1.9, interval: 150, auto: false,
    mag: 15, reloadMs: 1500, ammo: "ammo9", range: 160, hipSpread: 1.5 * deg, aimSpread: 0.5 * deg,
    falloffStart: 25, falloffEnd: 80, falloffMin: 0.5, kick: 0.016, aimFov: 48,
  },
};

export const AMMO: Record<AmmoId, { name: string; pickup: number; max: number }> = {
  ammo556: { name: "5.56 mm", pickup: 30, max: 180 },
  ammo9: { name: "9 mm", pickup: 35, max: 210 },
  shells: { name: "12 gauge", pickup: 8, max: 40 },
};

export type LootKind = Exclude<WeaponId, "fists"> | AmmoId | "medkit" | "vest1" | "vest2";
export const ARMOR_VALUE = { vest1: 50, vest2: 100 } as const;

export const isWeapon = (k: string): k is Exclude<WeaponId, "fists"> => k !== "fists" && k in WEAPONS;
export const isAmmo = (k: string): k is AmmoId => k in AMMO;

export function lootLabel(kind: string): string {
  if (isWeapon(kind)) return WEAPONS[kind].name;
  if (isAmmo(kind)) return AMMO[kind].name;
  if (kind === "medkit") return "Med kit";
  if (kind === "vest1") return "Light vest";
  return "Heavy vest";
}

export function damageAt(w: WeaponDef, dist: number) {
  const t = clamp((dist - w.falloffStart) / (w.falloffEnd - w.falloffStart), 0, 1);
  return w.damage * (1 + (w.falloffMin - 1) * t);
}

export function spreadFor(w: WeaponDef, aiming: boolean, speed: number, crouched: boolean, airborne: boolean) {
  let s = aiming ? w.aimSpread : w.hipSpread;
  s *= 1 + Math.min(speed, 7) * (aiming ? 0.16 : 0.09);
  if (crouched) s *= 0.75;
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
