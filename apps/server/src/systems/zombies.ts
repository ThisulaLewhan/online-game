import {
  DOOR, MAX_HP, MODE, STEP_HEIGHT, WATER_LEVEL, Z, Z_BREAK, Z_HEAR, Z_HP, Z_LAG_MS, Z_LOSE, Z_LIE_MS, Z_RISE_MS, lerp, packZombies, sampleGrid, sees, wrapAngle,
  type Rng, type World, type ZombiePose, type ZombieSnap,
} from "@dropzone/shared";
import { findWay, type Step } from "./way";
import type { Combatant } from "./player";

/** At most this many in a match, and this many around one player, so neither the server nor a phone notices them. */
const MOST = 90, AROUND = 20;
/** Metres: how far out they rise, from where a player counts as near, and beyond which they are forgotten. */
const RISE_FROM = 38, RISE_TO = 95, NEAR = 120, LOST = 170, SEND = 140;
/** Milliseconds between two packs for the same player. */
const PACK_MS = 8000;
const WALK = 1.35, RUSH = 3, RUN = 4.7, RADIUS = 0.32;
/** They notice somebody who stands in plain sight from SIGHT, or a few steps away when crouched or lying. Steps closer than CLOSE give away exactly where somebody is. */
const SIGHT = 36, SIGHT_CROUCHED = 4, SIGHT_LYING = 2, CLOSE = 11;
/** Ways searched for in one tick, and how far ahead they plan one. */
const SEARCHES = 1, AHEAD = 24;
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
  /** the way around whatever is between it and its goal, and the shut door it leads to, or -1 */
  way: Step[] | null; leg: number; goal: Step; to: number; wayUntil: number; nextSearch: number;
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
  /** One of them was killed. */
  fell(z: Zombie): void;
}
/** Whoever stands makes noise when moving. */
const low = (c: Combatant) => !c.state.ride && c.move.stance > 0.5;
const steps = (c: Combatant) => !c.state.ride && !low(c) && Math.hypot(c.move.vx, c.move.vz) > 0.6;

/** The dead of one match. They come in packs out of the forest floor when it is fully dark, and fall down when the sun rises. */
export class Zombies {
  readonly all: Zombie[] = [];
  private id = 0; private nextRise = 0; private lastPack = new Map<Combatant, number>(); private ticks = 0; private ended = false; private nextSteps = 0; private searches = 0;
  /** ways found lately: the others of a pack take the same one */
  private known: { x: number; z: number; goal: Step; way: Step[]; to: number; until: number }[] = [];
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
      id: (this.id = (this.id % 65000) + 1), s: quick ? Z.WALK : Z.RISE, hp: Z_HP, pack, x, y: world.map.height(x, z), z, yaw, at: now + (quick ? 0 : Z_RISE_MS), target: null, seen: 0, wx: x, wz: z, speed: 0, pace: 0.86 + rng.next() * 0.28,
      door: -1, nextThink: now + rng.next() * 250, bite: 0, bitten: true, lx: x, lz: z, stuck: 0, turn: 0, turnUntil: 0, way: null, leg: 0, goal: { x, y: 0, z }, to: -1, wayUntil: 0, nextSearch: 0, slow: 0, past: [],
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
    if (by && !q.target && by.state.alive) {
      if (Math.hypot(by.move.x - q.x, by.move.z - q.z) <= Z_LOSE) { q.target = by; q.seen = now; }
      // Too far off to go for: it only knows where that came from.
      else { q.pack.x = by.move.x; q.pack.z = by.move.z; q.pack.until = q.pack.loud = now + 16000; }
    }
    if (q.hp > 0) return false;
    this.die(q, now);
    return true;
  }
  private die(q: Zombie, now: number) { q.s = Z.DEAD; q.at = now + Z_LIE_MS; q.target = null; q.door = -1; this.host.fell(q); }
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
    if (this.ended) for (const q of all) if (q.s !== Z.DEAD && (q.hp += ms) >= 0) this.die(q, now);
    const people = everyone.filter((c) => c.state.alive && c.move.mode === MODE.GROUND);
    if (dark && !this.ended && now >= this.nextRise) { this.nextRise = now + 1200; this.spawn(now, people); }
    this.searches = SEARCHES;
    if (!all.length) return;
    if (now >= this.nextSteps) { this.nextSteps = now + 500; for (const c of people) if (steps(c)) this.noise(c.move.x, c.move.z, Z_HEAR.step, now); }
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
    const fx = -Math.sin(q.yaw), fz = -Math.cos(q.yaw);
    for (const c of people) {
      const m = c.move, d = Math.hypot(m.x - q.x, m.z - q.z), after = c === q.target;
      if (m.swim || d >= near || d > Z_LOSE || Math.abs(m.y - q.y) > 9) continue;
      // Steps close by are enough, even through a wall. Somebody it is after has to keep low to be lost again.
      if (!(d < CLOSE && (steps(c) || (after && !low(c))))) {
        const ahead = ((m.x - q.x) * fx + (m.z - q.z) * fz) / (d || 1), far = after ? Z_LOSE : c.state.ride ? SIGHT * 1.2 : m.stance > 1.5 ? SIGHT_LYING : low(c) ? SIGHT_CROUCHED : SIGHT;
        // They see what is in front of them, not what is behind their back.
        if (d > far || (!after && d > 1.2 && ahead < (low(c) ? 0.3 : -0.2)) || !sees(world, q.x, eye, q.z, m.x, m.y + (m.stance > 1.5 ? 0.3 : 0.9), m.z, c.state.ride ? 2.4 : 0.3)) continue;
      }
      best = c; near = d;
    }
    if (best) { q.target = best; q.seen = now; }
    else if (q.target) {
      const m = q.target.move, fled = Math.hypot(m.x - q.x, m.z - q.z) > Z_LOSE;
      // Out of its reach it gives up at once. Lost from sight, it keeps looking for a while.
      if (fled || now - q.seen > 6000 || !q.target.state.alive || !people.includes(q.target)) {
        q.target = null; q.way = null; q.speed = 0; q.wx = q.x; q.wz = q.z;
        if (fled && !this.all.some((o) => o.pack === q.pack && o.target)) { q.pack.x = q.x; q.pack.z = q.z; q.pack.until = now + 5000; q.pack.loud = 0; }
      }
    }

    const p = q.pack;
    q.door = -1;
    if (q.target) {
      const m = q.target.move;
      q.speed = RUN * q.pace; q.s = q.s === Z.BITE ? Z.BITE : Z.RUN;
      this.head(q, m.x, m.y, m.z, now, q.target);
      // The others of the pack come along.
      if (Math.hypot(p.x - m.x, p.z - m.z) > 10) { p.x = m.x; p.z = m.z; p.until = now + 12000; }
    } else {
      if (now >= p.until || Math.hypot(p.x - q.x, p.z - q.z) > 400) this.roam(p, q, now);
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (d > 7) { q.speed = (p.loud > now ? RUSH : WALK) * q.pace; this.head(q, p.x, q.y, p.z, now, null); }
      // Arrived: it shuffles about.
      else if (rng.next() < 0.12) { q.way = null; q.speed = rng.next() < 0.4 ? 0 : WALK * q.pace * 0.8; const a = rng.next() * Math.PI * 2; q.wx = p.x + Math.cos(a) * 6; q.wz = p.z + Math.sin(a) * 6; }
      q.s = Z.WALK;
    }
    // Held up by something for a while: try around it.
    if (q.speed && q.door < 0 && Math.hypot(q.x - q.lx, q.z - q.lz) < q.speed * 0.06) { if (++q.stuck >= 4) { q.stuck = 0; q.way = null; q.turn = (rng.next() < 0.5 ? -1 : 1) * (1.1 + rng.next() * 0.9); q.turnUntil = now + 700 + rng.next() * 1300; } } else q.stuck = 0;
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
  /** Whether it can walk straight there: nothing knee-high in the way of either shoulder. */
  private open(q: Zombie, x: number, y: number, z: number, slack: number) {
    const { world } = this.host, dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz) || 1, ox = (dz / d) * 0.28, oz = (-dx / d) * 0.28;
    return sees(world, q.x + ox, q.y + 0.6, q.z + oz, x + ox, y + 0.6, z + oz, slack) && sees(world, q.x - ox, q.y + 0.6, q.z - oz, x - ox, y + 0.6, z - oz, slack);
  }
  /** Walks on to a goal: straight when that is open, otherwise along a way around, through open doors, or to a shut one to knock on. Windows are no use to them. */
  private head(q: Zombie, x: number, y: number, z: number, now: number, target: Combatant | null) {
    const { world, rng } = this.host, d = Math.hypot(x - q.x, z - q.z), slack = target?.state.ride ? 2.6 : 0.5;
    q.wx = x; q.wz = z;
    if (q.way && (now > q.wayUntil || Math.hypot(q.goal.x - x, q.goal.z - z) > (q.to >= 0 ? 4 : 2.5) || (q.to >= 0 && world.doors[q.to] !== DOOR.SHUT))) q.way = null;
    // Those with nobody in sight only plan once they are held up.
    if (!q.way && (target ? d < 1 || this.open(q, d > AHEAD ? q.x + ((x - q.x) / d) * AHEAD : x, d > AHEAD ? q.y : y, d > AHEAD ? q.z + ((z - q.z) / d) * AHEAD : z, slack) : q.stuck < 2)) return;
    if (!q.way && now >= q.nextSearch) this.plan(q, x, y, z, d, now, target);
    if (!q.way) return;
    if (q.to >= 0) {
      const o = world.map.doors[q.to], nx = Math.sin(o.yaw), nz = Math.cos(o.yaw), off = (q.x - o.x) * nx + (q.z - o.z) * nz, side = off < 0 ? -1 : 1, along = (q.x - o.x) * nz - (q.z - o.z) * nx;
      if (Math.abs(off) < 2.2 && Math.abs(along) < 1.8 && Math.abs(o.y - q.y) < 1.2) { q.door = q.to; q.wx = o.x + nx * side * 0.4; q.wz = o.z + nz * side * 0.4; if (target) q.s = Z.POUND; return; }
    }
    // On to the furthest part of the way that is open from here.
    for (let k = Math.min(q.way.length - 1, q.leg + 5); k > q.leg; k--) if (this.open(q, q.way[k].x, q.way[k].y, q.way[k].z, 0.1)) { q.leg = k; break; }
    const n = q.way[q.leg]; q.wx = n.x; q.wz = n.z;
    if (Math.hypot(n.x - q.x, n.z - q.z) < 0.5) {
      if (q.leg < q.way.length - 1) q.leg++;
      // At the end of it, and still not there: it looks for a way in from another side.
      else { q.way = null; q.nextSearch = 0; if (d > 2.5 && target) { const a = Math.atan2(q.x - x, q.z - z) + (q.id & 1 ? 1 : -1) * (0.7 + rng.next()), r = Math.max(4, d); this.plan(q, x + Math.sin(a) * r, y, z + Math.cos(a) * r, r, now, null); q.goal = { x, y, z }; } }
    }
  }
  private plan(q: Zombie, x: number, y: number, z: number, d: number, now: number, target: Combatant | null) {
    const { world } = this.host, goal = { x, y, z };
    this.known = this.known.filter((k) => k.until > now);
    const take = (way: Step[], to: number) => { q.way = way; q.leg = 0; q.goal = goal; q.to = to; q.wayUntil = now + 9000; q.nextSearch = now + 1000; };
    const same = this.known.find((k) => Math.hypot(k.x - q.x, k.z - q.z) < 3 && Math.hypot(k.goal.x - x, k.goal.z - z) < 1.5 && Math.abs(k.goal.y - y) < 1.3 && this.open(q, k.way[0].x, k.way[0].y, k.way[0].z, 0.1));
    if (same) { take(same.way, same.to); return; }
    if (this.searches <= 0) return;
    this.searches--;
    const found = (way: Step[], to: number) => { take(way, to); this.known.push({ x: q.x, z: q.z, goal, way, to, until: now + 2500 }); };
    const clip = d > AHEAD ? AHEAD / d : 1, end = { x: q.x + (x - q.x) * clip, y: clip < 1 ? q.y : y, z: q.z + (z - q.z) * clip }, exact = !!target && clip === 1;
    const direct = findWay(world, q, end, exact ? (target.state.ride ? 2.8 : 0.8) : 3, exact);
    if (direct.there) { found(direct.way, -1); return; }
    // Shut in: the doors between here and there, the handiest first. Only one with the goal on its other side leads anywhere.
    if (target && d < 30) {
      const list = this.doorsNear(x, z).map((i) => ({ i, o: world.map.doors[i] })).filter(({ i, o }) => world.doors[i] === DOOR.SHUT && Math.hypot(o.x - x, o.z - z) < 14 && Math.abs(o.y - y) < 1.6)
        .map(({ i, o }) => ({ i, o, cost: Math.hypot(o.x - x, o.z - z) + 0.5 * Math.hypot(o.x - q.x, o.z - q.z) })).sort((a, b) => a.cost - b.cost).slice(0, 2);
      for (const { i, o } of list) {
        const nx = Math.sin(o.yaw), nz = Math.cos(o.yaw), side = (x - o.x) * nx + (z - o.z) * nz < 0 ? 1 : -1, r = findWay(world, q, { x: o.x + nx * side * 1.1, y: o.y, z: o.z + nz * side * 1.1 }, 0.8, true);
        if (r.there) { found(r.way, i); return; }
      }
    }
    if (direct.way.length) found(direct.way, -1);
    q.nextSearch = now + 2500;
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
