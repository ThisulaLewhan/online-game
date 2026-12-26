import {
  CROUCH_HEIGHT, DROP_HEIGHT, MAX_HP, PLAYER_RADIUS, STAND_HEIGHT, STEP_DT, STEP_HEIGHT, WORLD_RADIUS,
} from "./constants";
import type { Box, Cyl, GameMap } from "./map";
import { BTN } from "./protocol";
import { clamp } from "./rng";

export const MODE = { GROUND: 0, FREEFALL: 1, CHUTE: 2 } as const;
const GRAVITY = 18;
const JUMP_V = 6.3;
/** Water is waist deep at most: nobody drowns, they just wade. */
const WADE_FLOOR = -1.15;
export const CHUTE_ALT = 48;

export interface MoveState {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  grounded: boolean;
  mode: number;
  /** 0 standing, 1 crouched */
  crouch: number;
  /** downward speed at the last touchdown, consumed by the server for fall damage */
  impact: number;
}

export const newMoveState = (x: number, y: number, z: number, mode: number = MODE.GROUND): MoveState => ({
  x, y, z, vx: 0, vy: 0, vz: 0, grounded: false, mode, crouch: 0, impact: 0,
});
export const heightOf = (crouch: number) => STAND_HEIGHT + (CROUCH_HEIGHT - STAND_HEIGHT) * crouch;

const CELL = 8, SIDE = 80, OFF = (CELL * SIDE) / 2;

/** Static collision world with a uniform grid as broad phase. */
export class World {
  private boxCells: Int32Array[] = [];
  private cylCells: Int32Array[] = [];
  private stampB: Int32Array;
  private stampC: Int32Array;
  private stamp = 0;
  readonly boxes: Box[];
  readonly cyls: Cyl[];

  constructor(readonly map: GameMap) {
    this.boxes = map.boxes.filter((b) => b.solid);
    this.cyls = map.cyls;
    const bc: number[][] = Array.from({ length: SIDE * SIDE }, () => []);
    const cc: number[][] = Array.from({ length: SIDE * SIDE }, () => []);
    const put = (cells: number[][], i: number, x: number, z: number, ex: number, ez: number) => {
      const x0 = this.ci(x - ex), x1 = this.ci(x + ex), z0 = this.ci(z - ez), z1 = this.ci(z + ez);
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) cells[cz * SIDE + cx].push(i);
    };
    // Cells are padded by the player radius so a lookup of one cell is enough when moving.
    this.boxes.forEach((b, i) => {
      const ex = Math.abs(b.c) * b.hx + Math.abs(b.s) * b.hz, ez = Math.abs(b.s) * b.hx + Math.abs(b.c) * b.hz;
      put(bc, i, b.x, b.z, ex + PLAYER_RADIUS + 0.1, ez + PLAYER_RADIUS + 0.1);
    });
    this.cyls.forEach((c, i) => put(cc, i, c.x, c.z, c.r + PLAYER_RADIUS + 0.1, c.r + PLAYER_RADIUS + 0.1));
    this.boxCells = bc.map((a) => Int32Array.from(a));
    this.cylCells = cc.map((a) => Int32Array.from(a));
    this.stampB = new Int32Array(this.boxes.length);
    this.stampC = new Int32Array(this.cyls.length);
  }

  private ci(v: number) { return clamp(Math.floor((v + OFF) / CELL), 0, SIDE - 1); }
  private cell(x: number, z: number) { return this.ci(z) * SIDE + this.ci(x); }

  /** Highest surface at or below `maxY` under a small footprint. */
  groundAt(x: number, z: number, maxY: number, foot = 0.22) {
    let g = Math.max(this.map.height(x, z), WADE_FLOOR);
    const k = this.cell(x, z);
    for (const i of this.boxCells[k]) {
      const b = this.boxes[i], top = b.y + b.hy;
      if (top <= g || top > maxY) continue;
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx * b.c - dz * b.s) < b.hx + foot && Math.abs(dx * b.s + dz * b.c) < b.hz + foot) g = top;
    }
    for (const i of this.cylCells[k]) {
      const c = this.cyls[i];
      if (c.y1 <= g || c.y1 > maxY) continue;
      const dx = x - c.x, dz = z - c.z, r = c.r + foot * 0.5;
      if (dx * dx + dz * dz < r * r) g = c.y1;
    }
    return g;
  }

  private pushOut(s: MoveState, h: number) {
    const R = PLAYER_RADIUS;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      const k = this.cell(s.x, s.z);
      const lo = s.y + STEP_HEIGHT, hi = s.y + h;
      for (const i of this.boxCells[k]) {
        const b = this.boxes[i];
        if (b.y + b.hy <= lo || b.y - b.hy >= hi) continue;
        const dx = s.x - b.x, dz = s.z - b.z;
        const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
        const qx = clamp(lx, -b.hx, b.hx), qz = clamp(lz, -b.hz, b.hz);
        let ex = lx - qx, ez = lz - qz;
        const d2 = ex * ex + ez * ez;
        if (d2 >= R * R) continue;
        let push: number;
        if (d2 > 1e-9) { const d = Math.sqrt(d2); push = R - d; ex /= d; ez /= d; }
        else {
          const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz);
          if (px < pz) { ex = lx < 0 ? -1 : 1; ez = 0; push = px + R; } else { ex = 0; ez = lz < 0 ? -1 : 1; push = pz + R; }
        }
        this.slide(s, ex * b.c + ez * b.s, -ex * b.s + ez * b.c, push);
        moved = true;
      }
      for (const i of this.cylCells[k]) {
        const c = this.cyls[i];
        if (c.y1 <= lo || c.y0 >= hi) continue;
        const dx = s.x - c.x, dz = s.z - c.z, r = c.r + R, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        const d = Math.sqrt(d2) || 1e-4;
        this.slide(s, dx / d, dz / d, r - d);
        moved = true;
      }
      if (!moved) break;
    }
  }
  private slide(s: MoveState, nx: number, nz: number, push: number) {
    s.x += nx * push; s.z += nz * push;
    const vn = s.vx * nx + s.vz * nz;
    if (vn < 0) { s.vx -= vn * nx; s.vz -= vn * nz; }
  }
  private ceiling(x: number, z: number, from: number, to: number) {
    let c = Infinity;
    for (const i of this.boxCells[this.cell(x, z)]) {
      const b = this.boxes[i], bot = b.y - b.hy;
      if (bot < from - 0.05 || bot > to || bot >= c) continue;
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx * b.c - dz * b.s) < b.hx + 0.2 && Math.abs(dx * b.s + dz * b.c) < b.hz + 0.2) c = bot;
    }
    return c;
  }

  /** Advances one fixed step. Must stay free of any client- or server-only state. */
  step(s: MoveState, buttons: number, yaw: number) {
    const dt = STEP_DT;
    s.impact = 0;
    const f = (buttons & BTN.FWD ? 1 : 0) - (buttons & BTN.BACK ? 1 : 0);
    const r = (buttons & BTN.RIGHT ? 1 : 0) - (buttons & BTN.LEFT ? 1 : 0);
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    let wx = -sy * f + cy * r, wz = -cy * f - sy * r;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }

    let speed: number, accel: number;
    if (s.mode === MODE.FREEFALL) { speed = 17; accel = 14; }
    else if (s.mode === MODE.CHUTE) { speed = 9.5; accel = 9; }
    else {
      const aim = buttons & BTN.AIM, crouching = buttons & BTN.CROUCH;
      speed = 4.3;
      if (buttons & BTN.SPRINT && f > 0 && !aim && !crouching) speed = 6.7;
      if (crouching) speed = 2.3;
      if (aim) speed = Math.min(speed, 2.7);
      if (buttons & BTN.SLOW) speed = Math.min(speed, 1.9);
      if (s.y < -0.35) speed *= 0.55;
      accel = s.grounded ? (wl > 0 ? 38 : 46) : 9;
      s.crouch = clamp(s.crouch + (crouching && s.grounded ? 1 : -1) * dt * 7, 0, 1);
    }
    const dvx = wx * speed - s.vx, dvz = wz * speed - s.vz, dv = Math.hypot(dvx, dvz), mx = accel * dt;
    const k = dv > mx ? mx / dv : 1;
    if (s.mode !== MODE.GROUND || s.grounded || wl > 0) { s.vx += dvx * k; s.vz += dvz * k; }

    // steep ground refuses uphill movement
    if (s.grounded && s.mode === MODE.GROUND) {
      const e = 0.6, h = this.map.height(s.x, s.z);
      if (s.y - h < 0.08) {
        const gx = (this.map.height(s.x + e, s.z) - this.map.height(s.x - e, s.z)) / (2 * e);
        const gz = (this.map.height(s.x, s.z + e) - this.map.height(s.x, s.z - e)) / (2 * e);
        const g = Math.hypot(gx, gz);
        if (g > 1.15) { const up = (s.vx * gx + s.vz * gz) / g; if (up > 0) { s.vx -= (up * gx) / g; s.vz -= (up * gz) / g; } }
      }
    }

    s.x += s.vx * dt; s.z += s.vz * dt;
    const d = Math.hypot(s.x, s.z);
    if (d > WORLD_RADIUS) { s.x *= WORLD_RADIUS / d; s.z *= WORLD_RADIUS / d; }

    const h = heightOf(s.crouch);
    this.pushOut(s, h);

    if (s.mode === MODE.GROUND) {
      if (s.grounded && buttons & BTN.JUMP && !(buttons & BTN.CROUCH)) { s.vy = JUMP_V; s.grounded = false; }
      else if (!s.grounded) s.vy = Math.max(s.vy - GRAVITY * dt, -40);
      else s.vy = 0;
    } else {
      const goal = s.mode === MODE.FREEFALL ? -30 : -6.5;
      s.vy += clamp(goal - s.vy, -22 * dt, 40 * dt);
    }

    const wasGrounded = s.grounded, y0 = s.y;
    let ny = s.y + s.vy * dt;
    if (s.vy > 0) {
      const c = this.ceiling(s.x, s.z, y0 + h, ny + h);
      if (c < Infinity) { ny = c - h - 0.001; s.vy = 0; }
    }
    const ground = this.groundAt(s.x, s.z, y0 + STEP_HEIGHT);
    if (s.mode === MODE.FREEFALL && ny - ground < CHUTE_ALT) s.mode = MODE.CHUTE;
    if (s.vy <= 0 && (ny <= ground || (wasGrounded && ny - ground < 0.42))) {
      if (!wasGrounded) s.impact = s.mode === MODE.GROUND ? -s.vy : 0;
      if (s.mode !== MODE.GROUND) { s.mode = MODE.GROUND; s.vx *= 0.4; s.vz *= 0.4; }
      s.y = ground; s.vy = 0; s.grounded = true;
    } else { s.y = Math.max(ny, ground); s.grounded = false; }
  }

  /** Distance to the first solid surface along a unit ray, or `max`. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, terrain = true): number {
    let best = max;
    if (terrain) best = this.rayTerrain(ox, oy, oz, dx, dy, dz, best);
    const st = ++this.stamp;
    // walk grid cells front to back
    let cx = this.ci(ox), cz = this.ci(oz);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const ix = Math.abs(dx) < 1e-9 ? Infinity : 1 / Math.abs(dx), iz = Math.abs(dz) < 1e-9 ? Infinity : 1 / Math.abs(dz);
    const bx = (cx + (dx > 0 ? 1 : 0)) * CELL - OFF, bz = (cz + (dz > 0 ? 1 : 0)) * CELL - OFF;
    let tx = ix === Infinity ? Infinity : Math.abs(bx - ox) * ix, tz = iz === Infinity ? Infinity : Math.abs(bz - oz) * iz;
    let t = 0;
    while (t <= best && cx >= 0 && cz >= 0 && cx < SIDE && cz < SIDE) {
      const k = cz * SIDE + cx;
      for (const i of this.boxCells[k]) {
        if (this.stampB[i] === st) continue;
        this.stampB[i] = st;
        const h = rayBox(this.boxes[i], ox, oy, oz, dx, dy, dz);
        if (h < best) best = h;
      }
      for (const i of this.cylCells[k]) {
        if (this.stampC[i] === st) continue;
        this.stampC[i] = st;
        const c = this.cyls[i], h = rayCyl(c.x, c.z, c.r, c.y0, c.y1, ox, oy, oz, dx, dy, dz);
        if (h < best) best = h;
      }
      if (tx < tz) { t = tx; tx += CELL * ix; cx += sx; } else { t = tz; tz += CELL * iz; cz += sz; }
    }
    return best;
  }

  private rayTerrain(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) {
    let t = 0, prev = 0;
    while (t < max) {
      const y = oy + dy * t, gap = y - this.map.height(ox + dx * t, oz + dz * t);
      if (gap < 0) {
        let lo = prev, hi = t;
        for (let i = 0; i < 10; i++) {
          const m = (lo + hi) / 2;
          if (oy + dy * m < this.map.height(ox + dx * m, oz + dz * m)) hi = m; else lo = m;
        }
        return hi;
      }
      if (dy >= 0 && y > 60) return max;
      prev = t;
      t += clamp(gap * 0.6, 0.35, 6);
    }
    return max;
  }
}

function rayBox(b: Box, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
  const rx = ox - b.x, rz = oz - b.z;
  let lo = 0, hi = Infinity;
  const slab = (o: number, d: number, h: number) => {
    if (Math.abs(d) < 1e-9) return Math.abs(o) <= h;
    let a = (-h - o) / d, c = (h - o) / d;
    if (a > c) [a, c] = [c, a];
    if (a > lo) lo = a;
    if (c < hi) hi = c;
    return lo <= hi;
  };
  if (!slab(rx * b.c - rz * b.s, dx * b.c - dz * b.s, b.hx)) return Infinity;
  if (!slab(rx * b.s + rz * b.c, dx * b.s + dz * b.c, b.hz)) return Infinity;
  if (!slab(oy - b.y, dy, b.hy)) return Infinity;
  return lo;
}

export function rayCyl(cx: number, cz: number, r: number, y0: number, y1: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
  const px = ox - cx, pz = oz - cz;
  const a = dx * dx + dz * dz, b = px * dx + pz * dz, c = px * px + pz * pz - r * r;
  let best = Infinity;
  if (a > 1e-9) {
    const q = b * b - a * c;
    if (q < 0) return Infinity;
    const t = (-b - Math.sqrt(q)) / a;
    if (t >= 0) { const y = oy + dy * t; if (y >= y0 && y <= y1) best = t; }
    else if (c <= 0 && oy >= y0 && oy <= y1) return 0;
  } else if (c > 0) return Infinity;
  if (Math.abs(dy) > 1e-9) for (const y of [y0, y1]) {
    const t = (y - oy) / dy;
    if (t < 0 || t >= best) continue;
    const x = px + dx * t, z = pz + dz * t;
    if (x * x + z * z <= r * r) best = t;
  }
  return best;
}

/** Ray against a player's head sphere and body cylinder. */
export function rayPlayer(p: { x: number; y: number; z: number; crouch: number }, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): { t: number; head: boolean } | null {
  const h = heightOf(p.crouch);
  const body = rayCyl(p.x, p.z, 0.33, p.y, p.y + h - 0.32, ox, oy, oz, dx, dy, dz);
  const hx = ox - p.x, hy = oy - (p.y + h - 0.16), hz = oz - p.z, hr = 0.19;
  const b = hx * dx + hy * dy + hz * dz, c = hx * hx + hy * hy + hz * hz - hr * hr, q = b * b - c;
  const head = q >= 0 && -b - Math.sqrt(q) >= 0 ? -b - Math.sqrt(q) : Infinity;
  if (body === Infinity && head === Infinity) return null;
  return head < body ? { t: head, head: true } : { t: body, head: false };
}

/** Bullets leave from the right shoulder; the client aims this point at whatever is under the crosshair. */
export function shotOrigin(p: { x: number; y: number; z: number; crouch: number }, yaw: number): [number, number, number] {
  return [p.x + Math.cos(yaw) * 0.18, p.y + heightOf(p.crouch) - 0.28, p.z - Math.sin(yaw) * 0.18];
}

export const fallDamage = (impact: number) => (impact > 13.6 ? Math.min(MAX_HP, (impact - 13.6) * 9) : 0);

/** Evenly spread drop points on a ring, rotated per match. */
export function dropPoint(i: number, n: number, spin: number): [number, number, number] {
  const a = spin + (i / Math.max(1, n)) * Math.PI * 2;
  return [Math.cos(a) * 105, DROP_HEIGHT, Math.sin(a) * 105];
}
