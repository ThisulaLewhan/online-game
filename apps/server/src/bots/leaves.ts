import type { GameMap, World } from "@dropzone/shared";
import { sees } from "@dropzone/shared";

/**
 * What leaves hide. Nothing of it stops a bullet or a step, so the shared world knows nothing about it, but a person cannot see through it, and
 * neither may a bot. The shapes and the number of leaf cards a line of sight meets were measured on the plants as the browser draws them.
 */
interface Plant { x: number; y: number; z: number; /** its size, and half its width at the widest */ s: number; r: number; kind: number }
/** Kinds beside the trees: bush, shrub, fern and tall grass. */
const PINE = 0, BROAD = 1, PALM = 2, BUSH = 3, GRASS = 6;
const CELL = 8;
/** Leaf cards in the way that hide a person at a distance. From near, more of somebody shows through. */
const LIMIT = 2.4;
/** Leaves this close to the eyes are looked past, just as they are cleared away from the camera of a player. */
const NEAR = 1.3;

class Leaves {
  private cells = new Map<number, Plant[]>(); private seen = new Map<Plant, number>(); private n = 0;
  constructor(map: GameMap) {
    const put = (p: Plant) => { for (let i = Math.floor((p.x - p.r) / CELL); i <= Math.floor((p.x + p.r) / CELL); i++) for (let j = Math.floor((p.z - p.r) / CELL); j <= Math.floor((p.z + p.r) / CELL); j++) { const k = i * 8192 + j, l = this.cells.get(k); if (l) l.push(p); else this.cells.set(k, [p]); } };
    for (const t of map.trees) put({ x: t.x, y: t.y, z: t.z, s: t.scale, r: (t.kind === PALM ? 2.2 : 3.2) * t.scale, kind: t.kind });
    for (const b of map.bushes) put({ x: b.x, y: b.y, z: b.z, s: b.scale, r: [0.9, 0.75, 0.85][b.v] * b.scale, kind: BUSH + b.v });
    for (const t of map.tall) put({ x: t.x, y: t.y, z: t.z, s: t.scale, r: 0.72 * t.scale, kind: GRASS });
  }

  /** Leaf cards between two points, or as soon as there are more than `stop`, that many. */
  between(ax: number, ay: number, az: number, bx: number, by: number, bz: number, stop = Infinity) {
    const l = Math.hypot(bx - ax, bz - az); if (l <= NEAR) return 0;
    const dx = (bx - ax) / l, dz = (bz - az) / l, up = (by - ay) / l; let sum = 0; this.n++;
    let i = Math.floor(ax / CELL), j = Math.floor(az / CELL); const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, ix = Math.abs(dx) < 1e-9 ? Infinity : 1 / Math.abs(dx), iz = Math.abs(dz) < 1e-9 ? Infinity : 1 / Math.abs(dz);
    let tx = ix === Infinity ? Infinity : Math.abs((i + (dx > 0 ? 1 : 0)) * CELL - ax) * ix, tz = iz === Infinity ? Infinity : Math.abs((j + (dz > 0 ? 1 : 0)) * CELL - az) * iz, t = 0;
    while (t <= l) {
      for (const p of this.cells.get(i * 8192 + j) ?? []) {
        const px = p.x - ax, pz = p.z - az, along = px * dx + pz * dz, off = Math.abs(px * dz - pz * dx);
        if (off >= p.r || this.seen.get(p) === this.n) continue;
        this.seen.set(p, this.n);
        const at = Math.max(NEAR, Math.min(l, along)); let h = (ay + up * at - p.y) / p.s, r = 0, thick = 0;
        if (h < 0) continue;
        if (p.kind === PINE) { r = h < 0.4 ? 0 : h < 2.5 ? 3.2 : 3.2 * (1 - (h - 2.5) / 7); thick = h < 1.2 ? 0.55 : h < 3 ? 0.95 : 1.8; }
        else if (p.kind === BROAD) { const k = (h - 6) / 2.7; if (h < 3.3) { r = 3; thick = 0.1; } else { r = k * k < 1 ? 3.1 * Math.sqrt(1 - k * k) : 0; thick = 2.2; } }
        else if (p.kind === PALM) { const k = (h - 6) / 0.9; r = k * k < 1 ? 2.2 * Math.sqrt(1 - k * k) : 0; thick = 0.9; }
        else if (p.kind === GRASS) { r = h < 0.82 ? 0.72 : 0; thick = 1.6; }
        else { r = h < [0.68, 1.4, 0.65][p.kind - BUSH] ? p.r / p.s : 0; thick = 4; }
        r *= p.s; if (r <= off) continue;
        // Only the part of the plant that lies between the two counts.
        const half = Math.sqrt(r * r - off * off), part = Math.min(l, along + half) - Math.max(NEAR, along - half);
        if (part > 0 && (sum += part * thick / (p.kind < BUSH ? Math.sqrt(p.s) : 1)) > stop) return sum;
      }
      if (tx < tz) { t = tx; tx += CELL * ix; i += si; } else { t = tz; tz += CELL * iz; j += sj; }
    }
    return sum;
  }
}

const all = new WeakMap<GameMap, Leaves>();
export const leavesOf = (map: GameMap) => { let l = all.get(map); if (!l) all.set(map, (l = new Leaves(map))); return l; };

/** How much leaf there may be at a distance before somebody is gone from view. */
const limit = (d: number) => LIMIT + Math.max(0, 11 - d) * 0.5;
/** How well one point can be seen from another: 1 in the open, less through a few leaves, and 0 when it cannot be made out at all. */
export function view(w: World, x: number, y: number, z: number, tx: number, ty: number, tz: number, slack = 0.35) {
  if (!sees(w, x, y, z, tx, ty, tz, slack)) return 0;
  const most = limit(Math.hypot(tx - x, tz - z)), n = leavesOf(w.map).between(x, y, z, tx, ty, tz, most);
  return n > most ? 0 : 1 - (n / most) * 0.7;
}
/** Whether only leaves are in the way: out of sight, but not out of reach of a bullet. */
export function veiled(w: World, x: number, y: number, z: number, tx: number, ty: number, tz: number) { const most = limit(Math.hypot(tx - x, tz - z)); return leavesOf(w.map).between(x, y, z, tx, ty, tz, most) > most; }
