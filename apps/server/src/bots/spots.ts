import { STEP_HEIGHT, WATER_LEVEL, sees, type World } from "@dropzone/shared";
import { veiled } from "./leaves";
import type { Spot } from "./nav";

/** A place to stand in during a fight or to wait in. */
export interface Place extends Spot {
  /** how low somebody has to be there: 0 standing, 1 crouched, 2 lying */
  low: number;
  /** solid cover, or only out of sight in grass */
  cover: boolean; hid: boolean;
  /** a step to the side from which there is a line to the opponent, if standing up does not give one */
  peek: Spot | null;
  score: number;
}
/** What matters to somebody at the moment. None of it is a decision: the best place follows from all of it together. */
export interface Mood {
  /** from 0, wants to be left alone, to 1, wants the fight */
  press: number;
  /** how badly they need a moment without being shot at: wounds, an empty magazine */
  need: number;
  /** how much not being noticed is worth */
  sly: number;
  /** how tired they are of the place they are in */
  itch: number;
  /** metres the gun in hand is best at */
  range: number;
  /** nobody shoots better than this at judging: how far off the judgement is */
  blur: number;
  /** someone to stay with, and how near and how far */
  by: { x: number; z: number; from: number; to: number } | null;
  /** team mates and where they are off to */
  mates: readonly Spot[];
  /** whether a place is out of the question, for example outside the zone */
  bad(x: number, z: number): boolean;
}

/** An opponent, and how high their eyes are above their feet if somebody can tell. */
export interface Threat extends Spot { eye?: number; /** metres they may be to either side of it */ off?: number }

const EYE = 1.6, LOW = 0.95, FLAT = 0.45;

/** Weighs places around somebody, and returns the best one. `threats` are the opponents that count, the most important one first. */
export function choose(w: World, me: Spot & { stance: number }, threats: readonly Threat[], mood: Mood): Place | null {
  const main = threats[0]; if (!main) return null;
  const list: [number, number][] = [[me.x, me.z]], base = mood.by ?? me, away = Math.atan2(me.z - main.z, me.x - main.x);
  // From somebody far away there is time to run further for it.
  const wide = !mood.by && mood.need > 0.4 && Math.hypot(me.x - main.x, me.z - main.z) > 45, max = mood.by ? mood.by.to : 5 + 8 * mood.need + 7 * mood.press + (wide ? 14 : 0), min = mood.by ? mood.by.from : 1.5;
  for (let i = 0; i < (wide ? 22 : 12); i++) {
    // To the sides and back when in need, anywhere when bold.
    const a = mood.by || i % 3 === 0 ? Math.random() * Math.PI * 2 : away + (mood.press > 0.6 && mood.need < 0.4 ? Math.PI : 0) + (Math.random() - 0.5) * 3.4, d = min + Math.random() * (max - min);
    list.push([base.x + Math.cos(a) * d, base.z + Math.sin(a) * d]);
  }
  if (mood.sly > 0.2 || mood.need > 0.3 || mood.press < 0.45) {
    const near = w.hides(base.x, base.z, max).filter(([x, z]) => Math.hypot(x - base.x, z - base.z) >= min);
    for (let i = 0; i < 6 && near.length; i++) { const [x, z] = near.splice(Math.floor(Math.random() * near.length), 1)[0]; list.push([x, z]); }
  }
  let best: Place | null = null;
  list.forEach(([x, z], i) => {
    if (i && mood.bad(x, z)) return;
    const y = i ? w.groundAt(x, z, me.y + 1.1, 0.12) : me.y;
    if (i && (Math.abs(y - me.y) > 2.5 || y < WATER_LEVEL + 0.1 || !w.clear(x, z, 0.36, y + STEP_HEIGHT + 0.01, y + 1.6))) return;
    let safe = 0, line = 0, low = 0, cover = true, leaf = 0, peek: Spot | null = null;
    const hid = w.hidden({ x, z }, 1) ? 1 : w.hidden({ x, z }, 2) ? 2 : 0;
    for (const t of threats) {
      const high = t.eye ?? EYE, ty = t.y + high, thick = veiled(w, t.x, ty, t.z, x, y + 1.3, z), away2 = Math.hypot(t.x - x, t.z - z) || 1, sx = -(t.z - z) / away2, sz = (t.x - x) / away2, off = t.off ?? 0,
        // Cover is as wide as a body, and has to hold wherever they really are.
        shows = (h: number) => sees(w, t.x, ty, t.z, x, y + h, z, 0.4) || sees(w, t.x + sx * off, ty, t.z + sz * off, x + sx * 0.26, y + h, z + sz * 0.26, 0.4) || sees(w, t.x - sx * off, ty, t.z - sz * off, x - sx * 0.26, y + h, z - sz * 0.26, 0.4),
        body = shows(LOW), head = sees(w, t.x, ty, t.z, x, y + EYE, z, 0.4), first = t === main;
      // How much of them there is to shoot at: whoever hides behind something as well is best taken from another side.
      const view = (ax: number, az: number) => (sees(w, ax, y + EYE, az, t.x, t.y + high * 0.6, t.z, 0.4) ? 1 : 0.35);
      if (first && head && !thick) line = view(x, z);
      if (!body) { safe += 1; if (head) low = Math.max(low, 1); }
      else if (!shows(FLAT)) { safe += 0.8; low = 2; }
      else { cover = false; if (thick) leaf++; }
      if (first && !body && !head) {
        // Behind something taller than a person: is there a corner to look around?
        const dx = t.x - x, dz = t.z - z, l = Math.hypot(dx, dz) || 1;
        for (const s of Math.random() < 0.5 ? [1, -1] : [-1, 1]) {
          const px = x - (dz / l) * s * 1.2, pz = z + (dx / l) * s * 1.2;
          if (w.clear(px, pz, 0.36, y + STEP_HEIGHT + 0.01, y + 1.6) && Math.abs(w.groundAt(px, pz, y + STEP_HEIGHT, 0.12) - y) < 0.4 && sees(w, t.x, ty, t.z, px, y + EYE, pz, 0.4)) { peek = { x: px, y, z: pz }; line = view(px, pz); break; }
        }
      }
    }
    safe /= threats.length;
    const d = Math.hypot(x - main.x, z - main.z), go = Math.hypot(x - me.x, z - me.z), { press, need, sly, by } = mood;
    // Grass stops no bullets. It is worth something only to those who are not being looked at.
    if (!cover && hid) { low = hid; safe = Math.max(safe, d > 9 ? 0.35 + 0.45 * sly : 0.1); }
    // The same goes for leaves in between, only that nobody has to lie down behind them.
    const wood = !cover && leaf === threats.length; if (wood) { low = 0; safe = Math.max(safe, 0.5 + 0.3 * sly); }
    let s = safe * (0.45 + 1.7 * need + 0.8 * (1 - press) + 0.6 * sly);
    if (line) s += line * (1 - need) * (0.5 + 0.9 * press) * (cover && (low || peek) ? 1.35 : 1);
    if (hid || wood) s += sly * 0.8;
    s -= (Math.abs(d - mood.range) / (mood.range + 8)) * (0.25 + 0.6 * press) * (1 - need) * (by ? 0.3 : 1);
    s += need * Math.min(d, 40) * 0.012 - go * (0.03 + 0.03 * need);
    if (by) { const o = Math.hypot(x - by.x, z - by.z); s -= Math.max(0, o - by.to) * 0.12 + Math.max(0, by.from - o) * 0.4; }
    s += Math.max(-2, Math.min(3, y - main.y)) * 0.06;
    for (const q of mood.mates) {
      const o = Math.hypot(q.x - x, q.z - z); if (o < 3.5) s -= 0.55;
      // Shooting at the same person from two sides leaves them no cover.
      const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(q.z - main.z, q.x - main.x) - Math.atan2(z - main.z, x - main.x)), Math.cos(Math.atan2(q.z - main.z, q.x - main.x) - Math.atan2(z - main.z, x - main.x))));
      s += Math.min(1.4, turn) * 0.16 * press;
    }
    s += (Math.random() - 0.5) * mood.blur + (Math.hypot(x - me.x, z - me.z) < 2.5 ? 0.12 - mood.itch : 0);
    if (!best || s > best.score) best = { x, y, z, low, cover, hid: !cover && (!!hid || wood), peek, score: s };
  });
  return best;
}
