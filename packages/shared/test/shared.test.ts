import { describe, expect, it } from "vitest";
import {
  BTN, GUNS, MODE, MODES, World, allowedGuns, damageAt, defaultSettings, mergeSettings, ZONE_STAGES, buildMap, dropPoint, makeRng, newMoveState, pelletDirs, planZones, rayPlayer, WEAPONS, zoneAt, PLAYER_RADIUS, CELL, GRID_N, MAP_HALF,
} from "../src";

const map = buildMap();
const world = new World(map);

describe("map", () => {
  it("is deterministic", () => {
    const b = buildMap();
    expect(b.heights).toEqual(map.heights);
    expect(b.boxes.length).toBe(map.boxes.length);
    expect(b.trees).toEqual(map.trees);
  });
  it("is populated and surrounded by water", () => {
    console.log({ boxes: map.boxes.length, trees: map.trees.length, rocks: map.rocks.length, bushes: map.bushes.length, loot: map.lootSpots.length, max: Math.max(...map.heights) });
    expect(map.trees.length).toBeGreaterThan(600);
    expect(map.lootSpots.length).toBeGreaterThan(100);
    for (let a = 0; a < 6.28; a += 0.1) expect(map.height(Math.cos(a) * 285, Math.sin(a) * 285)).toBeLessThan(0);
  });
  it("puts no loot inside walls", () => {
    for (const s of map.lootSpots) {
      const bad = world.boxes.filter((b) => {
        const dx = s.x - b.x, dz = s.z - b.z;
        return Math.abs(dx * b.c - dz * b.s) < b.hx && Math.abs(dx * b.s + dz * b.c) < b.hz && s.y + 0.3 > b.y - b.hy && s.y + 0.3 < b.y + b.hy;
      });
      expect(bad, JSON.stringify(s)).toHaveLength(0);
    }
  });
  it("lets a player stand on every loot spot", () => {
    for (const s of map.lootSpots) expect(Math.abs(world.groundAt(s.x, s.z, s.y + 0.7) - s.y), JSON.stringify(s)).toBeLessThan(0.7);
  });
});

describe("movement", () => {
  it("parachutes down onto land and stays there", () => {
    for (let i = 0; i < 6; i++) {
      const s = newMoveState(...dropPoint(i, 6, 0.3), MODE.FREEFALL);
      let steps = 0;
      while (s.mode !== MODE.GROUND && steps < 60 * 40) { world.step(s, BTN.FWD, i); steps++; }
      expect(steps / 60).toBeGreaterThan(6);
      expect(steps / 60).toBeLessThan(20);
      expect(s.grounded).toBe(true);
    }
  });
  it("never ends a step inside a wall or below ground", () => {
    const rng = makeRng(5);
    let bad = 0;
    for (let p = 0; p < 60; p++) {
      const poi = map.pois[p % map.pois.length];
      const x = poi.x + rng.range(-25, 25), z = poi.z + rng.range(-25, 25);
      const s = newMoveState(x, 40, z);
      let yaw = rng.range(0, 6), b: number = BTN.FWD;
      for (let i = 0; i < 1200; i++) {
        if (i % 40 === 0) { yaw += rng.range(-1.5, 1.5); b = BTN.FWD | (rng.chance(0.6) ? BTN.SPRINT : 0) | (rng.chance(0.3) ? BTN.JUMP : 0) | (rng.chance(0.15) ? BTN.CROUCH : 0); }
        world.step(s, b, yaw);
        expect(s.y).toBeGreaterThanOrEqual(Math.max(-1.15, map.height(s.x, s.z)) - 1e-3);
        for (const bx of world.boxes) {
          if (Math.abs(bx.x - s.x) > 14 || Math.abs(bx.z - s.z) > 14) continue;
          if (bx.y + bx.hy <= s.y + 0.46 || bx.y - bx.hy >= s.y + 1.2) continue;
          const dx = s.x - bx.x, dz = s.z - bx.z;
          const ex = Math.max(0, Math.abs(dx * bx.c - dz * bx.s) - bx.hx), ez = Math.max(0, Math.abs(dx * bx.s + dz * bx.c) - bx.hz);
          if (Math.hypot(ex, ez) < PLAYER_RADIUS * 0.4) bad++;
        }
      }
    }
    expect(bad).toBeLessThan(60 * 1200 * 0.002);
  });
  it("sprints faster than it walks and jumps about a metre", () => {
    // flat spot: fort yard
    const run = (b: number) => { const s = newMoveState(9, map.height(9, -2), -2); s.grounded = true; const z = s.z; for (let i = 0; i < 60; i++) world.step(s, b, Math.PI); return Math.abs(s.z - z); };
    const w = run(BTN.FWD), sp = run(BTN.FWD | BTN.SPRINT);
    expect(w).toBeGreaterThan(3.8); expect(sp).toBeGreaterThan(w * 1.3);
    const s = newMoveState(9, map.height(9, -2), -2); s.grounded = true; const y = s.y; let top = 0;
    for (let i = 0; i < 60; i++) { world.step(s, i < 3 ? BTN.JUMP : 0, 0); top = Math.max(top, s.y - y); }
    expect(top).toBeGreaterThan(0.9); expect(top).toBeLessThan(1.3);
  });
  it("climbs the watchtower stairs", () => {
    const t = map.lootSpots.find((l) => Math.abs(l.y - (map.height(5, -15) + 5.1)) < 0.01 && l.x > 40)!;
    const s = newMoveState(t.x - 11, map.height(t.x - 11, t.z), t.z - 0.3);
    for (let i = 0; i < 240; i++) world.step(s, BTN.FWD, -Math.PI / 2);
    expect(s.y).toBeGreaterThan(t.y - 0.2);
  });
});

describe("rays", () => {
  it("agrees with a brute-force march", () => {
    const rng = makeRng(9);
    for (let i = 0; i < 300; i++) {
      const poi = map.pois[i % map.pois.length], x = poi.x + rng.range(-40, 40), z = poi.z + rng.range(-40, 40), y = map.height(x, z) + 9;
      const a = rng.range(0, 6.28), p = rng.range(-0.8, 0.1), d = [Math.cos(a) * Math.cos(p), Math.sin(p), Math.sin(a) * Math.cos(p)] as const;
      const t = world.raycast(x, y, z, ...d, 120);
      const inside = (q: number) => {
        const px = x + d[0] * q, py = y + d[1] * q, pz = z + d[2] * q;
        return world.boxes.some((b) => { const dx = px - b.x, dz = pz - b.z; return Math.abs(dx * b.c - dz * b.s) < b.hx - 0.01 && Math.abs(dx * b.s + dz * b.c) < b.hz - 0.01 && Math.abs(py - b.y) < b.hy - 0.01; });
      };
      for (let q = 0; q < t - 0.05; q += 0.2) expect(inside(q), `ray ${i} at ${q} of ${t}`).toBe(false);
    }
  });
  it("tells heads from bodies", () => {
    const p = { x: 0, y: 0, z: -10, crouch: 0 };
    expect(rayPlayer(p, 0, 1.64, 0, 0, 0, -1)?.head).toBe(true);
    expect(rayPlayer(p, 0, 1.0, 0, 0, 0, -1)?.head).toBe(false);
    expect(rayPlayer(p, 0, 2.2, 0, 0, 0, -1)).toBeNull();
    expect(rayPlayer({ ...p, crouch: 1 }, 0, 1.64, 0, 0, 0, -1)).toBeNull();
  });
  it("spreads pellets the same way for the same seed", () => {
    const a = pelletDirs(WEAPONS.shotgun, 12, [0, 0, -1], 0.05);
    expect(a).toEqual(pelletDirs(WEAPONS.shotgun, 12, [0, 0, -1], 0.05));
    for (const d of a) expect(Math.acos(-d[2])).toBeLessThan(0.0501);
  });
});

describe("zone", () => {
  it("nests circles and closes within 8 to 12 minutes", () => {
    for (let k = 0; k < 50; k++) {
      const plan = planZones(makeRng(k));
      for (let i = 1; i < plan.length; i++) expect(Math.hypot(plan[i].x - plan[i - 1].x, plan[i].z - plan[i - 1].z) + plan[i].r).toBeLessThanOrEqual(plan[i - 1].r + 1e-6);
    }
    const total = ZONE_STAGES.reduce((a, s) => a + s.wait + s.shrink, 0);
    expect(total).toBeGreaterThan(480); expect(total).toBeLessThan(720);
    const plan = planZones(makeRng(1));
    let r = Infinity;
    for (let t = 0; t < total + 10; t += 1) { const z = zoneAt(plan, t, 1); expect(z.r).toBeLessThanOrEqual(r + 1e-6); r = z.r; }
    expect(r).toBe(0);
  });
});

it("grid covers the map", () => expect(CELL * (GRID_N - 1)).toBe(MAP_HALF * 2));

describe("weapons and modes", () => {
  const guns = GUNS.map((g) => WEAPONS[g]);
  const ttk = (w: (typeof guns)[number], dist: number) => (Math.ceil(100 / (damageAt(w, dist) * w.pellets)) - 1) * w.interval;
  it("gives every class its own range to win at", () => {
    const best = (dist: number) => [...guns].filter((w) => w.range >= dist).sort((a, b) => ttk(a, dist) - ttk(b, dist))[0].cls;
    expect(["shotgun", "smg"]).toContain(best(6));
    for (const s of guns.filter((w) => w.cls === "sniper")) for (const c of guns.filter((w) => w.cls === "smg" || w.cls === "shotgun")) expect(damageAt(s, 150)).toBeGreaterThan(damageAt(c, 150) * c.pellets * 2);
    for (const w of guns) { expect(w.id in WEAPONS).toBe(true); expect(ttk(w, 5)).toBeLessThan(2000); expect(w.falloffEnd).toBeLessThanOrEqual(w.range); }
  });
  it("covers all seven classes", () => expect(new Set(guns.map((w) => w.cls)).size).toBe(7));
  it("starts every mode from settings that survive validation", () => {
    for (const m of Object.values(MODES)) { const d = defaultSettings(m.id); expect(mergeSettings(d, d, 7)).toEqual(d); expect(allowedGuns(d).length).toBeGreaterThan(0); }
  });
  it("ignores malformed settings", () => {
    const d = defaultSettings("ffa");
    for (const bad of [null, 5, "x", [], { mode: "toString" }, { duration: NaN }, { weapons: 1 << 9 }, { area: 7 }]) expect(mergeSettings(d, bad, 7)).toEqual(d);
  });
});
