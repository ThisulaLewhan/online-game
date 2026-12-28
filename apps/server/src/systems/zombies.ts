import {
  DOOR, HARM, MAX_HP, MODE, STEP_HEIGHT, WATER_LEVEL, Z, Z_BREAK, Z_LAG_MS, Z_LIE_MS, Z_RISE_MS, lerp, packZombies, sampleGrid, sees, wrapAngle,
  type Rng, type World, type ZombiePose, type ZombieSnap,
} from "@dropzone/shared";
import type { Combatant } from "./player";

/** At most this many in a match, and this many around one player, so neither the server nor a phone notices them. */
const MOST = 90, AROUND = 20;
/** Metres: how far out they rise, from where a player counts as near, and beyond which they are forgotten. */
const RISE_FROM = 38, RISE_TO = 95, NEAR = 120, LOST = 170, SEND = 140;
/** Milliseconds between two packs for the same player. */
const PACK_MS = 8000;
const WALK = 1.35, RUSH = 3, RUN = 4.7, RADIUS = 0.32;
/** They notice somebody in plain sight from SIGHT, and anybody at all from SMELL. */
const SIGHT = 36, SMELL = 11;
const BITE_MS = 1300, BITE_AT = 420, BITE = 10 * (MAX_HP / 100);
/** Damage one of them does to a door in a second, once there are enough. */
const POUND = 4;

interface Pack { x: number; z: number; until: number; loud: number }
export interface Zombie extends ZombiePose {
  id: number; s: number; hp: number; pack: Pack;
  /** when it is done rising, or lying */
  at: number;
  target: Combatant | null; seen: number;
  /** where it is heading right now */
  wx: number; wz: number; speed: number; pace: number;
  /** the shut door it stands at, or -1 */
  door: number;
  nextThink: number; bite: number; bitten: boolean;
  /** place at the last look, for noticing that it is stuck, and the way around */
  lx: number; lz: number; stuck: number; turn: number; turnUntil: number;
  /** a wound or a shove slows it down for a moment */
  slow: number;
  /** what the browsers were last told, to judge shots by */
  past: { t: number; x: number; y: number; z: number; yaw: number }[];
}

export interface ZombieHost {
  world: World; rng: Rng;
  bite(c: Combatant, amount: number, z: Zombie): void;
  /** Wears a door down; false once it is broken. */
  pound(door: number, amount: number): void;
}

/** The dead of one match. They come in packs out of the forest floor when it is fully dark, and fall down when the sun rises. */
export class Zombies {
  readonly all: Zombie[] = [];
  private id = 0; private nextRise = 0; private lastPack = new Map<Combatant, number>(); private ticks = 0; private ended = false;
  private doors = new Map<string, number[]>();

  constructor(private host: ZombieHost) {
    host.world.map.doors.forEach((d, i) => { const k = this.cell(d.x, d.z), l = this.doors.get(k); if (l) l.push(i); else this.doors.set(k, [i]); });
  }
  private cell(x: number, z: number) { return `${Math.floor(x / 24)},${Math.floor(z / 24)}`; }
  private doorsNear(x: number, z: number) { const out: number[] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(this.doors.get(this.cell(x + i * 24, z + j * 24)) ?? [])); return out; }

  private forest(x: number, z: number) { const { map } = this.host.world; return sampleGrid(map.grid, map.forest, x, z); }
  /** Forest floor or the open ground right next to it, dry, flat enough and free. */
  private grave(x: number, z: number) {
    const { world } = this.host, h = world.map.height(x, z);
    if (h < WATER_LEVEL + 0.8 || Math.hypot(x, z) > world.map.radius - 5) return false;
    if (this.forest(x, z) < 0.3 && ![[18, 0], [-18, 0], [0, 18], [0, -18]].some(([a, b]) => this.forest(x + a, z + b) > 0.4)) return false;
    return Math.abs(world.map.height(x + 1, z) - h) < 0.8 && Math.abs(world.map.height(x, z + 1) - h) < 0.8 && world.clear(x, z, 0.45, h + 0.1, h + 1.8) && world.groundAt(x, z, h + 4) < h + 0.1;
  }

  /** Lets one climb out of the ground here. */
  rise(x: number, z: number, now: number, pack: Pack = { x, z, until: now + 8000, loud: 0 }, quick = false): Zombie {
    const { rng, world } = this.host, yaw = rng.next() * Math.PI * 2;
    const q: Zombie = {
      id: (this.id = (this.id % 65000) + 1), s: quick ? Z.WALK : Z.RISE, hp: MAX_HP, pack, x, y: world.map.height(x, z), z, yaw, at: now + (quick ? 0 : Z_RISE_MS), target: null, seen: 0, wx: x, wz: z, speed: 0, pace: 0.86 + rng.next() * 0.28,
      door: -1, nextThink: now + rng.next() * 250, bite: 0, bitten: true, lx: x, lz: z, stuck: 0, turn: 0, turnUntil: 0, slow: 0, past: [],
    };
    this.all.push(q);
    return q;
  }

  private spawn(now: number, people: Combatant[]) {
    const { rng } = this.host;
    for (const c of people) {
      if (this.all.length >= MOST) return;
      if (now - (this.lastPack.get(c) ?? -PACK_MS) < PACK_MS) continue;
      if (this.all.filter((q) => q.s !== Z.DEAD && Math.hypot(q.x - c.move.x, q.z - c.move.z) < NEAR).length >= AROUND) continue;
      for (let i = 0; i < 14; i++) {
        // Further and further out, for whoever is in a town far from any tree.
        const a = rng.next() * Math.PI * 2, d = RISE_FROM + rng.next() * (RISE_TO - RISE_FROM) * (i < 8 ? 1 : 1.45), x = c.move.x + Math.cos(a) * d, z = c.move.z + Math.sin(a) * d;
        if (!this.grave(x, z) || people.some((q) => Math.hypot(q.move.x - x, q.move.z - z) < RISE_FROM - 8)) continue;
        // Most packs drift to where people are, without knowing exactly where. The others roam from the start.
        const to = rng.next() < 0.75, pack: Pack = to ? { x: c.move.x + (rng.next() - 0.5) * 36, z: c.move.z + (rng.next() - 0.5) * 36, until: now + 60000, loud: 0 } : { x, z, until: now + 5000, loud: 0 }, want = Math.min(6 + Math.floor(rng.next() * 4), MOST - this.all.length);
        for (let k = 0, n = 0; n < want && k < 40; k++) {
          const b = rng.next() * Math.PI * 2, r = 1 + rng.next() * 9, gx = x + Math.cos(b) * r, gz = z + Math.sin(b) * r;
          if (!this.grave(gx, gz)) continue;
          this.rise(gx, gz, now, pack).at += rng.next() * 1500; n++;
        }
        this.lastPack.set(c, now);
        break;
      }
    }
  }

  /** Something loud: everyone who hears it comes to look, unless they already have somebody in sight. */
  noise(x: number, z: number, r: number, now: number) {
    if (this.ended) return;
    for (const q of this.all) {
      if (q.s === Z.DEAD || q.target || Math.hypot(q.x - x, q.z - z) > r) continue;
      const p = q.pack;
      if (p.loud > now && Math.hypot(p.x - x, p.z - z) < 14) continue;
      p.x = x + (this.host.rng.next() - 0.5) * 6; p.z = z + (this.host.rng.next() - 0.5) * 6; p.until = now + 16000; p.loud = now + 16000;
    }
  }

  /** True when this killed it. */
  hurt(q: Zombie, amount: number, by: Combatant | null, now: number) {
    if (q.s === Z.DEAD) return false;
    q.hp -= amount; q.slow = now + 260;
    if (by && !q.target && by.state.alive) { q.target = by; q.seen = now; }
    if (q.hp > 0) return false;
    q.s = Z.DEAD; q.at = now + Z_LIE_MS; q.target = null; q.door = -1;
    return true;
  }
  poseAt(q: Zombie, t: number): ZombiePose {
    t -= Z_LAG_MS;
    for (let i = q.past.length - 1; i > 0; i--) {
      const a = q.past[i - 1], b = q.past[i];
      if (a.t <= t) { const k = Math.min(1, (t - a.t) / Math.max(1, b.t - a.t)); return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * k }; }
    }
    return q.past[0] ?? q;
  }

  /** `dark` while it is as dark as it gets, `day` from sunrise on. */
  tick(now: number, ms: number, dark: boolean, day: boolean, everyone: Combatant[]) {
    const { all } = this, { rng } = this.host;
    if (day && !this.ended) { this.ended = true; for (const q of all) if (q.s !== Z.DEAD) q.hp = -rng.next() * 6000; }
    if (this.ended) for (const q of all) if (q.s !== Z.DEAD && (q.hp += ms) >= 0) { q.s = Z.DEAD; q.at = now + Z_LIE_MS; q.target = null; q.door = -1; }
    const people = everyone.filter((c) => c.state.alive && c.move.mode === MODE.GROUND);
    if (dark && !this.ended && now >= this.nextRise) { this.nextRise = now + 1200; this.spawn(now, people); }
    if (!all.length) return;
    for (let i = all.length - 1; i >= 0; i--) {
      const q = all[i];
      if (q.s === Z.DEAD ? now >= q.at : people.length && !people.some((c) => Math.hypot(c.move.x - q.x, c.move.z - q.z) < LOST)) { all[i] = all[all.length - 1]; all.pop(); }
    }
    const dt = Math.min(ms, 100) / 1000, half = this.ticks++ & 1;
    all.forEach((q, i) => {
      if (q.s === Z.DEAD) return;
      if (q.s === Z.RISE) { if (now < q.at) return; q.s = Z.WALK; }
      if (now >= q.nextThink) { q.nextThink = now + 230 + rng.next() * 40; this.think(q, now, people); }
      this.fight(q, now);
      // Those that only wander move in every second tick.
      if (q.speed > 2) this.move(q, now, dt); else if (q.speed && (i & 1) === half) this.move(q, now, dt * 2);
    });
    this.batter(dt);
  }

  private think(q: Zombie, now: number, people: Combatant[]) {
    const { world, rng } = this.host, eye = q.y + 1.5;
    let best: Combatant | null = null, near = Infinity;
    for (const c of people) {
      const m = c.move, d = Math.hypot(m.x - q.x, m.z - q.z);
      if (m.swim || Math.abs(m.y - q.y) > 9) continue;
      // Whoever stays low is harder to make out.
      const far = SIGHT * (c.state.ride ? 1.2 : m.stance > 1.5 ? 0.35 : m.stance > 0.5 ? 0.6 : 1) + (c === q.target ? 14 : 0);
      if (d >= near || d > far || (d > SMELL && !sees(world, q.x, eye, q.z, m.x, m.y + 0.9, m.z, c.state.ride ? 2.4 : 0.3))) continue;
      best = c; near = d;
    }
    if (best) { q.target = best; q.seen = now; }
    // It keeps after somebody for a while after losing sight of them.
    else if (q.target && (now - q.seen > 5000 || !q.target.state.alive || !people.includes(q.target))) q.target = null;

    const p = q.pack;
    q.door = -1;
    if (q.target) {
      const m = q.target.move;
      q.speed = RUN * q.pace; q.s = q.s === Z.BITE ? Z.BITE : Z.RUN;
      this.route(q, m.x, m.y, m.z);
      // The others of the pack come along.
      if (Math.hypot(p.x - m.x, p.z - m.z) > 10) { p.x = m.x; p.z = m.z; p.until = now + 12000; }
    } else {
      if (now >= p.until || Math.hypot(p.x - q.x, p.z - q.z) > 400) this.roam(p, q, now);
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (d > 7) { q.speed = (p.loud > now ? RUSH : WALK) * q.pace; q.wx = p.x; q.wz = p.z; }
      // Arrived: it shuffles about.
      else if (rng.next() < 0.12) { q.speed = rng.next() < 0.4 ? 0 : WALK * q.pace * 0.8; const a = rng.next() * Math.PI * 2; q.wx = p.x + Math.cos(a) * 6; q.wz = p.z + Math.sin(a) * 6; }
      q.s = Z.WALK;
    }
    // Held up by something for a while: try around it.
    if (q.speed && q.door < 0 && Math.hypot(q.x - q.lx, q.z - q.lz) < q.speed * 0.06) { if (++q.stuck >= 3) { q.stuck = 0; q.turn = (rng.next() < 0.5 ? -1 : 1) * (1.1 + rng.next() * 0.9); q.turnUntil = now + 700 + rng.next() * 1300; } } else q.stuck = 0;
    q.lx = q.x; q.lz = q.z;
  }
  /** Nobody about: mostly on to a house, otherwise anywhere. */
  private roam(p: Pack, q: Zombie, now: number) {
    const { rng, world } = this.host;
    p.until = now + 22000 + rng.next() * 20000;
    if (rng.next() < 0.7) {
      let list = this.doorsNear(q.x, q.z);
      if (!list.length) { const a = rng.next() * Math.PI * 2; for (let i = 0; i < 6 && !list.length; i++) list = this.doorsNear(q.x + Math.cos(a + i * 1.05) * 60, q.z + Math.sin(a + i * 1.05) * 60); }
      if (list.length) { const d = world.map.doors[list[Math.floor(rng.next() * list.length)]]; p.x = d.x; p.z = d.z; return; }
    }
    for (let i = 0; i < 6; i++) {
      const a = rng.next() * Math.PI * 2, r = 20 + rng.next() * 45;
      p.x = q.x + Math.cos(a) * r; p.z = q.z + Math.sin(a) * r;
      if (world.map.height(p.x, p.z) > WATER_LEVEL + 0.3) return;
    }
  }
  /** Straight there when nothing knee-high is in the way, otherwise through the door that is the shortest way round. Windows are no use to them. */
  private route(q: Zombie, x: number, y: number, z: number) {
    const { world } = this.host, d = Math.hypot(x - q.x, z - q.z);
    q.wx = x; q.wz = z;
    if (d < 1 || d > 30 || sees(world, q.x, q.y + 0.6, q.z, x, y + 0.6, z, 0.5)) return;
    let best = -1, cost = Infinity;
    for (const i of this.doorsNear(x, z)) {
      const o = world.map.doors[i], to = Math.hypot(o.x - x, o.z - z), from = Math.hypot(o.x - q.x, o.z - q.z);
      if (to > 14 || Math.min(Math.abs(o.y - q.y), Math.abs(o.y - y)) > 1.6 || from + to >= cost) continue;
      const nx = Math.sin(o.yaw), nz = Math.cos(o.yaw);
      // Only a door that lies between the two leads anywhere.
      if (((q.x - o.x) * nx + (q.z - o.z) * nz) * ((x - o.x) * nx + (z - o.z) * nz) > 0) continue;
      cost = from + to; best = i;
    }
    if (best < 0) return;
    const o = world.map.doors[best], nx = Math.sin(o.yaw), nz = Math.cos(o.yaw), off = (q.x - o.x) * nx + (q.z - o.z) * nz, side = off < 0 ? -1 : 1, along = (q.x - o.x) * nz - (q.z - o.z) * nx;
    if (world.doors[best] === DOOR.SHUT && Math.abs(off) < 2.2 && Math.abs(along) < 1.8) { q.door = best; q.wx = o.x + nx * side * 0.4; q.wz = o.z + nz * side * 0.4; q.s = Z.POUND; return; }
    const lined = Math.abs(along) < o.w * 0.3 && Math.abs(off) < 1.6;
    q.wx = o.x + nx * side * (lined ? -1.3 : 1.1); q.wz = o.z + nz * side * (lined ? -1.3 : 1.1);
  }

  private fight(q: Zombie, now: number) {
    const c = q.target;
    if (q.s === Z.BITE && now >= q.bite - BITE_MS + 800) q.s = Z.RUN;
    if (!c?.state.alive) { if (q.s === Z.BITE) q.s = Z.WALK; return; }
    const m = c.move, d = Math.hypot(m.x - q.x, m.z - q.z), reach = c.state.ride ? 2.5 : 1.35, { world } = this.host;
    const touch = (r: number) => {
      if (d > r || Math.abs(m.y - q.y) > 1.5) return false;
      const was = world.skip; let ok: boolean;
      const box = c.state.ride ? world.movers.find((b) => Math.hypot(b.x - m.x, b.z - m.z) < 2.2) ?? null : null;
      world.skip = box; ok = sees(world, q.x, q.y + 1.1, q.z, m.x, m.y + (m.stance > 1.5 ? 0.3 : 0.9), m.z, 0.3); world.skip = was;
      return ok;
    };
    if (now >= q.bite && touch(reach)) { q.bite = now + BITE_MS; q.bitten = false; q.s = Z.BITE; }
    if (!q.bitten && now >= q.bite - BITE_MS + BITE_AT) { q.bitten = true; if (touch(reach + 0.45)) this.host.bite(c, BITE, q); }
  }
  /** Six at one shut door get it down in about five seconds. */
  private batter(dt: number) {
    const at = new Map<number, number>();
    for (const q of this.all) if (q.door >= 0 && q.s === Z.POUND) at.set(q.door, (at.get(q.door) ?? 0) + 1);
    for (const [i, n] of at) if (n >= Z_BREAK && this.host.world.doors[i] === DOOR.SHUT) this.host.pound(i, n * POUND * dt);
  }

  private move(q: Zombie, now: number, dt: number) {
    const { world } = this.host;
    let dx = q.wx - q.x, dz = q.wz - q.z; const d = Math.hypot(dx, dz);
    let v = q.speed * (now < q.slow ? 0.35 : 1) * (q.s === Z.BITE ? 0.25 : 1);
    if (d > 0.01) {
      dx /= d; dz /= d;
      if (now < q.turnUntil) { const s = Math.sin(q.turn), k = Math.cos(q.turn); [dx, dz] = [dx * k + dz * s, dz * k - dx * s]; }
      q.yaw += wrapAngle(Math.atan2(-dx, -dz) - q.yaw) * Math.min(1, 7 * dt);
    }
    if (d < 0.2 || (q.target && Math.hypot(q.target.move.x - q.x, q.target.move.z - q.z) < 0.85)) v = 0;
    const x0 = q.x, z0 = q.z;
    let x = x0 + dx * Math.min(v * dt, d), z = z0 + dz * Math.min(v * dt, d);
    // They jostle, but do not walk through each other.
    for (const o of this.all) {
      if (o === q || o.s === Z.DEAD) continue;
      const ex = x - o.x, ez = z - o.z; if (Math.abs(ex) > 0.6 || Math.abs(ez) > 0.6) continue;
      const e = Math.hypot(ex, ez); if (e < 0.6 && e > 1e-3) { const k = ((0.6 - e) / e) * 0.35; x += ex * k; z += ez * k; }
    }
    for (let pass = 0; pass < 2; pass++) world.pushCircle(x, z, RADIUS, q.y + STEP_HEIGHT, q.y + 1.55, (nx, nz, push) => { const k = Math.min(push, 0.4); x += nx * k; z += nz * k; });
    const g = world.groundAt(x, z, q.y + STEP_HEIGHT), step = Math.hypot(x - x0, z - z0);
    // Not into deep water, and not up a cliff.
    if (g < WATER_LEVEL - 0.7 || (g > q.y + 0.2 && g - q.y > step * 1.5 && g - q.y > STEP_HEIGHT)) { q.turn = q.turn || 1.6; q.turnUntil = now + 900; return; }
    q.x = x; q.z = z; q.y = g >= q.y ? g : Math.max(g, q.y - 9 * dt);
  }

  /** Remembers where everyone is and packs what one player can meet. */
  mark(now: number) { for (const q of this.all) { q.past.push({ t: now, x: q.x, y: q.y, z: q.z, yaw: q.yaw }); if (q.past.length > 9) q.past.shift(); } }
  view(now: number, from: { x: number; z: number }[]): Uint8Array {
    const list: ZombieSnap[] = this.all.filter((q) => from.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < SEND));
    return packZombies(now, list);
  }
}
