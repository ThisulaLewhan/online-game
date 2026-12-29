import { expect, it } from "vitest";
import { BTN, MODE, getWorld, newMoveState, sees } from "@dropzone/shared";
import { Nav } from "../src/bots/nav";
import { Manner, Track } from "../src/bots/sense";
import { choose, type Mood } from "../src/bots/spots";

const w = getWorld("depot", "A"), nav = new Nav(w); await nav.build(() => false);
const spot = (i: number) => ({ x: nav.x[i], y: nav.y[i], z: nav.z[i] }), any = () => spot(Math.floor(Math.random() * nav.x.length));
const man = (p: { x: number; y: number; z: number }) => { const move = newMoveState(p.x, p.y, p.z); move.mode = MODE.GROUND; return { move, state: { alive: true }, buttons: 0, shotAt: -1e9, hurtAt: -1e9 } as any; };
const calm: Mood = { press: 0.5, need: 0, sly: 0, itch: 0, range: 17, blur: 0, by: null, mates: [], bad: () => false };

it("whoever is out of sight is looked for where they can be, and not where somebody looked already", () => {
  const p = w.map.spawns![0], who = man(p), t = new Track(who); t.sight(1000);
  expect(t.at).toMatchObject({ x: p.x, z: p.z }); expect(t.guesses).toHaveLength(0);
  let now = 1000; const go = (s: number) => { for (let i = 0; i < s * 5; i++) t.drift(nav.w, (now += 200), 0.2); };
  go(1); const early = t.wide; go(8);
  expect(t.guesses.length).toBeGreaterThan(15); expect(t.wide).toBeGreaterThan(early);
  // Nobody is thought to be inside a wall.
  for (const g of t.guesses) expect(nav.w.clear(g.x, g.z, 0.2, g.y + 0.5, g.y + 1.1)).toBe(true);
  // One half was looked at: the next place to look is in the other half.
  t.rule((g) => g.x > p.x); const next = t.next(p, []); if (t.guesses.length) expect(next!.x).toBeLessThanOrEqual(p.x);
  // All of it was empty: they are further away than thought, and in the end forgotten.
  t.rule(() => true); expect(t.next(p, [])).toBeNull(); go(0.4); expect(t.guesses.length).toBeGreaterThan(0);
  go(80); expect(t.over).toBe(true);
});

it("a shot tells the place only roughly, and does not replace what was just seen", () => {
  const who = man({ x: 0, y: 0, z: 0 }), t = new Track(who); t.sight(5000); t.sign({ x: 30, y: 0, z: 0 }, 5, 5500); expect(t.x).toBe(0);
  t.sign({ x: 30, y: 0, z: 0 }, 5, 8000); expect(Math.hypot(t.x - 30, t.z)).toBeLessThanOrEqual(5); expect(t.seen).toBe(5000);
});

it("the wounded take cover, and the healthy keep a line to their opponent", () => {
  let safe = 0, open = 0, lines = 0, n = 0;
  for (let k = 0; k < 4000 && n < 60; k++) {
    const a = any(), b = any(), d = Math.hypot(a.x - b.x, a.z - b.z); if (d < 12 || d > 24 || Math.abs(a.y - b.y) > 0.5 || !sees(w, a.x, a.y + 1.6, a.z, b.x, b.y + 1, b.z)) continue;
    n++; const me = { ...a, stance: 0 }, hides = (q: { x: number; y: number; z: number } | null) => !!q && !sees(w, b.x, b.y + 1.6, b.z, q.x, q.y + 0.95, q.z, 0.4);
    const hurt = choose(w, me, [b], { ...calm, press: 0.2, need: 0.8 }), bold = choose(w, me, [b], { ...calm, press: 1 });
    if (hides(hurt)) safe++; if (hides(bold)) open++;
    const q = bold!.peek ?? bold!; if (sees(w, b.x, b.y + 1.6, b.z, q.x, q.y + 1.6, q.z, 0.4)) lines++;
  }
  expect(n).toBe(60); expect(safe).toBeGreaterThan(38); expect(lines).toBeGreaterThan(45); expect(safe).toBeGreaterThan(open);
});

it("a person who creeps is told from one who runs or shoots", () => {
  const p = w.map.spawns![0], c = man(p), m = new Manner(); let now = 1e6; const go = (s: number) => { for (let i = 0; i < s * 30; i++) m.read(c, w, (now += 33, 33)); };
  c.move.vx = 6; go(5); expect(m.sly(c, now)).toBeLessThan(0.1);
  c.move.vx = 2; c.move.stance = 1; go(0.4); expect(m.sly(c, now)).toBeLessThan(0.4); go(5); expect(m.sly(c, now)).toBeGreaterThan(0.6); expect(m.still).toBeLessThan(0.2);
  c.move.vx = 0; c.buttons = BTN.AIM; go(5); expect(m.still).toBeGreaterThan(0.8);
  c.shotAt = now; expect(m.sly(c, now)).toBe(0);
});
