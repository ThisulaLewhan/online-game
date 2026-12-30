import { beforeAll, describe, expect, it } from "vitest";
import { DOOR, MODE, Z, ZK, Z_BREAK, getWorld, WATER_LEVEL, makeRng, type World } from "@dropzone/shared";
import type { Combatant } from "../src/systems/player";
import { Zombies, type Cloud, type ZombieHost } from "../src/systems/zombies";

let base: World;
beforeAll(() => { base = getWorld("island", "XL"); }, 60000);

const person = (x: number, y: number, z: number, speed = 0, stance = 0) => ({ state: { alive: true, ride: "", flags: 0 }, move: { x, y, z, mode: MODE.GROUND, stance, swim: false, vx: speed, vz: 0 } }) as unknown as Combatant;
function stage(seed = 5) {
  const world = base.fork(), bites: Combatant[] = [], hp = new Map<number, number>(); let fallen = 0; const spat: number[][] = [], clouds: Cloud[] = [];
  const host: ZombieHost = { world, rng: makeRng(seed), clouds: () => clouds, bite: (c) => { bites.push(c); }, pound: (i, n) => { hp.set(i, (hp.get(i) ?? 110) - n); if (hp.get(i)! <= 0) world.setDoor(i, DOOR.GONE); }, fell: () => { fallen++; }, spit: (q, x, y, z, ms) => { spat.push([x, y, z, ms]); } };
  const z = new Zombies(host); let now = 0;
  return { world, z, clouds, bites, hp, spat, fallen: () => fallen, now: () => now, run: (s: number, who: Combatant[], dark = false, day = false, each?: () => void) => { for (let i = 0; i < s * 30; i++) { now += 1000 / 30; z.tick(now, 1000 / 30, dark, day, who); each?.(); } } };
}
/** Doors of houses with a room behind them and open ground in front, with the side that is outside. */
function fronts(w: World) {
  return w.map.doors.flatMap((d, i) => [1, -1].flatMap((s) => {
    const nx = Math.sin(d.yaw) * s, nz = Math.cos(d.yaw) * s, roof = (x: number, z: number) => w.raycast(x, d.y + 1.2, z, 0, 1, 0, 8, false) < 7, at = (k: number): [number, number] => [d.x + nx * k, d.z + nz * k];
    const out = [1.5, 3, 5, 7].every((k) => { const [x, z] = at(k); return !roof(x, z) && Math.abs(w.groundAt(x, z, d.y + 1) - d.y) < 0.4 && w.clear(x, z, 1.2, d.y + 0.5, d.y + 1.7); });
    const [ix, iz] = at(-2.4); return out && d.w < 1.6 && roof(ix, iz) && w.clear(ix, iz, 0.4, d.y + 0.3, d.y + 1.7) && Math.abs(w.groundAt(ix, iz, d.y + 1) - d.y) < 0.3 ? [{ i, d, nx, nz, at }] : [];
  }));
}

describe("the dead", () => {
  it("are of every kind, most of them hollow, and sleepers lie in houses too", () => {
    const s = stage(8), towns = base.map.pois.slice(0, 8), who = towns.map((p) => person(p.x, base.groundAt(p.x, p.z, 1e3), p.z, 0, 2)), kinds = [0, 0, 0, 0, 0]; let indoors = 0;
    s.run(100, who, true); for (const q of s.z.all) { kinds[q.k]++; if (q.s === Z.SLEEP && base.raycast(q.x, q.y + 1, q.z, 0, 1, 0, 8, false) < 8) indoors++; }
    console.error("kinds", kinds.join(), "asleep in houses", indoors); expect(kinds[0]).toBeGreaterThan(s.z.all.length * 0.35); expect(kinds.every((n) => n > 2)).toBe(true); expect(indoors).toBeGreaterThan(1);
  });
  it("rise one by one all over the land in the dark, well apart, up to a limit, and fall at sunrise", () => {
    const s = stage(), { map } = s.world, [x, y, z] = flat(base), who = person(x, y, z, 0, 1), born: number[][] = [], ids = new Set<number>(); let close = 1e9, trees = 0;
    s.run(20, [who]); expect(s.z.all.length).toBe(0);
    s.run(60, [who], true, false, () => { for (const q of s.z.all) if (!ids.has(q.id)) { ids.add(q.id); for (const o of s.z.all) if (o !== q) close = Math.min(close, Math.hypot(o.x - q.x, o.z - q.z)); born.push([q.x, q.z]); /* those asleep in a house may lie closer */ expect(Math.hypot(q.x - x, q.z - z)).toBeGreaterThan(q.s === Z.SLEEP ? 29 : 40); if (map.trees.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < 8)) trees++; } });
    console.error(`${born.length} rose, ${trees} by trees, nearest two ${close.toFixed(1)} m apart`);
    expect(close).toBeGreaterThan(25); expect(born.length).toBeGreaterThan(16); expect(born.length).toBeLessThan(45); expect(trees).toBeLessThan(born.length);
    // Left alone for two minutes they are still spread out, and not in one half.
    s.run(120, [who], true); const all = s.z.all.filter((q) => q.s !== Z.DEAD), alone = all.filter((q) => all.every((o) => o === q || Math.hypot(o.x - q.x, o.z - q.z) > 7)).length;
    console.error(`${alone} of ${all.length} on their own after two minutes`); expect(alone / all.length).toBeGreaterThan(0.8); expect(all.some((q) => q.speed > 0.5)).toBe(true); expect(all.some((q) => q.speed < 0.1)).toBe(true);
    s.run(7, [who], false, true); expect(s.z.all.every((q) => q.s === Z.DEAD)).toBe(true);
    s.run(6, [who], true, true); expect(s.z.all.length).toBe(0); expect(s.fallen()).toBeGreaterThan(11);
  });
  it("fill the small and the large island without crowding them", () => {
    for (const [size, most] of [["S", 70], ["L", 130]] as const) {
      const w = getWorld("island", size), z = new Zombies({ world: w.fork(), rng: makeRng(4), bite() {}, pound() {}, fell() {}, spit() {} }), who: Combatant[] = []; let now = 0;
      for (let i = 0; who.length < 10; i++) { const a = i * 2.4, r = w.map.radius * 0.1 * (1 + (i % 7)), x = Math.cos(a) * r, h = w.map.height(x, Math.sin(a) * r); if (h > WATER_LEVEL + 1) who.push(person(x, h, Math.sin(a) * r, 0, 2)); }
      for (let i = 0; i < 60 * 30; i++) { now += 1000 / 30; z.tick(now, 1000 / 30, true, false, who); }
      console.error(`${size}: ${z.all.length} around ten players after a minute`); expect(z.all.length).toBeGreaterThan(most / 3); expect(z.all.length).toBeLessThanOrEqual(most);
    }
  }, 60000);
  it("call only a few others when one finds somebody", () => {
    const s = stage(6), [x, y, z] = flat(base, 24), who = person(x, y, z, 5);
    s.z.rise(x + 10, z, 0, undefined, true).yaw = Math.PI / 2; for (let i = 0; i < 12; i++) { const q = s.z.rise(x + 12 + (i % 4) * 4, z + 14 + Math.floor(i / 4) * 5, 0, undefined, true); q.pack.until = 1e9; q.yaw = Math.PI; }
    s.run(1.2, [who]); expect(s.z.all.filter((q) => q.target || q.pack.loud > s.now()).length).toBeLessThanOrEqual(8); expect(s.z.all.filter((q) => q.target || q.pack.loud > s.now()).length).toBeGreaterThan(1);
  });
  it("climb roofs and towers to whoever they notice there, and fall when shot", () => {
    // Every place up high under open sky or in a watch tower where loot can lie.
    const high = base.map.lootSpots.filter((l) => l.y - base.map.height(l.x, l.z) > 2.4 && base.clear(l.x, l.z, 0.35, l.y + 0.3, l.y + 1.8)
      && (base.raycast(l.x, l.y + 1, l.z, 0, 1, 0, 12, false) >= 12 || Array.from({ length: 8 }, (_, i) => base.raycast(l.x, l.y + 1.45, l.z, Math.sin(i * 0.785), 0, Math.cos(i * 0.785), 6, false)).filter((d) => d >= 6).length >= 5));
    let up = 0, tried = 0, knocked = 0, dropped = 0; expect(high.length).toBeGreaterThan(5);
    for (const l of high.filter((_, i) => i % Math.ceil(high.length / 30) === 0)) {
      const s = stage(tried + 1), who = person(l.x, l.y, l.z, 2);
      const from = Array.from({ length: 24 }, (_, i) => [l.x + Math.cos(i * 0.262) * 16, l.z + Math.sin(i * 0.262) * 16]).find(([x, z]) => { const h = base.map.height(x, z); return h > WATER_LEVEL + 0.5 && Math.abs(h - base.map.height(l.x, l.z)) < 2.5 && base.clear(x, z, 0.5, h + 0.4, h + 1.8); }); if (!from) continue;
      tried++; let q = s.z.rise(from[0], from[1], 0, undefined, true), shot = tried % 2 === 0;
      // A second one gets its try where the first finds no way up.
      for (let go = 0; go < 2 && !s.bites.length && q.s !== Z.POUND; go++) { if (go) { s.z.all.splice(0); q = s.z.rise(from[0], from[1], 0, undefined, true); } s.run(45, [who], false, false, () => { if (s.bites.length) return; q.target ??= who; q.seen = s.now(); if (shot && q.s === Z.CLIMB && q.y > base.groundAt(q.x, q.z, q.y - 1) + 1.2) { shot = false; knocked++; const y = q.y; s.z.hurt(q, 10, null, s.now()); expect(q.s).not.toBe(Z.CLIMB); s.run(0.6, [who]); if (q.y < y - 0.5) dropped++; } }); }
      // One alone cannot open a shut door it meets up there.
      if ((s.bites.length || q.s === Z.POUND) && Math.abs(q.y - l.y) < 1.7) up++; else console.error(`not up: ${l.x.toFixed(0)} ${l.y.toFixed(1)} ${l.z.toFixed(0)}, zombie ${q.x.toFixed(1)} ${q.y.toFixed(1)} ${q.z.toFixed(1)} state ${q.s} ${base.map.pois.find((p) => p.big && Math.hypot(p.x - l.x, p.z - l.z) < p.r)?.name}`);
    }
    console.error(`up ${up} of ${tried} high places, ${dropped} of ${knocked} knocked down`); expect(tried).toBeGreaterThan(5); expect(up / tried).toBeGreaterThan(0.75); expect(knocked).toBeGreaterThan(1); expect(dropped / knocked).toBeGreaterThan(0.8);
  });
  it("smell somebody who lies still on a roof for 45 seconds, but not on the ground", () => {
    const l = base.map.lootSpots.find((l) => l.y - base.map.height(l.x, l.z) > 4 && Array.from({ length: 8 }, (_, i) => base.raycast(l.x, l.y + 1.45, l.z, Math.sin(i * 0.785), 0, Math.cos(i * 0.785), 6, false)).every((d) => d >= 6))!; expect(l).toBeDefined();
    for (const up of [true, false]) {
      const s = stage(12), [gx, gy, gz] = flat(base), who = up ? person(l.x, l.y, l.z, 0, 2) : person(gx, gy, gz, 0, 2), m = who.move;
      const q = s.z.rise(m.x + 40, m.z, 0, undefined, true); q.pack = { x: q.x, z: q.z, until: 1e9, loud: 0 };
      s.run(40, [who]); expect(q.target).toBeNull(); s.run(8, [who]); expect(!!q.target).toBe(up);
    }
  });
  it("a sleeper lies still for whoever walks past, wakes from steps right beside it, and can be killed from any side", () => {
    for (const [away, wakes] of [[6, false], [2, true]] as const) {
      const s = stage(3), [x, y, z] = flat(base, 24), who = person(x + away, y, z, 2.6), q = s.z.rise(x, z, 0, undefined, true, ZK.SLEEPER); q.s = Z.SLEEP;
      s.run(2, [who]); expect(q.s !== Z.SLEEP, `${away} m`).toBe(wakes); expect(q.target).toBe(wakes ? who : null);
    }
    const s = stage(3), [x, y, z] = flat(base), q = s.z.rise(x, z, 0, undefined, true, ZK.SLEEPER); q.s = Z.SLEEP; q.yaw = 0;
    expect(s.z.prey(q.id, { x, y, z: z - 1.2 }, 0)).toBe(q); s.z.hurt(q, 10, null, 1); expect(q.s).not.toBe(Z.SLEEP);
  });
  it("a screamer brings others from far around unless it is killed in time", () => {
    for (const killed of [false, true]) {
      const s = stage(6), [x, y, z] = flat(base, 24), who = person(x, y, z, 2), q = s.z.rise(x + 9, z, 0, undefined, true, ZK.SCREAMER); q.yaw = Math.PI / 2;
      const far = [0, 1, 2, 3].map((i) => { const o = s.z.rise(x + 50 + i * 3, z + 10, 0, undefined, true); o.yaw = -Math.PI / 2; o.pack = { x: o.x, z: o.z, until: 1e9, loud: 0 }; return o; }), was = far.map((o) => Math.hypot(o.x - x, o.z - z));
      s.run(0.6, [who]); expect(q.s).toBe(Z.SCREAM); if (killed) s.z.hurt(q, 999, null, s.now()); s.run(9, [who]);
      const came = far.filter((o, i) => Math.hypot(o.x - x, o.z - z) < was[i] - 6).length; if (killed) expect(came).toBe(0); else expect(came).toBeGreaterThan(2);
    }
  });
  it("a spitter spits from afar at whoever it sees and only bites close by", () => {
    const s = stage(6), [x, y, z] = flat(base, 24), who = person(x, y, z, 2), q = s.z.rise(x + 11, z, 0, undefined, true, ZK.SPITTER); q.yaw = Math.PI / 2;
    s.run(9, [who]); expect(s.spat.length).toBeGreaterThan(1); expect(s.spat.length).toBeLessThan(4); expect(s.bites.length).toBe(0); expect(Math.hypot(s.spat[0][0] - x, s.spat[0][2] - z)).toBeLessThan(3); expect(s.spat[0][3]).toBeGreaterThan(400);
    expect(Math.hypot(q.x - x, q.z - z)).toBeGreaterThan(8); who.move.x = q.x - 1.5; who.move.y = q.y; who.move.z = q.z; s.run(3, [who]); expect(s.bites.length).toBeGreaterThan(0);
  });
  it("a climber is up a wall in half the time", () => {
    const l = base.map.lootSpots.find((l) => l.y - base.map.height(l.x, l.z) > 4 && Array.from({ length: 8 }, (_, i) => base.raycast(l.x, l.y + 1.45, l.z, Math.sin(i * 0.785), 0, Math.cos(i * 0.785), 6, false)).every((d) => d >= 6))!;
    const time = (k: number) => { const s = stage(2), who = person(l.x, l.y, l.z, 2), q = s.z.rise(l.x + 9, l.z + 2, 0, undefined, true, k); let on = 0; s.run(40, [who], false, false, () => { if (s.bites.length) return; q.target ??= who; q.seen = s.now(); if (q.s === Z.CLIMB) on++; }); expect(s.bites.length, `kind ${k}`).toBeGreaterThan(0); return on / 30; };
    const slow = time(ZK.HOLLOW), fast = time(ZK.CLIMBER); console.error(`climbing ${slow.toFixed(1)} s, climber ${fast.toFixed(1)} s`); expect(fast).toBeLessThan(slow * 0.6);
  });
  it("can be killed from behind only while they have noticed nobody", () => {
    const s = stage(4), [x, y, z] = flat(base), q = s.z.rise(x, z, 0, undefined, true); q.yaw = 0;
    const back = { x, y: q.y, z: z + 1.2 }; expect(s.z.prey(q.id, back, 0)).toBe(q); expect(s.z.prey(q.id, { ...back, z: z - 1.2 }, 0)).toBeNull(); expect(s.z.prey(q.id, { ...back, z: z + 3 }, 0)).toBeNull();
    q.held = 2000; q.wx = x; q.wz = z - 20; q.speed = 1.3; s.run(1, []); expect(Math.hypot(q.x - x, q.z - z)).toBeLessThan(0.1);
    // Somebody can sneak up to it without being noticed.
    const w = person(x, y, z + 9, 0, 1); q.held = 0; q.pack = { x, z, until: 1e9, loud: 0 }; q.wx = x; q.wz = z; s.run(4, [w], false, false, () => { q.yaw = 0; w.move.z -= 2.3 / 30; if (w.move.z < z + 1.2) w.move.z = z + 1.2; }); expect(q.target).toBeNull();
    q.target = w; expect(s.z.prey(q.id, back, 0)).toBeNull();
  });
  const flat = (w: World, clearOf = 14) => { for (let x = -300; x < 300; x += 12) for (let z = 100; z < 500; z += 12) { const y = w.map.height(x, z); if (y > 4 && Array.from({ length: 16 }, (_, i) => w.raycast(x, y + 1, z, Math.sin(i * 0.393), 0, Math.cos(i * 0.393), clearOf, true)).every((d) => d >= clearOf)) return [x, y, z] as const; } throw new Error("no open ground"); };
  /** One that is after somebody in the open, `away` metres off, with what happens then. */
  const chase = (away: number, seed = 7) => {
    const s = stage(seed), [x, y, z] = flat(base, 24), who = person(x, y, z, 4), q = s.z.rise(x + away, z, 0, undefined, true); q.pace = 1; q.yaw = Math.PI / 2; q.target = who; q.seen = 1;
    s.run(0.6, [who]); expect(q.target).toBe(who); return { s, x, y, z, who, m: who.move, q };
  };
  const stop = (m: Combatant["move"], stance: number) => { m.vx = m.vz = 0; m.stance = stance; };
  it("run to where they last saw somebody behind a wall, and give up after twelve seconds", () => {
    let lost = 0, stood = 0, tried = 0;
    for (const f of fronts(base).filter((_, i, l) => i % Math.ceil(l.length / 10) === 0)) for (const stance of [1, 0]) {
      const s = stage(3), [ix, iz] = f.at(-2.4), [ox, oz] = f.at(1.5), who = person(ox, f.d.y, oz, 4), q = s.z.rise(...f.at(7), 0, undefined, true); q.target = who; q.seen = 1;
      s.run(0.3, [who]); expect(q.target).toBe(who);
      // Through the door, which falls shut behind them.
      stop(who.move, stance); who.move.x = ix; who.move.z = iz; s.run(10, [who]); if (stance) expect(q.target, "still searching").toBe(who); s.run(3.5, [who]);
      if (stance) { tried++; if (!q.target) lost++; } else if (q.target) stood++;
    }
    console.error(`lost ${lost} crouched and followed ${stood} standing of ${tried}`); expect(tried).toBeGreaterThan(5); expect(lost).toBe(tried); expect(stood).toBeGreaterThan(tried * 0.8);
  });
  it("do not lose somebody who only crouches in the open", () => {
    const { s, who, m, q } = chase(14); stop(m, 1); s.run(6, [who]); expect(q.target).toBe(who); expect(s.bites.length).toBeGreaterThan(0);
  });
  it("lose somebody who crouches or lies in tall grass, unless they are right beside them", () => {
    for (const stance of [1, 2]) {
      let away = 0;
      for (let seed = 1; seed <= 10; seed++) {
        const { s, x, z, who, m, q } = chase(18, seed); s.world.hidden = (p, st) => st >= 1.5 && Math.hypot(p.x - x, p.z - z) < 6; stop(m, stance); s.run(13, [who]); if (!q.target) away++;
        // Standing up in it is no cover.
        m.stance = 0; m.vx = 4; s.run(1, [who]); expect(q.target, `seed ${seed}`).toBe(who);
      }
      console.error(`away in grass ${away} of 10`); expect(away, `stance ${stance}`).toBeGreaterThan(stance === 2 ? 6 : 2);
    }
    const { s, x, z, who, m, q } = chase(1.4); s.world.hidden = (p, st) => st >= 1.5 && Math.hypot(p.x - x, p.z - z) < 6; stop(m, 1); s.run(13, [who]); expect(q.target).toBe(who);
    // Nor does it help to drop into it right before its eyes.
    const n = chase(9); n.s.world.hidden = (p, st) => st >= 1.5 && Math.hypot(p.x - n.x, p.z - n.z) < 6; stop(n.m, 2); n.s.run(5, [n.who]); expect(n.q.target).toBe(n.who); expect(n.s.bites.length).toBeGreaterThan(0);
  });
  it("come for whoever shoots out of tall grass, and lose them only once they hold their fire", () => {
    for (const shoots of [true, false]) {
      const s = stage(5), [x, y, z] = flat(base, 24), who = person(x, y, z, 0, 2); s.world.hidden = (p, st) => st >= 1.5 && Math.hypot(p.x - x, p.z - z) < 6;
      const all = Array.from({ length: 6 }, (_, i) => { const q = s.z.rise(x + 15 + i * 1.5, z + (i - 3) * 1.5, 0, undefined, true); q.pack.until = 1e9; return q; }); let next = 0;
      s.run(12, [who], false, false, () => { if (shoots && s.now() >= next) { next = s.now() + 1500; s.z.shot(who, s.now()); } });
      if (shoots) { expect(s.bites.length).toBeGreaterThan(3); expect(all.filter((q) => q.target === who).length).toBeGreaterThan(4); } else { expect(s.bites.length).toBe(0); expect(all.some((q) => q.target)).toBe(false); }
    }
    // Whoever crawls away is lost, unless the search happens to run right into them.
    let lost = 0;
    for (let seed = 1; seed < 13; seed++) {
      const s = stage(seed), [x, y, z] = flat(base, 24), who = person(x, y, z, 0, 2); s.world.hidden = (p, st) => st >= 1.5; const q = s.z.rise(x + 38, z, 0, undefined, true); q.pack.until = 1e9;
      s.z.shot(who, 1); expect(q.target).toBe(who); who.move.z += 12; s.run(30, [who]); if (!q.target) lost++; else expect(Math.hypot(q.x - who.move.x, q.z - who.move.z), `seed ${seed}`).toBeLessThan(2);
    }
    expect(lost).toBeGreaterThan(3);
  });
  it("know the tall grass of the map as cover for whoever is low", () => {
    const t = base.map.tall[0]; expect(base.hidden(t, 2)).toBe(true); expect(base.hidden(t, 0)).toBe(false);
  });
  it("lose whoever is in smoke within a second, even running, and see them again outside", () => {
    const { s, x, y, z, who, q } = chase(15); s.clouds.push({ x, y: y + 0.9, z, r: 6.2 }); who.move.vx = 6;
    s.run(1.5, [who]); expect(q.target).toBeNull(); expect(s.z.after(who, s.now())).toBe(0); s.run(3, [who]); expect(q.target).toBeNull(); expect(s.bites.length).toBe(0);
    who.move.z = z + 9; q.yaw = Math.atan2(q.x - x, q.z - who.move.z); s.run(1, [who]); expect(q.target).toBe(who);
  });
  it("leave somebody for a stone, but not when they are close, nor twice in a row", () => {
    const { s, x, z, who, q } = chase(16); expect(s.z.after(who, s.now())).toBe(2);
    s.z.lure(x + 16, z + 20, 45, s.now()); expect(q.target).toBeNull(); expect(s.z.after(who, s.now())).toBe(1); s.run(4, [who]);
    expect(q.target).toBeNull(); expect(Math.hypot(q.x - x - 16, q.z - z - 20)).toBeLessThan(11);
    // By then it is back on to them, and does not fall for the next one.
    q.led = 0; q.target = who; q.seen = s.now(); s.run(1, [who]); s.z.lure(x + 16, z + 20, 45, s.now()); expect(q.target).toBe(who);
    const n = chase(3.5); n.s.z.lure(n.x + 16, n.z + 20, 45, n.s.now()); expect(n.q.target).toBe(n.who);
  });
  it("five knock on a shut door in vain, six break it down and get in", () => {
    const list = fronts(base); expect(list.length).toBeGreaterThan(10);
    let through = 0, tried = 0;
    for (const f of list.filter((_, n) => n % Math.ceil(list.length / 12) === 0)) for (const n of [Z_BREAK - 1, Z_BREAK]) {
      const s = stage(n), [ix, iz] = f.at(-2.4), who = person(ix, f.d.y, iz, 2);
      for (let k = 0; k < n; k++) s.z.rise(f.d.x + f.nx * (3 + (k % 3)) + f.nz * (Math.floor(k / 3) - 0.5), f.d.z + f.nz * (3 + (k % 3)) - f.nx * (Math.floor(k / 3) - 0.5), 0, undefined, true);
      s.run(40, [who]);
      if (n < Z_BREAK) { expect(s.world.doors[f.i], `door ${f.i}`).toBe(DOOR.SHUT); expect(s.hp.size).toBe(0); }
      else { tried++; if (s.world.doors[f.i] === DOOR.GONE && s.bites.length) through++; else console.error(`shut out: ${f.d.x.toFixed(0)} ${f.d.y.toFixed(1)} ${f.d.z.toFixed(0)}, ${base.map.pois.find((p) => p.big && Math.hypot(p.x - f.d.x, p.z - f.d.z) < p.r)?.name}, door ${s.world.doors[f.i]}, ${s.z.all.map((q) => `${(q.x - f.d.x).toFixed(1)} ${(q.z - f.d.z).toFixed(1)} s${q.s}`).join("; ")}`); }
    }
    expect(through / tried).toBeGreaterThan(0.7);
  });
  it("hear a shot, follow it, and are not drawn by anything else", () => {
    const s = stage(9), p = base.map.pois[0], x = p.x + 60, z = p.z, far = person(x, base.map.height(x, z), z), q = s.z.rise(x + 50, z, 0, undefined, true);
    far.move.y += 30; // up on a tower, out of reach
    s.z.noise(x, z, 150, 1); const was = Math.hypot(q.x - x, q.z - z); s.run(12, [far]);
    expect(Math.hypot(q.x - x, q.z - z)).toBeLessThan(was - 15);
    expect(s.z.hurt(q, 99, null, s.now())).toBe(false); expect(s.z.hurt(q, 1, null, s.now())).toBe(true); expect(q.s).toBe(Z.DEAD);
  });
  it("fall to the ground when they are killed on a wall", () => {
    const s = stage(3), [x, y, z] = flat(base), q = s.z.rise(x, z, 0, undefined, true, ZK.CLIMBER); q.s = Z.CLIMB; q.y = y + 4;
    expect(s.z.hurt(q, 999, null, s.now())).toBe(true); expect(q.y).toBeCloseTo(s.world.groundAt(x, z, y + 1), 1);
  });
  it("see somebody who crouches up to five metres away, and only in front of them", () => {
    const spotted = (away: number, angle: number, stance = 1) => {
      const s = stage(4), [x, y, z] = flat(base, 24), q = s.z.rise(x, z, 0, { x, z, until: 1e9, loud: 0 }, true), who = person(x - Math.sin(angle) * away, y, z - Math.cos(angle) * away, 0, stance); q.wx = x; q.wz = z; let found = false;
      s.run(3, [who], false, false, () => { found ||= !!q.target; if (!found) { q.yaw = 0; q.x = x; q.z = z; q.speed = 0; } }); return found;
    };
    for (const a of [0, 0.8, -0.8]) { expect(spotted(4.7, a), `4.7 m, ${a}`).toBe(true); expect(spotted(5.4, a), `5.4 m, ${a}`).toBe(false); }
    for (const a of [1.4, -1.4, 2.2, Math.PI]) for (const d of [0.5, 1.2, 3, 4.7]) expect(spotted(d, a), `${d} m, ${a}`).toBe(false);
    expect(spotted(4.7, 0, 2)).toBe(false); expect(spotted(12, 0, 0)).toBe(true);
  });
  it("do not notice anybody who crouches or lies a few steps away, but do notice whoever walks", () => {
    for (const [stance, seen] of [[1, false], [2, false], [0, true]] as const) {
      const s = stage(4), [x, y, z] = flat(base, 24), who = person(x + 7, y, z, 1.5, stance); let found = false;
      for (let k = 0; k < 5; k++) { const q = s.z.rise(x, z + k, 0, { x, z: z + 2, until: 1e9, loud: 0 }, true); q.yaw = k; }
      // Past them, six metres off, in fourteen seconds.
      let t = 0; s.run(14, [who], false, false, () => { t++; who.move.z = z - 10 + t * 0.05; who.move.x = x + 14; found ||= s.z.all.some((q) => q.target); });
      expect(found, `stance ${stance}`).toBe(seen);
    }
  });
  it("give up on somebody more than forty metres away", () => {
    const s = stage(4), [x, y, z] = flat(base, 24), who = person(x + 8, y, z, 5), q = s.z.rise(x, z, 0, undefined, true); s.run(1, [who]); expect(q.target).toBe(who);
    who.move.x = q.x + 39; who.move.y = base.map.height(who.move.x, z); who.move.x = q.x + 41; s.run(0.5, [who]); expect(q.target).toBeNull();
    const at = [q.x, q.z]; s.run(4, [who]); expect(Math.hypot(q.x - at[0], q.z - at[1])).toBeLessThan(9); expect(s.bites.length).toBe(0);
  });
  it("find the way round a house, and in through its open door", () => {
    const list = fronts(base); let inside = 0, round = 0, a = 0, b = 0;
    for (const f of list.filter((_, n) => n % Math.ceil(list.length / 24) === 0)) {
      const back = [6, 8, 10, 12, 15, 18].map((k) => f.at(-k)).find(([x, z]) => base.raycast(x, f.d.y + 1.2, z, 0, 1, 0, 8, false) >= 8 && Math.abs(base.groundAt(x, z, f.d.y + 1) - f.d.y) < 0.8 && base.clear(x, z, 0.5, f.d.y + 0.9, f.d.y + 1.8)); if (!back) continue;
      const go = (to: [number, number], open: boolean) => { const s = stage(a + 2), who = person(to[0], base.groundAt(to[0], to[1], f.d.y + 1), to[1], 2), q = s.z.rise(back[0], back[1], 0, undefined, true); if (open) s.world.setDoor(f.i, DOOR.OPEN); q.target = who; q.seen = 0; s.run(1, [who]); q.target = who; q.seen = s.now(); s.run(29, [who], false, false); return s.bites.length > 0; };
      a++; if (go(f.at(-2.4), true)) inside++; b++; if (go(f.at(3), false)) round++;
    }
    console.error(`through the door ${inside}/${a}, around ${round}/${b}`); expect(a).toBeGreaterThan(7); expect(inside / a).toBeGreaterThan(0.75); expect(round / b).toBeGreaterThan(0.85);
  });
  it("cost little even when all ninety look for a way in at once", () => {
    const list = fronts(base), s = stage(8), who: Combatant[] = []; let worst = 0, sum = 0, n = 0;
    for (const f of list.filter((_, n) => n % Math.ceil(list.length / 10) === 0)) { const [ix, iz] = f.at(-2.4); who.push(person(ix, f.d.y, iz, 2)); for (let k = 0; k < 9; k++) { const p = f.at(9 + (k % 3)); s.z.rise(p[0] + (k / 3 - 1) * 2, p[1], 0, undefined, true); } }
    for (const q of s.z.all) { q.target = who.reduce((a, c) => (Math.hypot(c.move.x - q.x, c.move.z - q.z) < Math.hypot(a.move.x - q.x, a.move.z - q.z) ? c : a)); q.wx = q.x; }
    for (let i = 0; i < 600; i++) { const t = performance.now(); s.run(1 / 30, who); const d = performance.now() - t; if (i > 5) { worst = Math.max(worst, d); sum += d; n++; } }
    console.error(`${s.z.all.length} hunting: mean ${(sum / n).toFixed(2)} ms, worst ${worst.toFixed(1)} ms of a 33 ms tick`); expect(sum / n).toBeLessThan(6);
  });
  it("a full night of them costs the server little", () => {
    const s = stage(3), t = base.map.trees, who = Array.from({ length: 10 }, (_, i) => { const p = t[Math.floor((i + 0.5) * t.length / 10)]; return person(p.x + 2, p.y, p.z); });
    s.run(60, who, true); const n = s.z.all.length, from = performance.now(); s.run(20, who, true); const share = (performance.now() - from) / 20000;
    console.error(`${n} dead: ${(share * 100).toFixed(2)}% of one core`);
    expect(n).toBeGreaterThan(120); expect(n).toBeLessThanOrEqual(170); expect(share).toBeLessThan(0.12);
  });
});
