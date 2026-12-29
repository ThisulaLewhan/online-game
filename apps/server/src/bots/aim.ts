/** How good a hand is. Angles in radians, times in milliseconds. */
export interface Hand {
  /** how old what it sees is by the time the hand answers, and how much of that it makes up for by reckoning ahead */
  lag: number; lead: number;
  /** how far off a movement ends: always, and for every radian it goes */
  calm: number; miss: number;
  /** how long its movements and the pauses between them take, 1 for a very good player */
  slow: number;
  /** how much of the recoil it pulls down again at once */
  hold: number;
}
interface Point { x: number; y: number; z: number }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const bell = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.random() * Math.PI * 2);
/** The course of one movement of the hand from 0 to 1: it starts gently and ends gently. */
const course = (k: number) => k * k * k * (10 + k * (6 * k - 15));

/**
 * Aims as a hand does it. It never knows where somebody is now, only where they were a moment ago, and reckons from there. So it follows a
 * steady runner well and shoots past one who turns around. Its view goes along with what moves, and every few tenths of a second a
 * separate movement corrects what is left. The larger that movement is, the further off it may end.
 */
export class Aim {
  private who: unknown = null; private past: (Point & { t: number })[] = [];
  private mx = 0; private my = 0; private from = 0; private till = 0; private done = 0; private next = 0; private gain = 1; private still = 0; private bx = 0; private by = 0;
  /** how far off it believes to be */
  off = Infinity;

  /** How far to turn the view in this tick, to the side and up. `own` is how fast the shooter itself moves, which it needs no eyes for. */
  step(who: unknown, at: Point, eye: Point, own: { vx: number; vz: number }, yaw: number, pitch: number, now: number, dt: number, h: Hand): [number, number] {
    const { past } = this;
    if (who !== this.who || (past.length && now - past.at(-1)!.t > 600)) { this.who = who; past.length = 0; this.till = this.next = 0; this.still = now; }
    past.push({ t: now, x: at.x, y: at.y, z: at.z }); while (past.length > 2 && past[1].t < now - 700) past.shift();
    const a = this.when(now - h.lag), b = this.when(now - h.lag - 90), vx = (a.x - b.x) / 0.09, vy = (a.y - b.y) / 0.09, vz = (a.z - b.z) / 0.09, ahead = (h.lag / 1000) * h.lead;
    const dx = a.x + vx * ahead - eye.x, dy = a.y + vy * ahead - eye.y, dz = a.z + vz * ahead - eye.z, flat = Math.hypot(dx, dz) || 0.01, ex = wrap(Math.atan2(-dx, -dz) - yaw) + this.bx, ey = Math.atan2(dy, flat) - pitch + this.by;
    this.off = Math.hypot(ex * Math.cos(pitch), ey);
    if (Math.hypot(vx, vz) > 1) this.still = now;
    if (now >= this.till && now >= this.next) {
      // Somebody who stands still can be aimed at better the longer they do.
      const calm = h.calm * (0.4 + 0.6 * Math.exp(-(now - this.still) / 900)), size = 0.4 / flat;
      // Nobody sees exactly how far off they are. This part of the error the hand does not know about.
      this.bx = this.bx * 0.4 + bell() * calm * 0.45; this.by = this.by * 0.4 + bell() * calm * 0.35;
      this.mx = ex + bell() * (calm + h.miss * Math.abs(ex)); this.my = ey + bell() * (calm + h.miss * Math.abs(ey)) * 0.7;
      const long = (80 + 60 * Math.log2(1 + this.off / size)) * h.slow; this.from = now; this.till = now + Math.min(520, long); this.done = 0;
      this.next = this.till + (50 + Math.random() * 110) * h.slow; this.gain = 1 + bell() * 0.08 * h.slow;
    }
    // What moves is followed all the time, as well as it can be told how fast that is.
    const rx = vx * this.gain - own.vx, rz = vz * this.gain - own.vz; let side = ((rx * dz - rz * dx) / (flat * flat)) * dt, up = ((vy * flat - (dy * (rx * dx + rz * dz)) / flat) / (flat * flat + dy * dy)) * dt;
    if (this.done < 1) { const k = course(Math.min(1, (now - this.from) / Math.max(1, this.till - this.from))), d = k - this.done; side += this.mx * d; up += this.my * d; this.done = k; }
    return [side, up];
  }
  /** A hit throws the hand off, and it has to start over. */
  jolt(now: number) { this.till = 0; this.next = now + 60; }

  private when(t: number): Point {
    const l = this.past; for (let i = l.length - 1; i > 0; i--) if (l[i - 1].t <= t) { const a = l[i - 1], b = l[i], k = Math.min(1, (t - a.t) / Math.max(1, b.t - a.t)); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }; }
    return l[0];
  }
}
