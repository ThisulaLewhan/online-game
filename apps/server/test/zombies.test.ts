import { beforeAll, describe, expect, it } from "vitest";
import { DOOR, MODE, Z, Z_BREAK, getWorld, makeRng, sampleGrid, type World } from "@dropzone/shared";
import type { Combatant } from "../src/systems/player";
import { Zombies, type ZombieHost } from "../src/systems/zombies";

let base: World;
beforeAll(() => { base = getWorld("island", "XL"); }, 60000);

const person = (x: number, y: number, z: number) => ({ state: { alive: true, ride: "", flags: 0 }, move: { x, y, z, mode: MODE.GROUND, stance: 0, swim: false } }) as unknown as Combatant;
function stage(seed = 5) {
  const world = base.fork(), bites: Combatant[] = [], hp = new Map<number, number>();
  const host: ZombieHost = { world, rng: makeRng(seed), bite: (c) => { bites.push(c); }, pound: (i, n) => { hp.set(i, (hp.get(i) ?? 110) - n); if (hp.get(i)! <= 0) world.setDoor(i, DOOR.GONE); } };
  const z = new Zombies(host); let now = 0;
  return { world, z, bites, hp, now: () => now, run: (s: number, who: Combatant[], dark = false, day = false, each?: () => void) => { for (let i = 0; i < s * 30; i++) { now += 1000 / 30; z.tick(now, 1000 / 30, dark, day, who); each?.(); } } };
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
  it("rise in packs in and beside the forest once it is dark, not beyond a limit, and fall at sunrise", () => {
    const s = stage(), { map } = s.world, p = map.trees[Math.floor(map.trees.length / 2)], who = person(p.x + 2, p.y, p.z);
    who.state.alive = true;
    s.run(20, [who]); expect(s.z.all.length).toBe(0);
    const seen = new Set<number>(); let near = 1;
    s.run(60, [who], true, false, () => { for (const q of s.z.all) if (!seen.has(q.id)) { seen.add(q.id); near = Math.min(near, Math.max(...[[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30], [20, 20], [-20, 20], [20, -20], [-20, -20]].map(([a, b]) => sampleGrid(map.grid, map.forest, q.x + a, q.z + b)))); } });
    expect(seen.size).toBeGreaterThan(11); expect(near).toBeGreaterThan(0.1);
    expect(s.z.all.length).toBeGreaterThan(11); expect(s.z.all.length).toBeLessThan(30);
    expect(s.bites.length).toBeGreaterThan(3);
    s.run(7, [who], false, true); expect(s.z.all.every((q) => q.s === Z.DEAD)).toBe(true);
    s.run(6, [who], true, true); expect(s.z.all.length).toBe(0);
  });
  it("five knock on a shut door in vain, six break it down and get in", () => {
    const list = fronts(base); expect(list.length).toBeGreaterThan(10);
    let through = 0, tried = 0;
    for (const f of list.filter((_, n) => n % Math.ceil(list.length / 12) === 0)) for (const n of [Z_BREAK - 1, Z_BREAK]) {
      const s = stage(n), [ix, iz] = f.at(-2.4), who = person(ix, f.d.y, iz);
      for (let k = 0; k < n; k++) s.z.rise(f.d.x + f.nx * (3 + (k % 3)) + f.nz * (Math.floor(k / 3) - 0.5), f.d.z + f.nz * (3 + (k % 3)) - f.nx * (Math.floor(k / 3) - 0.5), 0, undefined, true);
      s.run(25, [who]);
      if (n < Z_BREAK) { expect(s.world.doors[f.i], `door ${f.i}`).toBe(DOOR.SHUT); expect(s.hp.size).toBe(0); }
      else { tried++; if (s.world.doors[f.i] === DOOR.GONE && s.bites.length) through++; }
    }
    expect(through / tried).toBeGreaterThan(0.7);
  });
  it("hear a shot, follow it, and are not drawn by anything else", () => {
    const s = stage(9), p = base.map.pois[0], x = p.x + 60, z = p.z, far = person(x, base.map.height(x, z), z), q = s.z.rise(x + 50, z, 0, undefined, true);
    far.move.y += 30; // up on a tower, out of reach
    s.z.noise(x, z, 150, 1); const was = Math.hypot(q.x - x, q.z - z); s.run(12, [far]);
    expect(Math.hypot(q.x - x, q.z - z)).toBeLessThan(was - 15);
    expect(s.z.hurt(q, 249, null, s.now())).toBe(false); expect(s.z.hurt(q, 1, null, s.now())).toBe(true); expect(q.s).toBe(Z.DEAD);
  });
  it("ninety of them cost the server little", () => {
    const s = stage(3), t = base.map.trees, who = Array.from({ length: 10 }, (_, i) => { const p = t[Math.floor((i + 0.5) * t.length / 10)]; return person(p.x + 2, p.y, p.z); });
    s.run(60, who, true); const n = s.z.all.length, from = performance.now(); s.run(20, who, true); const share = (performance.now() - from) / 20000;
    console.error(`${n} dead: ${(share * 100).toFixed(2)}% of one core`);
    expect(n).toBeGreaterThan(60); expect(n).toBeLessThanOrEqual(90); expect(share).toBeLessThan(0.12);
  });
});
