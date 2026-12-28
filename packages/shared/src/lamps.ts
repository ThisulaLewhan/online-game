import type { GameMap } from "./map";
import type { World } from "./physics";

/** Metres a lamp in a room reaches. */
export const LAMP_REACH = 9;

export interface Lamp { x: number; y: number; z: number; /** when it goes on in the dusk, 0..1: not every house at the same moment */ at: number; street: boolean }

const hash = (x: number, z: number) => { const v = Math.sin(Math.floor(x / 18) * 12.9898 + Math.floor(z / 18) * 78.233) * 43758.5453; return v - Math.floor(v); };
const found = new WeakMap<GameMap, Lamp[]>();

/**
 * A lamp in every room something lies in, found by feeling for the walls and the ceiling around it, and those along the
 * streets. Server and browsers find the same ones in the same order, so a broken lamp is just a number.
 * `world` is the untouched map, with every door shut.
 */
export function lampsOf(map: GameMap, world: World): Lamp[] {
  const known = found.get(map);
  if (known) return known;
  const list: Lamp[] = [], R = LAMP_REACH, cells = new Map<string, Lamp[]>(), key = (x: number, z: number) => `${Math.floor(x / R)},${Math.floor(z / R)}`;
  const add = (l: Lamp) => { const k = key(l.x, l.z), c = cells.get(k); list.push(l); if (c) c.push(l); else cells.set(k, [l]); };
  const around = (x: number, z: number) => { const out: Lamp[] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(cells.get(key(x + i * R, z + j * R)) ?? [])); return out; };
  const open = (ax: number, ay: number, az: number, b: Lamp) => { const dx = b.x - ax, dy = b.y - ay, dz = b.z - az, d = Math.hypot(dx, dy, dz) || 1; return world.raycast(ax, ay, az, dx / d, dy / d, dz / d, d, false) >= d - 0.05; };
  for (const s of map.lootSpots) {
    const y = s.y + 1.1, up = world.raycast(s.x, y, s.z, 0, 1, 0, 6, false);
    if (up > 5.5) continue;
    if (around(s.x, s.z).some((l) => Math.hypot(l.x - s.x, l.z - s.z) < 5.5 && l.y > s.y && l.y - s.y < 5 && open(s.x, y, s.z, l))) continue;
    // Into the middle of the room, along the walls of the house.
    let x = s.x, z = s.z;
    const yaw = map.boxes.reduce((a, b) => { if (b.hy < 0.9 || !b.solid) return a; const d = (b.x - s.x) ** 2 + (b.z - s.z) ** 2; return d < a.d ? { d, yaw: b.yaw } : a; }, { d: 1e9, yaw: 0 }).yaw;
    for (const a of [yaw, yaw + Math.PI / 2]) { const dx = Math.cos(a), dz = -Math.sin(a), f = Math.min(5, world.raycast(x, y, z, dx, 0, dz, 5, false)), b = Math.min(5, world.raycast(x, y, z, -dx, 0, -dz, 5, false)); x += dx * (f - b) / 2; z += dz * (f - b) / 2; }
    let roof = world.raycast(x, y, z, 0, 1, 0, 6, false);
    if (roof > 5.5) { x = s.x; z = s.z; roof = up; }
    add({ x, y: y + Math.min(roof - 0.28, 2.6), z, at: hash(x, z), street: false });
  }
  for (const p of map.props) if (p.kind === "lamp") add({ x: p.x + 1.15 * Math.cos(p.yaw), y: p.y + 5.5, z: p.z - 1.15 * Math.sin(p.yaw), at: hash(p.x, p.z), street: true });
  found.set(map, list);
  return list;
}

/** How far along a unit ray a lamp is hit, or Infinity. */
export function hitLamp(l: Lamp, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
  const x = l.x - ox, y = l.y - oy, z = l.z - oz, t = x * dx + y * dy + z * dz, r = l.street ? 0.42 : 0.3;
  return t > 0 && x * x + y * y + z * z - t * t < r * r ? t : Infinity;
}
