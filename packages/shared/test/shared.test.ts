import { describe, expect, it } from "vitest";
import {
  SIGHTS, stepSight, zoomFov, BTN, GUNS, MODE, MODES, World, allowedGuns, damageAt, defaultSettings, mergeSettings, ZONE_STAGES, buildMap, dropPoint, makeRng, newMoveState, pelletDirs, planZones, rayPlayer, MAPS, MAP_IDS, MAX_HP, getWorld, heightOf, stanceOf, FLAG, CROUCH_HEIGHT, WEAPONS, zoneAt, PLAYER_RADIUS, CELL, GRID_N, MAP_HALF,
} from "../src";

const map = buildMap();
const world = new World(map);
const all = MAP_IDS.map((id) => getWorld(id));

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
});

describe.each(MAP_IDS)("%s", (id) => {
  const w = getWorld(id), m = w.map;
  it("is populated and named", () => {
    process.stderr.write(JSON.stringify({ id, boxes: m.boxes.length, solid: w.boxes.length, trees: m.trees.length, rocks: m.rocks.length, bushes: m.bushes.length, tall: m.tall.length, loot: m.lootSpots.length, top: Math.round(m.top) }) + "\n");
    expect(m.lootSpots.length).toBeGreaterThan(100);
    expect(m.pois.map((p) => p.name)).toEqual(MAPS[id].areas);
    expect(m.bushes.length + m.tall.length).toBeGreaterThan(150);
  });
  it("puts no loot inside walls or under floors", () => {
    const bad = m.lootSpots.filter((s) => Math.abs(w.groundAt(s.x, s.z, s.y + 0.7) - s.y) > 0.7 || w.boxes.some((b) => {
      const dx = s.x - b.x, dz = s.z - b.z;
      return Math.abs(dx * b.c - dz * b.s) < b.hx && Math.abs(dx * b.s + dz * b.c) < b.hz && s.y + 0.3 > b.y - b.hy && s.y + 0.3 < b.y + b.hy;
    }));
    expect(bad.map((s) => { const p = m.pois.reduce((a, q) => (Math.hypot(q.x - s.x, q.z - s.z) < Math.hypot(a.x - s.x, a.z - s.z) ? q : a)); return [p.name, +(s.x - p.x).toFixed(1), +s.y.toFixed(1), +(s.z - p.z).toFixed(1)]; })).toEqual([]);
  });
  it("lets nobody get stuck, whatever they press", () => {
    const rng = makeRng(77), stuck: unknown[] = [];
    let bad = 0;
    for (let p = 0; p < 90; p++) {
      const poi = m.pois[p % m.pois.length], s = newMoveState(poi.x + rng.range(-28, 28), m.top + 30, poi.z + rng.range(-28, 28));
      let yaw = rng.range(0, 6), b: number = BTN.FWD;
      for (let i = 0; i < 900; i++) {
        if (i % 40 === 0) { yaw += rng.range(-1.5, 1.5); const st = rng.next(); b = BTN.FWD | (rng.chance(0.6) ? BTN.SPRINT : 0) | (rng.chance(0.45) ? BTN.JUMP : 0) | (st < 0.15 ? BTN.CROUCH : st < 0.3 ? BTN.PRONE : 0); }
        w.step(s, b, yaw);
        if (s.y < Math.max(-1.15, m.height(s.x, s.z)) - 1e-3) bad++;
        for (const i of w.near(s.x, s.z)) {
          const bx = w.boxes[i];
          if (bx.y + bx.hy <= s.y + 0.46 || bx.y - bx.hy >= s.y + heightOf(s.stance) - 0.05) continue;
          const dx = s.x - bx.x, dz = s.z - bx.z, ex = Math.max(0, Math.abs(dx * bx.c - dz * bx.s) - bx.hx), ez = Math.max(0, Math.abs(dx * bx.s + dz * bx.c) - bx.hz);
          if (Math.hypot(ex, ez) < PLAYER_RADIUS * 0.4) bad++;
        }
      }
      // From wherever that ended there must be a way to walk at least two metres off in some direction.
      let best = 0;
      for (let k = 0; k < 16 && best < 2; k++) {
        const t = { ...s };
        for (let i = 0; i < 100; i++) { w.step(t, i < 35 ? 0 : BTN.FWD | (i % 20 < 4 ? BTN.JUMP : 0), (k * Math.PI) / 8); }
        best = Math.max(best, Math.hypot(t.x - s.x, t.z - s.z));
      }
      if (best < 1.5) stuck.push([poi.name, +(s.x - poi.x).toFixed(1), +(s.y - m.height(s.x, s.z)).toFixed(1), +(s.z - poi.z).toFixed(1), +s.stance.toFixed(1), +best.toFixed(2)]);
    }
    expect(stuck).toEqual([]);
    expect(bad).toBeLessThan(90 * 900 * 0.003);
  });
  it("keeps every place on foot-friendly ground", () => {
    for (const p of m.pois) expect(Math.hypot(p.x, p.z) + p.r, p.name).toBeLessThan(m.radius + 25);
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
  it("sprints faster than it walks and jumps about a metre", () => {
    // flat spot: fort yard
    const run = (b: number) => { const s = newMoveState(9, map.height(9, -2), -2); s.grounded = true; const z = s.z; for (let i = 0; i < 60; i++) world.step(s, b, Math.PI); return Math.abs(s.z - z); };
    const w = run(BTN.FWD), sp = run(BTN.FWD | BTN.SPRINT);
    expect(w).toBeGreaterThan(3.8); expect(sp).toBeGreaterThan(w * 1.3);
    const s = newMoveState(9, map.height(9, -2), -2); s.grounded = true; const y = s.y; let top = 0;
    for (let i = 0; i < 60; i++) { world.step(s, i < 3 ? BTN.JUMP : 0, 0); top = Math.max(top, s.y - y); }
    expect(top).toBeGreaterThan(1); expect(top).toBeLessThan(1.4);
  });
  it("climbs the watchtower stairs", () => {
    const t = map.lootSpots.find((l) => Math.abs(l.y - (map.height(5, -15) + 5.1)) < 0.01 && l.x > 40)!;
    const s = newMoveState(t.x - 11, map.height(t.x - 11, t.z), t.z - 0.3);
    for (let i = 0; i < 240; i++) world.step(s, BTN.FWD, -Math.PI / 2);
    expect(s.y).toBeGreaterThan(t.y - 0.2);
  });
});

describe("stances", () => {
  const flat = () => { const s = newMoveState(9, map.height(9, -2), -2); s.grounded = true; return s; };
  it("lowers the body smoothly and slows it down", () => {
    const dist = (b: number) => { const s = flat(); for (let i = 0; i < 60; i++) world.step(s, b, Math.PI); const z = s.z; for (let i = 0; i < 60; i++) world.step(s, b, Math.PI); return Math.abs(s.z - z); };
    const walk = dist(BTN.FWD), crouch = dist(BTN.FWD | BTN.CROUCH), prone = dist(BTN.FWD | BTN.PRONE);
    expect(crouch).toBeLessThan(walk * 0.65); expect(prone).toBeLessThan(crouch * 0.6); expect(prone).toBeGreaterThan(0.8);
    const s = flat(); let last = heightOf(0);
    for (let i = 0; i < 90; i++) { world.step(s, BTN.PRONE, 0); const h = heightOf(s.stance); expect(last - h).toBeLessThan(0.06); expect(h).toBeLessThanOrEqual(last + 1e-9); last = h; }
    expect(s.stance).toBe(2); expect(last).toBeLessThan(0.75);
    for (let i = 0; i < 90; i++) world.step(s, 0, 0);
    expect(s.stance).toBe(0);
  });
  it("does not stand up into a ceiling", () => {
    const low = { ...map, boxes: [{ x: 9, y: map.height(9, -2) + 1.6, z: -2, hx: 3, hy: 0.2, hz: 3, yaw: 0, c: 1, s: 0, mat: "planks" as const, tint: 0, vis: true, solid: true }], cyls: [] };
    const w = new World(low), s = flat();
    s.stance = 1;
    for (let i = 0; i < 60; i++) w.step(s, 0, 0);
    expect(s.stance).toBeGreaterThan(0.6);
    for (let i = 0; i < 400; i++) w.step(s, BTN.FWD, 0);
    expect(s.stance).toBe(0);
  });
  it("reads the stance out of the flags", () => { expect(stanceOf(0)).toBe(0); expect(stanceOf(FLAG.CROUCH)).toBe(1); expect(stanceOf(FLAG.PRONE)).toBe(2); });
  it("jumps through house windows, from outside and from inside", () => {
    // Every window opening is a gap in a wall, so look for frames and run at them.
    let tried = 0, through = 0;
    for (const w of all) for (const sill of w.map.boxes) {
      if (sill.solid || !sill.vis || Math.abs(sill.hy - 0.035) > 1e-6 || sill.hx < 0.6 && sill.hz < 0.6) continue;
      const lift = sill.y - w.map.height(sill.x, sill.z);
      if (lift < 0.8 || lift > 1.4 || tried > 120) continue;
      const alongX = sill.hx > sill.hz, n = alongX ? [sill.s, sill.c] : [sill.c, -sill.s];
      for (const side of [1, -1]) {
        const x = sill.x + n[0] * side * 1.7, z = sill.z + n[1] * side * 1.7, y = w.groundAt(x, z, sill.y - 0.3);
        const s = newMoveState(x, y, z); s.grounded = true;
        const yaw = Math.atan2(n[0] * side, n[1] * side);
        tried++;
        for (let i = 0; i < 90; i++) w.step(s, BTN.FWD | (i > 6 ? BTN.JUMP : 0), yaw);
        if (((s.x - sill.x) * n[0] + (s.z - sill.z) * n[1]) * side < -0.3) through++;
      }
    }
    process.stderr.write(JSON.stringify({ windows: tried, through }) + "\n");
    expect(tried).toBeGreaterThan(60); expect(through / tried).toBeGreaterThan(0.75);
  });
  it("hides crouched players in bushes and prone players in tall grass, never standing ones", () => {
    const b = map.bushes[0], t = map.tall[0];
    expect([0, 1, 2].map((s) => world.hidden(b, s))).toEqual([false, true, true]);
    const g = map.tall.find((q) => !map.bushes.some((k) => Math.hypot(k.x - q.x, k.z - q.z) < 3)) ?? t;
    expect([0, 1, 2].map((s) => world.hidden(g, s))).toEqual([false, false, true]);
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
        return world.boxes.some((b) => { if (b.soft) return false; const dx = px - b.x, dz = pz - b.z; return Math.abs(dx * b.c - dz * b.s) < b.hx - 0.01 && Math.abs(dx * b.s + dz * b.c) < b.hz - 0.01 && Math.abs(py - b.y) < b.hy - 0.01; });
      };
      for (let q = 0; q < t - 0.05; q += 0.2) expect(inside(q), `ray ${i} at ${q} of ${t}`).toBe(false);
    }
  });
  it("tells heads from bodies", () => {
    const p = { x: 0, y: 0, z: -10, stance: 0, yaw: 0 };
    expect(rayPlayer(p, 0, 1.64, 0, 0, 0, -1)?.head).toBe(true);
    expect(rayPlayer(p, 0, 1.0, 0, 0, 0, -1)?.head).toBe(false);
    expect(rayPlayer(p, 0, 2.2, 0, 0, 0, -1)).toBeNull();
    expect(rayPlayer({ ...p, stance: 1 }, 0, 1.64, 0, 0, 0, -1)).toBeNull();
  });
  it("only hits a prone player low down, and head first from the front", () => {
    const lying = (yaw: number) => ({ x: 0, y: 0, z: -10, stance: 2, yaw });
    expect(rayPlayer(lying(0), 0, 1.0, 0, 0, 0, -1)).toBeNull();
    // facing us
    expect(rayPlayer(lying(Math.PI), 0, 0.42, 0, 0, 0, -1)?.head).toBe(true);
    // feet towards us
    expect(rayPlayer(lying(0), 0, 0.25, 0, 0, 0, -1)?.head).toBe(false);
  });
  it("lets bullets, but not people, through fences", () => {
    const w = getWorld("valley"), f = w.boxes.find((b) => b.soft && Math.abs(b.y - b.hy - w.map.height(b.x, b.z)) < 0.6)!;
    const n = [f.s, f.c], y = f.y + f.hy - 0.15;
    expect(w.raycast(f.x + n[0] * 0.6, y, f.z + n[1] * 0.6, -n[0], 0, -n[1], 1.2)).toBeCloseTo(1.2);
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
  const ttk = (w: (typeof guns)[number], dist: number) => (Math.ceil(MAX_HP / (damageAt(w, dist) * w.pellets)) - 1) * w.interval;
  it("gives every class its own range to win at", () => {
    const best = (dist: number) => [...guns].filter((w) => w.range >= dist).sort((a, b) => ttk(a, dist) - ttk(b, dist))[0].cls;
    expect(["shotgun", "smg"]).toContain(best(6));
    for (const s of guns.filter((w) => w.cls === "sniper")) for (const c of guns.filter((w) => w.cls === "smg" || w.cls === "shotgun")) expect(damageAt(s, 150)).toBeGreaterThan(damageAt(c, 150) * c.pellets * 2);
    for (const w of guns) { expect(w.id in WEAPONS).toBe(true); expect(ttk(w, 5)).toBeLessThan(2600); expect(w.falloffEnd).toBeLessThanOrEqual(w.range); }
  });
  it("covers all seven classes", () => expect(new Set(guns.map((w) => w.cls)).size).toBe(7));
  it("starts every mode from settings that survive validation", () => {
    for (const m of Object.values(MODES)) { const d = defaultSettings(m.id); expect(mergeSettings(d, d)).toEqual(d); expect(allowedGuns(d).length).toBeGreaterThan(0); }
  });
  it("keeps the area inside whichever map is chosen", () => {
    const d = { ...defaultSettings("ffa"), area: 6 };
    expect(mergeSettings(d, { map: "urban" })).toMatchObject({ map: "urban", area: 0 });
    expect(mergeSettings({ ...d, map: "urban", area: 5 }, { area: 6 })).toMatchObject({ map: "urban", area: 5 });
  });
  it("lets an unarmoured player survive a few hits, but not a sniper to the head", () => {
    for (const w of guns) if (w.pellets === 1 && w.cls !== "sniper") expect(Math.ceil(MAX_HP / w.damage), w.id).toBeGreaterThanOrEqual(3);
    expect(WEAPONS.sniper.damage).toBeLessThan(MAX_HP); expect(WEAPONS.sniper.damage * WEAPONS.sniper.headMult).toBeGreaterThan(MAX_HP);
    for (const w of guns) expect(w.headMult).toBeGreaterThanOrEqual(1);
  });
  it("ignores malformed settings", () => {
    const d = defaultSettings("ffa");
    for (const bad of [null, 5, "x", [], { mode: "toString" }, { duration: NaN }, { weapons: 1 << 9 }, { area: 7 }, { map: "toString" }, { map: 3 }]) expect(mergeSettings(d, bad)).toEqual(d);
  });
});

describe("sights", () => {
  it("gives every weapon a default that it can mount, ordered by zoom", () => {
    for (const w of Object.values(WEAPONS)) {
      expect(w.sights, w.id).toContain(w.sight);
      const z = w.sights.map((s) => SIGHTS[s].zoom); expect(z, w.id).toEqual([...z].sort((a, b) => a - b));
    }
    for (const id of ["scout", "sniper"] as const) expect(WEAPONS[id].sights).toEqual(["x4", "x6", "x8"]);
  });
  it("magnifies by the number on the scope", () => {
    const half = (deg: number) => Math.tan((deg * Math.PI) / 360);
    for (const s of Object.values(SIGHTS)) expect(half(62) / half(zoomFov(62, s.zoom))).toBeCloseTo(s.zoom, 6);
  });
  it("stops at the ends, or goes round when asked to", () => {
    const w = WEAPONS.sniper;
    expect(stepSight(w, "x8", 1)).toBe("x8"); expect(stepSight(w, "x4", -1)).toBe("x4");
    expect(stepSight(w, "x8", 1, true)).toBe("x4"); expect(stepSight(w, "x4", 1)).toBe("x6");
  });
});
