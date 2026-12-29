import {
  behind, DOOR, MAX_HP, MODE, STEP_HEIGHT, WATER_LEVEL, Z, Z_BREAK, Z_GIVEN_MS, Z_HEAR, Z_NOTICE, Z_KIND_HP, ZK, SPIT_FAR, SPIT_R, SCREAM_AT, SCREAM_MS, Z_LAG_MS, Z_LOSE, Z_LIE_MS, Z_RISE_MS, lerp, packZombies, sees, stepNoise, wrapAngle,
  sizeOfKind, smoked, type Rng, type World, type ZombiePose, type ZombieSnap,
} from "@dropzone/shared";
import { findWay, type Step } from "./way";
import type { Combatant } from "./player";

/** At most this many in a match on a map of each size, and this many around one player, so neither the server nor a phone notices them. */
const MOST = { S: 70, L: 130, XL: 170, A: 170 }, AROUND = 28;
/** Metres: how far out they rise, from where a player counts as near, beyond which they are forgotten, and how far apart they rise. */
const RISE_FROM = 45, RISE_TO = 118, NEAR = 120, LOST = 170, SEND = 140, APART = 26;
/** Milliseconds between two of them for the same player, while it fills up and once most are there. */
const FILL_MS = 450, REFILL_MS = 2500;
/** Those within so many metres join in when one of them has found somebody, and at most so many. */
const JOIN = 25, JOINERS = 4;
const WALK = 1.2, RUSH = 2.65, RUN = 4.1, RADIUS = 0.32;
/** They notice somebody who stands in plain sight from SIGHT. Somebody low is only noticed close by and in front of them, FRONT being how narrow that is (0.5 is 60 degrees to either side), so anybody can sneak up from the side or from behind. Steps closer than CLOSE give away exactly where somebody is. */
const SIGHT = 36, SIGHT_IDLE = 20, SIGHT_CROUCHED = Z_NOTICE.crouched, SIGHT_LYING = Z_NOTICE.lying, FRONT = 0.5, CLOSE = 11;
/** One that is after somebody knows where they are for so long after it saw them last. Then it only goes to that place, and gives up after LOST_FOR, or much sooner when they are in smoke. */
const KNOWS = 400, LOST_FOR = 12000, FOG_FOR = 800;
/** Lying or crouched in grass or a bush somebody is only noticed from this close, but one that saw them drop into it from within TRACK metres keeps its eyes on them. Smoke hides everybody who is not within TOUCH. */
const COVER_LYING = Z_NOTICE.grassLying, COVER_CROUCHED = Z_NOTICE.grassCrouched, TRACK = 12, TOUCH = 1.6;
/** A shot gives away where somebody is for so long, however low they are and whatever they lie in. So many of those within Z_LOSE go straight for them, and SHOT_MOST more come running. */
const GIVEN_MS = Z_GIVEN_MS, SHOT_JOIN = 8, SHOT_MOST = 14;
/** A stone turns this many away from whom they are after, for so long, unless they are closer to them than LED_NEAR. The same one falls for it again only after FOOLED. */
const LED_MOST = 4, LED_MS = 5000, LED_NEAR = 4, FOOLED = 12000;
/** Ways searched for in one tick, and how far ahead they plan one. */
const SEARCHES = 1, AHEAD = 24;
const BITE_MS = 1300, BITE_AT = 420, BITE = 10 * (MAX_HP / 100);
/** Up high in the open for so long, on a roof or a tower, and those within SMELL metres know where somebody is, seen or not. */
const SMELL_MS = 45000, SMELL = 70, SMELLERS = 6;
/** Metres a second up a wall, and how long one that was shot down stays down. */
const CLIMB = 0.95, STUNNED = 3000;
/** The same for a climber, and how much faster it runs. */
const SCALE = 2.3, SWIFT = 1.12;
/** How many of a hundred are of each kind: hollow, screamer, sleeper, climber, spitter. */
const SHARE = [58, 7, 13, 11, 11];
/** A sleeper hears steps from this share of the distance the others do. */
const DEAF = 0.3;
/** A spitter: from how close it would rather bite, how long it gathers, how often it can, and what a hit costs. */
export const SPIT_NEAR = 4, GATHER = 650, SPIT_MS = 3400;
const SPIT = 13 * (MAX_HP / 100);
/** How far a scream carries, how many come, and how long until the next. */
const SCREAM_R = 75, SCREAM_MOST = 11, SCREAM_GAP = 22000;
/** Damage one of them does to a door in a second, once there are enough. */
const POUND = 4;

/** Where one of them is going, until when, and until when it does so because of a noise. */
interface Pack { x: number; z: number; until: number; loud: number }
export interface Zombie extends ZombiePose {
  id: number; k: number; s: number; hp: number; pack: Pack;
  /** when it can spit or scream again, and until when it is busy with that; `did` once the spit has left or the scream was heard */
  next: number; act: number; did: boolean;
  /** when it is done rising, or lying */
  at: number;
  target: Combatant | null; seen: number;
  /** where it saw them last */
  sx: number; sy: number; sz: number;
  /** it has reached that place and looks around */
  there: boolean;
  /** a shot has it running until then */
  hot: number;
  /** a stone keeps it from whom it was after until then, who that was, and when it falls for one again */
  led: number; from: Combatant | null; wise: number;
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
  /** when it was called by another one, which it does not pass on */
  called: number;
  /** somebody has it by the neck until then */
  held: number;
  /** the wall it is about to go up or on: the foot of it, and the place at the top */
  wall: { x: number; y: number; z: number; tx: number; ty: number; tz: number; px: number; pz: number; until: number } | null; nextWall: number;
  /** zombie waves: the window it still has to get through or -1, how fast it is, and until when it is in a rage */
  pen: number; rush: number; fury: number;
  /** what the browsers were last told, to judge shots by */
  past: { t: number; x: number; y: number; z: number; yaw: number }[];
}

export interface Cloud { x: number; y: number; z: number; r: number }
export interface ZombieHost {
  world: World; rng: Rng;
  /** The smoke there is right now. */
  clouds?(): Cloud[];
  bite(c: Combatant, amount: number, z: Zombie): void;
  /** Wears a door down; false once it is broken. */
  pound(door: number, amount: number): void;
  /** One of them spits at a place. It lands after `ms`. */
  spit(q: Zombie, x: number, y: number, z: number, ms: number): void;
  /** One of them was killed. */
  fell(z: Zombie): void;
  /** Zombie waves: they always know where everybody is, and this leads them there. */
  hunt?: Hunt;
}
export interface Hunt {
  think(q: Zombie, now: number, people: Combatant[]): void;
  climb(q: Zombie, now: number, dt: number): void;
  scream(q: Zombie, now: number): void;
  /** how much harder than usual this one bites */
  bite(q: Zombie): number;
}
const low = (c: Combatant) => !c.state.ride && c.move.stance > 0.5;
const steps = (c: Combatant) => (c.state.ride ? 0 : stepNoise(c.move));

/** The dead of one match. They rise one by one all over the land when it is fully dark, wander alone, hunt together, and fall down when the sun rises. */
export class Zombies {
  readonly all: Zombie[] = [];
  private id = 0; private nextRise = 0; private nextFor = new Map<Combatant, number>(); private ticks = 0; private ended = false; private nextSteps = 0; private searches = 0;
  /** who is up high in the open, and for how many milliseconds they have been */
  private high = new Map<Combatant, { open: boolean; ms: number }>(); private nextSmell = 0;
  /** ways found lately: others close by take the same one */
  private known: { x: number; z: number; goal: Step; way: Step[]; to: number; until: number }[] = [];
  private doors = new Map<string, number[]>(); private clouds: Cloud[] = [];
  /** who fired, and until when that gives them away */
  private given = new Map<Combatant, number>();

  constructor(private host: ZombieHost) {
    host.world.map.doors.forEach((d, i) => { const k = this.cell(d.x, d.z), l = this.doors.get(k); if (l) l.push(i); else this.doors.set(k, [i]); });
  }
  private cell(x: number, z: number) { return `${Math.floor(x / 24)},${Math.floor(z / 24)}`; }
  private doorsNear(x: number, z: number) { const out: number[] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(this.doors.get(this.cell(x + i * 24, z + j * 24)) ?? [])); return out; }

  /** Open ground of any kind: dry, flat enough and free. */
  private grave(x: number, z: number) {
    const { world } = this.host, h = world.map.height(x, z);
    if (h < WATER_LEVEL + 0.8 || Math.hypot(x, z) > world.map.radius - 5) return false;
    return Math.abs(world.map.height(x + 1, z) - h) < 0.8 && Math.abs(world.map.height(x, z + 1) - h) < 0.8 && world.clear(x, z, 0.45, h + 0.1, h + 1.8) && world.groundAt(x, z, h + 4) < h + 0.1;
  }

  /** Lets one climb out of the ground here. */
  rise(x: number, z: number, now: number, pack: Pack = { x, z, until: now + 8000, loud: 0 }, quick = false, k: number = ZK.HOLLOW): Zombie {
    const { rng, world } = this.host, yaw = rng.next() * Math.PI * 2;
    const q: Zombie = {
      id: (this.id = (this.id % 65000) + 1), k, next: 0, act: 0, did: true, s: quick ? Z.WALK : Z.RISE, hp: Z_KIND_HP[k], pack, x, y: world.map.height(x, z), z, yaw, at: now + (quick ? 0 : Z_RISE_MS), target: null, seen: 0, sx: x, sy: world.map.height(x, z), sz: z, there: false, hot: 0, led: 0, from: null, wise: 0, wx: x, wz: z, speed: 0, pace: 0.86 + rng.next() * 0.28,
      door: -1, nextThink: now + rng.next() * 250, bite: 0, bitten: true, lx: x, lz: z, stuck: 0, turn: 0, turnUntil: 0, way: null, leg: 0, goal: { x, y: 0, z }, to: -1, wayUntil: 0, nextSearch: 0, slow: 0, called: -1e9, held: 0, wall: null, nextWall: 0, pen: -1, rush: 0, fury: 0, past: [],
    };
    this.all.push(q);
    return q;
  }

  private kind() { let r = this.host.rng.next() * 100; return Math.max(0, SHARE.findIndex((n) => (r -= n) < 0)); }
  /** A sleeper lies in a room more often than outside. Null when there is no good place for it around somebody. */
  private bed(c: Combatant): { x: number; y: number; z: number } | null {
    const { rng, world } = this.host, m = c.move, list = world.map.lootSpots.filter((s) => { const d = Math.hypot(s.x - m.x, s.z - m.z); return d >= RISE_FROM - 15 && d <= RISE_TO; });
    for (let i = 0; i < 12; i++) {
      const s = list[Math.floor(rng.next() * list.length)]; if (!s) return null;
      const a = rng.next() * Math.PI * 2, x = s.x + Math.cos(a) * 0.8, z = s.z + Math.sin(a) * 0.8;
      if (Math.abs(world.groundAt(x, z, s.y + 0.4) - s.y) < 0.15 && world.clear(x, z, 0.4, s.y + 0.15, s.y + 1.7)) return { x, y: s.y, z };
    }
    return null;
  }
  /** Wakes one that sleeps, for somebody it heard or for nobody. It needs a moment to get up. */
  wake(q: Zombie, by: Combatant | null, now: number) {
    if (q.s !== Z.SLEEP) return;
    q.s = Z.WALK; q.held = now + 900; q.pack.x = q.x; q.pack.z = q.z; q.pack.until = now + 6000;
    if (by) { q.target = by; q.seen = now + 900; q.called = now; }
  }

  /** One at a time around everybody, well apart from each other, and out of sight unless it is far off. */
  private spawn(now: number, people: Combatant[]) {
    const { rng, world } = this.host, alive = this.all.filter((q) => q.s !== Z.DEAD);
    const near = (c: Combatant) => alive.filter((q) => Math.hypot(q.x - c.move.x, q.z - c.move.z) < NEAR).length;
    // Whoever has the fewest around them comes first, in case there are not enough for all.
    for (const { c, n } of people.map((c) => ({ c, n: near(c) })).sort((a, b) => a.n - b.n)) {
      if (this.all.length >= MOST[world.map.size]) return;
      if (n >= AROUND || now < (this.nextFor.get(c) ?? 0)) continue;
      const kind = this.kind(), bed = kind === ZK.SLEEPER && rng.next() < 0.7 ? this.bed(c) : null;
      if (bed && !alive.some((q) => Math.hypot(q.x - bed.x, q.z - bed.z) < 26) && !people.some(({ move: m }) => Math.hypot(m.x - bed.x, m.z - bed.z) < 75 && sees(world, bed.x, bed.y + 0.5, bed.z, m.x, m.y + 1.5, m.z))) {
        const q = this.rise(bed.x, bed.z, now, undefined, true, kind); q.y = bed.y; q.s = Z.SLEEP; alive.push(q); this.nextFor.set(c, now + FILL_MS); continue;
      }
      for (let i = 0; i < 12; i++) {
        const a = rng.next() * Math.PI * 2, d = Math.sqrt(RISE_FROM ** 2 + rng.next() * (RISE_TO ** 2 - RISE_FROM ** 2)), x = c.move.x + Math.cos(a) * d, z = c.move.z + Math.sin(a) * d;
        if (alive.some((q) => Math.hypot(q.x - x, q.z - z) < APART) || !this.grave(x, z)) continue;
        const y = world.map.height(x, z) + 1;
        if (people.some(({ move: m }) => { const l = Math.hypot(m.x - x, m.z - z); return l < RISE_FROM - 5 || (l < 75 && sees(world, x, y, z, m.x, m.y + 1.5, m.z)); })) continue;
        const q = this.rise(x, z, now, undefined, kind === ZK.SLEEPER, kind); if (kind === ZK.SLEEPER) q.s = Z.SLEEP;
        alive.push(q);
        this.nextFor.set(c, now + (n < AROUND * 0.6 || this.loud(c, now) ? FILL_MS : REFILL_MS));
        break;
      }
    }
  }

  private loud(c: Combatant, now: number) { return (this.given.get(c) ?? 0) > now; }
  /** Low and quiet enough to be missed. */
  private low(c: Combatant, now: number) { return low(c) && !this.loud(c, now); }
  /** Low in tall grass or a bush. */
  private covered(c: Combatant, now: number) { return this.low(c, now) && this.host.world.hidden(c.move, 2); }
  /** Somebody fired. Everything close by knows where, and those further off come running. */
  shot(c: Combatant, now: number) {
    if (this.ended || this.host.hunt) return;
    // Once in a while is enough for a gun that fires ten times a second.
    if ((this.given.get(c) ?? 0) > now + GIVEN_MS - 250) return;
    this.given.set(c, now + GIVEN_MS);
    const m = c.move, far = (q: Zombie) => Math.hypot(q.x - m.x, q.z - m.z);
    if (!c.state.ride && !m.swim) {
      const list = this.all.filter((q) => (q.s === Z.WALK || q.s === Z.RUN) && now >= q.led && now >= q.held && (!q.target || q.target === c) && far(q) <= Z_LOSE && Math.abs(m.y - q.y) < 16 && !this.fogged(q, c)).sort((a, b) => Number(b.target === c) - Number(a.target === c) || far(a) - far(b));
      list.forEach((q, i) => { if (q.target === c || i < SHOT_JOIN) { q.target = c; q.seen = q.called = now; } });
    }
    this.noise(m.x, m.z, Z_HEAR.shot, now, SHOT_MOST);
    for (const q of this.all) if (!q.target && q.pack.loud > now && now >= q.led && Math.hypot(q.pack.x - m.x, q.pack.z - m.z) < 14) q.hot = now + GIVEN_MS;
  }

  /** Something loud: the `most` nearest who hear it come to look, unless they already have somebody in sight. The others stay where they are, so the land never empties. */
  noise(x: number, z: number, r: number, now: number, most = 10, ms = 16000) {
    if (this.ended || this.host.hunt) return;
    const list: { q: Zombie; d: number }[] = [];
    for (const q of this.all) { const d = Math.hypot(q.x - x, q.z - z); if (q.s === Z.SLEEP) { if (d <= r * DEAF && ms > 5000) this.wake(q, null, now); } else if (q.s !== Z.DEAD && d <= r) list.push({ q, d }); }
    list.sort((a, b) => a.d - b.d);
    for (const { q } of list.slice(0, most)) {
      if (q.target || now < q.led) continue;
      const p = q.pack;
      if (p.loud > now && Math.hypot(p.x - x, p.z - z) < 14) { p.until = p.loud = Math.max(p.loud, now + Math.min(ms, 3000)); continue; }
      p.x = x + (this.host.rng.next() - 0.5) * 6; p.z = z + (this.host.rng.next() - 0.5) * 6; p.until = p.loud = now + ms;
    }
  }

  /** A stone landed: some of those that are after somebody and hear it go there instead. */
  lure(x: number, z: number, r: number, now: number) {
    if (this.ended || this.host.hunt) return;
    const far = (q: Zombie) => Math.hypot(q.x - x, q.z - z);
    const list = this.all.filter((q) => q.target && now >= q.wise && far(q) <= r && (q.s === Z.WALK || q.s === Z.RUN || q.s === Z.POUND || q.s === Z.BITE) && Math.hypot(q.target.move.x - q.x, q.target.move.z - q.z) > LED_NEAR).sort((a, b) => far(a) - far(b));
    for (const q of list.slice(0, LED_MOST)) {
      q.from = q.target; q.target = null; q.way = null; q.wall = null; q.door = -1; q.s = Z.WALK; q.led = now + LED_MS; q.wise = now + FOOLED; q.nextThink = now;
      q.pack.x = x + (this.host.rng.next() - 0.5) * 5; q.pack.z = z + (this.host.rng.next() - 0.5) * 5; q.pack.until = q.pack.loud = now + LED_MS + 3000;
    }
  }
  /** Whether somebody stands in smoke. */
  inSmoke(c: Combatant) { const m = c.move; return this.clouds.some((o) => Math.hypot(o.x - m.x, o.y - m.y - 0.9, o.z - m.z) < o.r * 0.85); }
  /** Whether smoke keeps this one from noticing somebody. */
  fogged(q: Zombie, c: Combatant) { const m = c.move; return this.clouds.length > 0 && Math.hypot(m.x - q.x, m.z - q.z) > TOUCH && smoked(this.clouds, q.x, q.y + 1.5, q.z, m.x, m.y + 0.9, m.z); }
  /** What the dead know of somebody: 0 nothing, 1 some search for them, 2 one is on to them. */
  after(c: Combatant, now: number): number {
    let most = 0;
    for (const q of this.all) {
      if (q.s === Z.DEAD) continue;
      if (q.target === c) { if (now - q.seen < 900 || q.s === Z.CLIMB || q.s === Z.SPIT || q.s === Z.SCREAM) return 2; most = 1; } else if (q.from === c && now < q.led) most = 1;
    }
    return most;
  }

  /** True when this killed it. */
  hurt(q: Zombie, amount: number, by: Combatant | null, now: number) {
    if (q.s === Z.DEAD) return false;
    q.hp -= amount; q.slow = now + 260; q.led = 0; this.wake(q, by, now);
    // Off the wall it falls, and lies stunned for a moment.
    if (q.s === Z.CLIMB && q.pen < 0) { q.s = Z.RUN; q.wall = null; q.speed = 0; q.slow = now + 900; q.nextWall = now + STUNNED; }
    if (by && !q.target && by.state.alive) {
      if (Math.hypot(by.move.x - q.x, by.move.z - q.z) <= Z_LOSE) { q.target = by; q.seen = now; }
      // Too far off to go for: it only knows where that came from.
      else { q.pack.x = by.move.x; q.pack.z = by.move.z; q.pack.until = q.pack.loud = now + 16000; }
    }
    if (q.hp > 0) return false;
    this.die(q, now);
    return true;
  }
  /** The one somebody could kill from behind right now: it has noticed nobody. */
  prey(id: number, m: { x: number; y: number; z: number }, slack: number) {
    const q = this.all.find((o) => o.id === id);
    return q && ((q.s === Z.WALK && !q.target) || q.s === Z.SLEEP) && behind(q, m, slack) ? q : null;
  }
  /** It lies on the ground below it from then on, also when it was up on a wall. */
  private die(q: Zombie, now: number) { q.y = Math.min(q.y, this.host.world.groundAt(q.x, q.z, q.y)); q.s = Z.DEAD; q.at = now + Z_LIE_MS; q.target = null; q.door = -1; this.host.fell(q); }
  poseAt(q: Zombie, t: number): ZombiePose { return { ...this.placeAt(q, t), k: q.k, s: q.s }; }
  private placeAt(q: Zombie, t: number): ZombiePose {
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
    if (dark && !this.ended && now >= this.nextRise) { this.nextRise = now + 150; this.spawn(now, people); }
    this.searches = SEARCHES; this.clouds = this.host.clouds?.() ?? [];
    if (!all.length) return;
    if (now >= this.nextSteps) { this.nextSteps = now + 500; for (const c of people) { const r = steps(c); if (r && !this.inSmoke(c)) this.noise(c.move.x, c.move.z, r, now); } }
    if (now >= this.nextSmell && !this.host.hunt) { this.nextSmell = now + 1000; this.sniff(now, people); }
    for (let i = all.length - 1; i >= 0; i--) {
      const q = all[i];
      if (q.s === Z.DEAD ? now >= q.at : people.length && !people.some((c) => Math.hypot(c.move.x - q.x, c.move.z - q.z) < LOST)) { all[i] = all[all.length - 1]; all.pop(); }
    }
    const { world } = this.host, dt = Math.min(ms, 100) / 1000, half = this.ticks++ & 1;
    all.forEach((q, i) => {
      if (q.s === Z.DEAD) return;
      if (q.s === Z.RISE) { if (now < q.at) return; q.s = Z.WALK; }
      if (now < q.held) { q.speed = 0; return; }
      if (q.s === Z.SLEEP) {
        // Steps wake it from much closer than the others, and so does treading on it.
        if (now >= q.nextThink) { q.nextThink = now + 250; for (const c of people) { const m = c.move, d = Math.hypot(m.x - q.x, m.z - q.z); if (Math.abs(m.y - q.y) < 2.2 && (d < 0.7 || d < steps(c) * DEAF)) { this.wake(q, c, now); break; } } }
        return;
      }
      if (q.s === Z.SPIT || q.s === Z.SCREAM) { this.perform(q, now); return; }
      if (q.s === Z.CLIMB) { if (q.pen >= 0) this.host.hunt!.climb(q, now, dt); else this.climb(q, now, dt); return; }
      if (now >= q.nextThink) { q.nextThink = now + 230 + rng.next() * 40; if (this.host.hunt) this.host.hunt.think(q, now, people); else this.think(q, now, people); }
      this.fight(q, now);
      // Those that only wander move in every second tick.
      if (q.speed > 2) this.move(q, now, dt); else if ((q.speed || q.y > world.map.height(q.x, q.z) + 0.05) && (i & 1) === half) this.move(q, now, dt * 2);
    });
    this.batter(dt);
  }

  /** Gathers and spits, or screams for the others. Whoever kills it in time stops either. */
  private perform(q: Zombie, now: number) {
    const c = q.target, { rng } = this.host; q.speed = 0;
    if (!c?.state.alive) { q.s = Z.WALK; return; }
    const m = c.move, d = Math.hypot(m.x - q.x, m.z - q.z), scream = q.s === Z.SCREAM;
    q.yaw += wrapAngle(Math.atan2(-(m.x - q.x), -(m.z - q.z)) - q.yaw) * 0.25;
    if (!q.did && now >= q.act - (scream ? SCREAM_MS - SCREAM_AT : 350)) {
      q.did = true;
      if (scream && this.host.hunt) this.host.hunt.scream(q, now);
      else if (scream) {
        const near = this.all.filter((o) => o !== q && !o.target && (o.s === Z.WALK || o.s === Z.SLEEP) && Math.hypot(o.x - q.x, o.z - q.z) < (o.s === Z.SLEEP ? 25 : SCREAM_R)).sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z));
        for (const o of near.slice(0, SCREAM_MOST)) { this.wake(o, null, now); o.called = now; o.pack.x = m.x + (rng.next() - 0.5) * 8; o.pack.z = m.z + (rng.next() - 0.5) * 8; o.pack.until = o.pack.loud = now + 14000; }
      } else {
        // A little ahead of somebody who runs, so standing still or running straight on are both bad ideas.
        const ms = 380 + d * 42, lead = (ms / 1000) * 0.55;
        this.host.spit(q, m.x + m.vx * lead, m.y, m.z + m.vz * lead, ms);
      }
    }
    if (now >= q.act) { q.s = Z.RUN; q.nextThink = now; }
  }
  /** Damage and size of what a spitter spits. */
  static readonly SPIT = { dmg: SPIT, r: SPIT_R };

  /** Up in the open, on a roof or a tower: well above the ground, and with nothing around that keeps the wind out. */
  private upHigh(c: Combatant) {
    const m = c.move, { world } = this.host;
    if (c.state.ride || m.climb || m.swim || m.y - world.map.height(m.x, m.z) < 2.2) return false;
    if (world.raycast(m.x, m.y + 1, m.z, 0, 1, 0, 12, false) >= 12) return true;
    let free = 0; for (let i = 0; i < 8; i++) if (world.raycast(m.x, m.y + 1.45, m.z, Math.sin(i * 0.785), 0, Math.cos(i * 0.785), 6, false) >= 6) free++;
    return free >= 5;
  }
  /** Counts how long everybody has been up high. Whoever stays too long is smelled, however still they lie. */
  private sniff(now: number, people: Combatant[]) {
    for (const c of this.high.keys()) if (!people.includes(c)) this.high.delete(c);
    for (const c of people) {
      const h = this.high.get(c) ?? { open: false, ms: 0 }; h.open = this.upHigh(c); h.ms = h.open ? Math.min(h.ms + 1000, SMELL_MS + 10000) : Math.max(0, h.ms - 2000); this.high.set(c, h);
      if (!this.smelled(c)) continue;
      const on = this.all.filter((q) => q.target === c && q.s !== Z.DEAD).length;
      const more = this.all.filter((q) => q.s === Z.WALK && !q.target && now >= q.held && now >= q.led).map((q) => ({ q, d: Math.hypot(q.x - c.move.x, q.z - c.move.z) })).filter((o) => o.d < SMELL).sort((a, b) => a.d - b.d + (Number(b.q.k === ZK.CLIMBER) - Number(a.q.k === ZK.CLIMBER)) * 45);
      for (const { q } of more.slice(0, Math.max(0, SMELLERS - on))) { q.target = c; q.seen = q.called = now; }
    }
  }
  private smelled(c: Combatant) { const h = this.high.get(c); return !!h && h.open && h.ms >= SMELL_MS && !this.inSmoke(c); }

  /** The nearest place where somebody up high can be reached over the edge: out from them until the floor ends. */
  private edge(q: Zombie, c: Combatant, now: number) {
    const { world } = this.host, m = c.move, to = Math.atan2(q.z - m.z, q.x - m.x) + ((q.id % 5) - 2) * 0.3;
    for (const turn of [0, 0.5, -0.5, 1.1, -1.1, 1.9, -1.9, 3.1]) {
      const dx = Math.cos(to + turn), dz = Math.sin(to + turn); let top = world.groundAt(m.x, m.z, m.y + 0.3);
      for (let r = 0.3; r < 16; r += 0.3) {
        const x = m.x + dx * r, z = m.z + dz * r, g = world.groundAt(x, z, top + 0.6);
        if (g > top - 1.6) { top = g; if (g < world.map.height(x, z) + 0.6) break; continue; }
        const fx = m.x + dx * (r + 0.35), fz = m.z + dz * (r + 0.35), foot = world.groundAt(fx, fz, top - 0.3);
        if (top - foot < 1.6 || foot < WATER_LEVEL - 0.3) break;
        // Over the edge to the first place with room to stand.
        for (let k = r - 0.4; k > Math.max(-0.1, r - 2.4); k -= 0.2) {
          const tx = m.x + dx * k, tz = m.z + dz * k, ty = world.groundAt(tx, tz, top + 0.6);
          if (Math.abs(ty - top) < 0.7 && world.clear(tx, tz, 0.26, ty + STEP_HEIGHT, ty + 1.5)) return { x: fx, y: foot, z: fz, tx, ty, tz, px: m.x, pz: m.z, until: now + 9000 };
        }
        break;
      }
    }
    return null;
  }
  /** Hand over hand up the wall, then over the edge. */
  private climb(q: Zombie, now: number, dt: number) {
    const w = q.wall, c = q.target;
    if (!w || !c?.state.alive) { q.s = Z.WALK; q.wall = null; q.speed = 0; return; }
    q.yaw += wrapAngle(Math.atan2(-(w.tx - w.x), -(w.tz - w.z)) - q.yaw) * Math.min(1, 8 * dt);
    if (q.y < w.ty) { q.y = Math.min(w.ty, q.y + (q.k === ZK.CLIMBER ? SCALE : CLIMB) * dt); q.x += (w.x - q.x) * Math.min(1, 5 * dt); q.z += (w.z - q.z) * Math.min(1, 5 * dt); return; }
    const d = Math.hypot(w.tx - q.x, w.tz - q.z), k = Math.min(1, (1.8 * dt) / (d || 1));
    q.x += (w.tx - q.x) * k; q.z += (w.tz - q.z) * k;
    if (d < 0.08) { q.s = Z.RUN; q.wall = null; q.y = w.ty; q.nextThink = now; if (!this.inSmoke(c)) q.seen = now; }
  }
  /** Goes for the foot of a wall below somebody up high, and starts to climb there. False when it can walk to them, or there is no wall to climb. */
  private scale(q: Zombie, c: Combatant, now: number) {
    const m = c.move;
    if (!this.high.get(c)?.open || m.y - q.y < 1.6) { q.wall = null; return false; }
    if (now < q.nextWall) return !!q.wall || now < q.slow;
    if (!q.wall || now > q.wall.until || Math.hypot(q.wall.px - m.x, q.wall.pz - m.z) > 3.5) { q.wall = this.edge(q, c, now); if (!q.wall) { q.nextWall = now + 2000; return false; } }
    const w = q.wall;
    if (Math.hypot(w.x - q.x, w.z - q.z) < 0.9 && Math.abs(w.y - q.y) < 1) { q.s = Z.CLIMB; q.way = null; q.speed = 0; return true; }
    q.speed = RUN * q.pace * (q.k === ZK.CLIMBER ? SWIFT : 1); q.s = Z.RUN; this.head(q, w.x, w.y, w.z, now, c);
    return true;
  }

  private think(q: Zombie, now: number, people: Combatant[]) {
    const { world, rng } = this.host, eye = q.y + 1.5;
    let best: Combatant | null = null, near = Infinity;
    const fx = -Math.sin(q.yaw), fz = -Math.cos(q.yaw);
    for (const c of people) {
      const m = c.move, d = Math.hypot(m.x - q.x, m.z - q.z), after = c === q.target, fresh = after && now - q.seen < 1000, nose = after && this.smelled(c);
      if (m.swim || d >= near || (!nose && (d > Z_LOSE || Math.abs(m.y - q.y) > 16))) continue;
      if ((now < q.led && d > LED_NEAR) || this.fogged(q, c)) continue;
      // Steps close by are enough, even through a wall. Somebody it is after has to keep low to be lost again.
      if (!nose && !(d < CLOSE && (d < steps(c) || (after && !this.low(c, now))))) {
        const ahead = ((m.x - q.x) * fx + (m.z - q.z) * fz) / (d || 1), down = this.low(c, now), far = down && d > (m.stance > 1.5 ? COVER_LYING : COVER_CROUCHED) && !(fresh && d < TRACK) && this.covered(c, now) ? 0 : fresh ? Z_LOSE : c.state.ride ? SIGHT * 1.2 : down ? (m.stance > 1.5 ? SIGHT_LYING : SIGHT_CROUCHED) : after || q.pack.loud > now ? SIGHT : SIGHT_IDLE;
        // They see what is in front of them, not what is behind their back.
        if (d > far || (!fresh && (down ? ahead < FRONT : d > 1.2 && ahead < -0.2)) || !sees(world, q.x, eye, q.z, m.x, m.y + (m.stance > 1.5 ? 0.3 : 0.9), m.z, c.state.ride ? 2.4 : 0.3)) continue;
      }
      best = c; near = d;
    }
    if (best) {
      if (q.target !== best) { if (q.k !== ZK.SCREAMER) this.call(q, best, now); }
      q.target = best; q.seen = now;
    }
    else if (q.target) {
      const m = q.target.move, fled = Math.hypot(m.x - q.x, m.z - q.z) > Z_LOSE && !this.smelled(q.target);
      // Out of its reach it gives up at once. Lost from sight, it looks where they were for a few seconds.
      if (fled || now - q.seen > (this.inSmoke(q.target) ? FOG_FOR : LOST_FOR) || !q.target.state.alive || !people.includes(q.target)) {
        q.target = null; q.way = null; q.speed = 0; q.wall = null; q.wx = q.x; q.wz = q.z;
        // It stands there for a moment, then goes its own way again.
        q.pack.x = q.x; q.pack.z = q.z; q.pack.until = now + 2000 + rng.next() * 3000; q.pack.loud = 0;
      }
    }

    const p = q.pack;
    q.door = -1;
    if (q.target) {
      const m = q.target.move, seen = q.seen === now, d = Math.hypot(m.x - q.x, m.z - q.z);
      if (now - q.seen < KNOWS) {
        q.there = false;
        // Whoever drops into the grass before its eyes is somewhere there, but not exactly where it looks.
        const blur = !seen && this.covered(q.target, now) ? 2.5 + rng.next() * 1.5 : 0, a = rng.next() * Math.PI * 2;
        q.sx = m.x + Math.cos(a) * blur; q.sy = m.y; q.sz = m.z + Math.sin(a) * blur;
      } else {
        if (d < steps(q.target) && !this.inSmoke(q.target)) { q.sx = m.x; q.sy = m.y; q.sz = m.z; q.there = false; }
        q.wall = null;
        if (!q.there && Math.hypot(q.sx - q.x, q.sz - q.z) > 1.2) { q.s = Z.RUN; q.speed = RUN * q.pace * (q.k === ZK.CLIMBER ? SWIFT : 1); this.head(q, q.sx, q.sy, q.sz, now, q.target); }
        else {
          // There it looks around, a few steps this way and that.
          q.s = Z.WALK; q.way = null; q.there = true;
          if (rng.next() < 0.3) { const a = rng.next() * Math.PI * 2, r = 1 + rng.next() * 4; q.wx = q.sx + Math.cos(a) * r; q.wz = q.sz + Math.sin(a) * r; q.speed = rng.next() < 0.35 ? 0.02 : WALK * q.pace; }
        }
        this.unstick(q, now); return;
      }
      if (q.k === ZK.SCREAMER && seen && now >= q.next) { q.next = now + SCREAM_GAP; q.act = now + SCREAM_MS; q.did = false; q.s = Z.SCREAM; q.speed = 0; q.way = null; return; }
      if (q.k === ZK.SPITTER && d < SPIT_FAR && d > SPIT_NEAR && q.s !== Z.BITE && sees(world, q.x, eye, q.z, m.x, m.y + (m.stance > 1.5 ? 0.3 : 0.9), m.z, q.target.state.ride ? 2.4 : 0.3)) {
        // It stays where it is and waits for the next one, unless somebody comes too close.
        if (now >= q.next) { q.next = now + SPIT_MS; q.act = now + GATHER + 350; q.did = false; q.s = Z.SPIT; } else q.s = Z.RUN;
        q.speed = d > 13 ? WALK : 0; q.wx = m.x; q.wz = m.z; q.way = null; q.lx = q.x; q.lz = q.z; return;
      }
      if (this.scale(q, q.target, now)) { q.lx = q.x; q.lz = q.z; return; }
      q.speed = RUN * q.pace * (q.k === ZK.CLIMBER ? SWIFT : 1); q.s = q.s === Z.BITE ? Z.BITE : Z.RUN;
      this.head(q, m.x, m.y, m.z, now, q.target);
    } else {
      if (now >= p.until || Math.hypot(p.x - q.x, p.z - q.z) > 400) this.roam(p, q, now);
      const loud = p.loud > now;
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (d > (loud ? 7 : 1.5)) { q.speed = (now < q.led || (loud && now < q.hot) ? RUN : loud ? RUSH : WALK) * q.pace; this.head(q, p.x, q.y, p.z, now, null); }
      // Alone at the end of its way it stands for a while and looks around.
      else if (!loud) { q.way = null; if (q.speed > 0.1) { p.until = now + 2500 + rng.next() * 7000; q.speed = 0; } if (rng.next() < 0.07) { const a = q.yaw + (rng.next() - 0.5) * 3; q.wx = q.x - Math.sin(a) * 3; q.wz = q.z - Math.cos(a) * 3; q.speed = 0.02; } }
      // Where the noise was it shuffles about.
      else if (rng.next() < 0.12) { q.way = null; q.speed = rng.next() < 0.4 ? 0 : WALK * q.pace * 0.8; const a = rng.next() * Math.PI * 2; q.wx = p.x + Math.cos(a) * 6; q.wz = p.z + Math.sin(a) * 6; }
      q.s = Z.WALK;
    }
    this.unstick(q, now);
  }
  /** Held up by something for a while: try around it. */
  private unstick(q: Zombie, now: number) {
    const { rng } = this.host;
    if (q.speed > 0.1 && q.door < 0 && Math.hypot(q.x - q.lx, q.z - q.lz) < q.speed * 0.06) { if (++q.stuck >= 4) { q.stuck = 0; q.way = null; q.turn = (rng.next() < 0.5 ? -1 : 1) * (1.1 + rng.next() * 0.9); q.turnUntil = now + 700 + rng.next() * 1300; } } else q.stuck = 0;
    q.lx = q.x; q.lz = q.z;
  }
  /** It has found somebody by itself: a few close by come along. Those do not call others in turn, or the whole land would come. */
  private call(q: Zombie, c: Combatant, now: number) {
    if (now - q.called < 15000) return;
    q.called = now;
    const near = this.all.filter((o) => o !== q && o.s === Z.WALK && !o.target && Math.hypot(o.x - q.x, o.z - q.z) < JOIN).sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z));
    for (const o of near.slice(0, JOINERS)) { o.called = now; o.pack.x = c.move.x; o.pack.z = c.move.z; o.pack.until = o.pack.loud = now + 10000; }
  }
  /** Nobody about: on to somewhere else on its own, rather away from the others, now and then to a house. */
  private roam(p: Pack, q: Zombie, now: number) {
    const { rng, world } = this.host;
    p.until = now + 40000; p.loud = 0; p.x = q.x; p.z = q.z;
    if (rng.next() < 0.15) {
      const list = this.doorsNear(q.x, q.z);
      if (list.length) { const d = world.map.doors[list[Math.floor(rng.next() * list.length)]]; p.x = d.x; p.z = d.z; return; }
    }
    let best = -1;
    for (let i = 0; i < 5; i++) {
      const a = rng.next() * Math.PI * 2, r = 12 + rng.next() * 26, x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r, h = world.map.height(x, z);
      if (h < WATER_LEVEL + 0.3 || Math.hypot(x, z) > world.map.radius - 5 || !world.clear(x, z, 0.4, h + 0.3, h + 1.6)) continue;
      let room = 40; for (const o of this.all) if (o !== q && o.s !== Z.DEAD) room = Math.min(room, Math.hypot(o.x - x, o.z - z), Math.hypot(o.pack.x - x, o.pack.z - z));
      if (room > best) { best = room; p.x = x; p.z = z; }
    }
  }
  /** Whether it can walk straight there: nothing knee-high in the way of either shoulder. */
  open(q: Zombie, x: number, y: number, z: number, slack: number) {
    const { world } = this.host, dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz) || 1, ox = (dz / d) * 0.28, oz = (-dx / d) * 0.28;
    return sees(world, q.x + ox, q.y + 0.6, q.z + oz, x + ox, y + 0.6, z + oz, slack) && sees(world, q.x - ox, q.y + 0.6, q.z - oz, x - ox, y + 0.6, z - oz, slack);
  }
  /** Walks on to a goal: straight when that is open, otherwise along a way around, through open doors, or to a shut one to knock on. Windows are no use to them. */
  private head(q: Zombie, x: number, y: number, z: number, now: number, target: Combatant | null) {
    const { world, rng } = this.host, d = Math.hypot(x - q.x, z - q.z), slack = target?.state.ride ? 2.6 : 0.5;
    q.wx = x; q.wz = z;
    if (q.way && (now > q.wayUntil || Math.hypot(q.goal.x - x, q.goal.z - z) > (q.to >= 0 ? 4 : 2.5) || (q.to >= 0 && world.doors[q.to] !== DOOR.SHUT))) q.way = null;
    // Those that only wander plan once they are held up, those after somebody or a noise as soon as something is in the way.
    if (!q.way && (target || q.pack.loud > now ? d < 1 || this.open(q, d > AHEAD ? q.x + ((x - q.x) / d) * AHEAD : x, d > AHEAD ? q.y : y, d > AHEAD ? q.z + ((z - q.z) / d) * AHEAD : z, slack) : q.stuck < 2)) return;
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
    if (!this.host.hunt && now - q.seen > 1000) return;
    const m = c.move, d = Math.hypot(m.x - q.x, m.z - q.z), reach = (c.state.ride ? 2.5 : 1.35) * sizeOfKind(q.k), { world } = this.host;
    const touch = (r: number) => {
      if (d > r || Math.abs(m.y - q.y) > 1.5) return false;
      const was = world.skip; let ok: boolean;
      const box = c.state.ride ? world.movers.find((b) => Math.hypot(b.x - m.x, b.z - m.z) < 2.2) ?? null : null;
      world.skip = box; ok = sees(world, q.x, q.y + 1.1, q.z, m.x, m.y + (m.stance > 1.5 ? 0.3 : 0.9), m.z, 0.3); world.skip = was;
      return ok;
    };
    if (now >= q.bite && touch(reach)) { q.bite = now + BITE_MS; q.bitten = false; q.s = Z.BITE; }
    if (!q.bitten && now >= q.bite - BITE_MS + BITE_AT) { q.bitten = true; if (touch(reach + 0.45)) this.host.bite(c, BITE * (this.host.hunt?.bite(q) ?? 1), q); }
  }
  /** Six at one shut door get it down in about five seconds. */
  private batter(dt: number) {
    const at = new Map<number, number>();
    for (const q of this.all) if (q.door >= 0 && q.s === Z.POUND) at.set(q.door, (at.get(q.door) ?? 0) + 1);
    // Whoever finds no room at the door pushes from behind.
    for (const [i, n] of at) if (n > 2 && n < Z_BREAK) { const d = this.host.world.map.doors[i]; at.set(i, n + this.all.filter((q) => q.s === Z.RUN && q.target && Math.hypot(q.x - d.x, q.z - d.z) < 5 && Math.abs(q.y - d.y) < 1.5).length); }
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
    if (d < 0.2 || (q.target && Math.abs(q.target.move.y - q.y) < 1.5 && Math.hypot(q.target.move.x - q.x, q.target.move.z - q.z) < 0.85 * sizeOfKind(q.k))) v = 0;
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
