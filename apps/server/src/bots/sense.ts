import { BTN, STEP_HEIGHT, type World } from "@dropzone/shared";
import type { Combatant } from "../systems/player";
import type { Spot } from "./nav";

/** One guess of where somebody could be by now. */
export interface Guess extends Spot { vx: number; vz: number; until: number }

/** Guesses per person, and how fast somebody who hides is thought to move. */
const GUESSES = 26, SNEAK = [1.4, 4.2];
/** So long after the last sign of them somebody is forgotten, whatever happens. */
const FORGET_MS = 70000;

/**
 * What one side knows about one opponent. While they are in sight that is a point. Once they are gone it is a cloud of guesses which spreads
 * the way a person could have gone, and loses every guess in a place that somebody of the side looks at and finds empty. What is left are the
 * places they can be hiding in: nobody has to be told to look behind the wall.
 */
export class Track {
  x = 0; y = 0; z = 0; vx = 0; vz = 0;
  /** the last sign of them, the last time they were seen, and how far off the place may be */
  t = 0; seen = -Infinity; off = 0;
  guesses: Guess[] = [];
  /** the guesses were made; how often they were made anew further out */
  private cast = false; private rounds = 0; over = false;

  constructor(readonly who: Combatant) {}

  /** In plain sight. */
  sight(now: number) { const m = this.who.move; Object.assign(this, { x: m.x, y: m.y, z: m.z, vx: m.vx, vz: m.vz, t: now, seen: now, off: 0 }); this.renew(); }
  /** A shot, a step or a bullet told roughly where they are. */
  sign(at: Spot, off: number, now: number) {
    if (now - this.seen < 900 || (now - this.t < 900 && this.off <= off)) return;
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * off;
    Object.assign(this, { x: at.x + Math.cos(a) * d, y: at.y, z: at.z + Math.sin(a) * d, vx: 0, vz: 0, t: now, off }); this.renew();
  }
  private renew() { this.guesses.length = 0; this.cast = this.over = false; this.rounds = 0; }

  /** Whether somebody can stand there, coming from height `y`, and how high that is. */
  private foot(w: World, x: number, z: number, y: number) {
    const g = w.groundAt(x, z, y + STEP_HEIGHT, 0.12);
    return Math.hypot(x, z) < w.map.radius - 1 && y - g < 2.2 && w.clear(x, z, 0.3, g + STEP_HEIGHT + 0.01, g + 1.2) ? g : null;
  }
  private put(w: World, x: number, z: number, y: number, now: number) { const g = this.foot(w, x, z, y); if (g !== null) this.guesses.push({ x, y: g, z, vx: 0, vz: 0, until: now }); }

  /** Moves the guesses on by `dt` seconds. */
  drift(w: World, now: number, dt: number) {
    if (now - this.t > FORGET_MS) { this.over = true; return; }
    if (now - this.t < 250) return;
    if (!this.cast) {
      this.cast = true;
      for (let i = 0; i < GUESSES; i++) { const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * this.off; this.put(w, this.x + Math.cos(a) * d, this.z + Math.sin(a) * d, this.y + (this.off > 6 ? 1 : 0), now); }
    } else if (!this.guesses.length) {
      // Every one of them was wrong, so they got further than anybody thought.
      if (++this.rounds > 5) { this.over = true; return; }
      const far = Math.min(34, 6 + this.off + ((now - this.t) / 1000) * 1.3);
      for (let i = 0; i < GUESSES; i++) { const a = Math.random() * Math.PI * 2, d = far * (0.35 + 0.65 * Math.sqrt(Math.random())); this.put(w, this.x + Math.cos(a) * d, this.z + Math.sin(a) * d, this.y + 1.2, now); }
      return;
    }
    const age = (now - this.t) / 1000;
    for (const g of this.guesses) {
      if (now >= g.until) {
        // Some stay where they are, some keep running the way they went, and the longer it takes the more of them have settled somewhere.
        g.until = now + 600 + Math.random() * 1800;
        const run = Math.hypot(this.vx, this.vz), v = SNEAK[0] + Math.random() * (SNEAK[1] - SNEAK[0]), a = age < 3 && run > 1 && Math.random() < 0.6 ? Math.atan2(this.vz, this.vx) + (Math.random() - 0.5) * 1.2 : Math.random() * Math.PI * 2;
        if (Math.random() < 0.3 + Math.min(0.5, age / 25)) g.vx = g.vz = 0; else { g.vx = Math.cos(a) * v; g.vz = Math.sin(a) * v; }
      }
      if (!g.vx && !g.vz) continue;
      const x = g.x + g.vx * dt, z = g.z + g.vz * dt, y = this.foot(w, x, z, g.y);
      if (y === null) { g.vx = g.vz = 0; g.until = now + Math.random() * 500; } else { g.x = x; g.y = y; g.z = z; }
    }
  }
  rule(out: (g: Guess) => boolean) { this.guesses = this.guesses.filter((g) => !out(g)); }

  /** The place worth looking at next: likely, near, and not already looked after by somebody else. */
  next(from: Spot, taken: readonly Spot[]): Guess | null {
    let best: Guess | null = null, top = -Infinity;
    for (const g of this.guesses) {
      let n = 0; for (const o of this.guesses) if (Math.abs(o.x - g.x) + Math.abs(o.z - g.z) < 5) n++;
      const d = Math.hypot(g.x - from.x, g.z - from.z) + Math.abs(g.y - from.y) * 2, s = (n / (d + 9)) * (taken.some((t) => Math.hypot(t.x - g.x, t.z - g.z) < 7) ? 0.35 : 1);
      if (s > top) { top = s; best = g; }
    }
    return best;
  }
  /** The middle of what is known. */
  get at(): Spot {
    const n = this.guesses.length; if (!n) return this;
    const o = { x: 0, y: 0, z: 0 }; for (const g of this.guesses) { o.x += g.x / n; o.y += g.y / n; o.z += g.z / n; } return o;
  }
  /** How far apart the guesses are, in metres. */
  get wide() { const a = this.at, n = this.guesses.length; return n ? this.guesses.reduce((s, g) => s + Math.hypot(g.x - a.x, g.z - a.z), 0) / n : this.off; }
}

/**
 * How a person is moving at the moment, read from nothing but what everybody near them can see and hear. The values run from 0 to 1 and
 * follow with a delay of a few seconds, so that one crouch behind a wall is not taken for a plan.
 */
export class Manner {
  /** stays low; stays in one place; lies in grass or a bush; takes aim */
  low = 0; still = 0; hid = 0; aim = 0;
  /** where they stood when they came to rest */
  x = 0; z = 0;
  /** the way they came on foot, a step or two apart. It starts anew where nobody could simply walk after them. */
  readonly trail: Spot[] = [];
  read(c: Combatant, w: World, ms: number) {
    const m = c.move, k = Math.min(1, ms / 1800), v = Math.hypot(m.vx, m.vz), to = (a: number, b: number) => a + (b - a) * k;
    this.low = to(this.low, m.stance > 0.5 ? 1 : 0); this.still = to(this.still, v < 0.5 ? 1 : 0);
    this.hid = to(this.hid, m.stance > 0.5 && w.hidden(m, m.stance) ? 1 : 0); this.aim = to(this.aim, c.buttons & BTN.AIM ? 1 : 0);
    if (Math.hypot(m.x - this.x, m.z - this.z) > 3) { this.x = m.x; this.z = m.z; }
    const t = this.trail, l = t[t.length - 1]; if (c.state.ride || m.swim || m.climb) { t.length = 0; return; }
    if (!m.grounded || (l && Math.hypot(m.x - l.x, m.z - l.z) < 1.3)) return;
    if (l && (Math.hypot(m.x - l.x, m.z - l.z) > 4 || m.y - l.y > 1 || l.y - m.y > 2.2)) t.length = 0;
    t.push({ x: m.x, y: m.y, z: m.z }); if (t.length > 260) t.splice(0, 60);
  }
  /** How much it looks like somebody who does not want to be noticed. */
  sly(c: Combatant, now: number) {
    // Shooting gives them away, and whoever is shot at has other worries than being quiet.
    const loud = Math.max(0, 1 - (now - Math.max(c.shotAt, c.hurtAt)) / 6000);
    return Math.max(0, Math.min(1, this.low * 0.75 + this.hid * 0.35 + this.aim * this.still * 0.15) - loud);
  }
}
