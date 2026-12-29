import { describe, expect, it } from "vitest";
import {
  packBody, unpackBody, hasZombies, packZombies, unpackZombies, hitZombie, hitLamp, Z, clockText, dayAt, DARK, PALE, hasNight,
  BOT_SKILLS, SKILL_NOTES, maxBots, teamName, ARENA_IDS, ONE_TEAM, isCoop, MAX_PLAYERS, TEAM_NAMES, ISLE_SHIFT, royaleMaps, type Box, type MapId, sizesOf, SQUADS, mapsOf, rulesOf, BREATH_S, DROWN_DPS, GRID, SWIM_DEPTH, WATER_LEVEL, layoutOf, submerged, type MapSize, DOOR, THROWS, VEHICLES, VEHICLE_IDS, blastAt, canReach, driveSpeed, driveStep, exposure, nadeStep, newDrive, newHull, seatAt, setHull, smoked, throwFrom,
  DIAL, SIGHTS, dialZoom, nextMark, turnDial, zoomFov, BTN, GUNS, MODE, MODES, World, allowedGuns, damageAt, defaultSettings, mergeSettings, ZONE_SECONDS, ZONE_STAGES, zonePace, buildMap, planFlight, flightAt, spreadFor, heatNow, heatUp, recoilOf, nextTeam, seatTeam, teamGap, makeRng, newMoveState, type MoveState, pelletDirs, planZones, rayPlayer, MAPS, MAP_IDS, MAX_HP, getWorld, heightOf, stanceOf, FLAG, CROUCH_HEIGHT, WEAPONS, zoneAt, PLAYER_RADIUS, inRock, rayRock,
} from "../src";

const map = buildMap("island", "S");
const world = new World(map);
const EVERY = royaleMaps();
const all = EVERY.map(([id, size]) => getWorld(id, size));
/** An even, empty spot in the fort yard. */
const [FX, FZ] = [map.pois[0].x + 4, map.pois[0].z + 13];

describe("map", () => {
  it("is deterministic", () => {
    const b = buildMap("island", "S");
    expect(b.heights).toEqual(map.heights);
    expect(b.boxes.length).toBe(map.boxes.length);
    expect(b.trees).toEqual(map.trees);
  });
  it("is populated and surrounded by water", () => {
    console.log({ boxes: map.boxes.length, trees: map.trees.length, rocks: map.rocks.length, bushes: map.bushes.length, loot: map.lootSpots.length, max: Math.max(...map.heights) });
    expect(map.trees.length).toBeGreaterThan(600);
    expect(map.lootSpots.length).toBeGreaterThan(100);
    for (let a = 0; a < 6.28; a += 0.1) expect(map.height(Math.cos(a) * 400, Math.sin(a) * 400)).toBeLessThan(0);
  });
});

describe.each(EVERY)("%s %s", (id, size) => {
  const w = getWorld(id, size), m = w.map;
  it("is populated and named", () => {
    process.stderr.write(JSON.stringify({ id, size, boxes: m.boxes.length, solid: w.boxes.length, trees: m.trees.length, rocks: m.rocks.length, bushes: m.bushes.length, tall: m.tall.length, loot: m.lootSpots.length, top: Math.round(m.top) }) + "\n");
    expect(m.lootSpots.length).toBeGreaterThan(size === "S" ? 80 : 230);
    // items belong indoors
    for (const s of m.lootSpots) expect(w.raycast(s.x, s.y + 1.5, s.z, 0, 1, 0, 14, false), `${s.x.toFixed(0)},${s.z.toFixed(0)}`).toBeLessThan(14);
    expect(m.doors.length).toBeGreaterThan(50); expect(m.ladders.length).toBeGreaterThan(0); expect(m.parks.length).toBeGreaterThan(size === "S" ? 7 : 60);
    expect(m.pois.filter((p) => p.name && !p.big).map((p) => p.name)).toEqual(layoutOf(id, size).areas);
    expect(m.bushes.length + m.tall.length).toBeGreaterThan(150);
  });
  it("is an island: open sea all the way round, and most of it is land", () => {
    for (let a = 0; a < 6.28; a += 0.05) expect(m.height(Math.cos(a) * (m.radius + 6), Math.sin(a) * (m.radius + 6)), a.toFixed(2)).toBeLessThan(-1);
    let land = 0, n = 0;
    for (let x = -m.radius; x <= m.radius; x += 7) for (let z = -m.radius; z <= m.radius; z += 7) if (Math.hypot(x, z) < m.radius) { n++; if (m.height(x, z) > 0) land++; }
    expect(land / n).toBeGreaterThan(0.4);
    // and no circle: the shore is much further out in some directions than in others
    const out = Array.from({ length: 72 }, (_, i) => { let r = m.radius + 8; while (r > 20 && m.height(Math.cos(i / 11.46) * r, Math.sin(i / 11.46) * r) < 0.3) r -= 4; return r; });
    expect(Math.max(...out) / Math.min(...out)).toBeGreaterThan(1.3);
  });
  it("numbers what can break the same way on every computer", () => {
    const ids = [...new Set(m.boxes.filter((b) => b.weak).map((b) => b.weak))];
    expect(ids.length).toBeGreaterThan(20); expect(ids).toEqual(ids.map((_, i) => i + 1));
    expect(buildMap(id, size).boxes.map((b) => b.weak)).toEqual(m.boxes.map((b) => b.weak));
  });
  it("puts no loot inside walls or under floors", () => {
    const bad = m.lootSpots.filter((s) => Math.abs(w.groundAt(s.x, s.z, s.y + 0.7) - s.y) > 0.7 || w.boxes.some((b) => {
      const dx = s.x - b.x, dz = s.z - b.z;
      // An open door may swing over something on the floor.
      return b.leaf === undefined && Math.abs(dx * b.c - dz * b.s) < b.hx && Math.abs(dx * b.s + dz * b.c) < b.hz && s.y + 0.3 > b.y - b.hy && s.y + 0.3 < b.y + b.hy;
    }));
    expect(bad.map((s) => { const p = m.pois.reduce((a, q) => (Math.hypot(q.x - s.x, q.z - s.z) < Math.hypot(a.x - s.x, a.z - s.z) ? q : a)); return [p.name, +(s.x - p.x).toFixed(1), +s.y.toFixed(1), +(s.z - p.z).toFixed(1)]; })).toEqual([]);
  });
  it("lets nobody get stuck, whatever they press", () => {
    const rng = makeRng(77), stuck: unknown[] = [], w = getWorld(id, size).fork();
    w.resetDoors(1);
    let bad = 0;
    for (let p = 0; p < 90; p++) {
      const poi = m.pois[p % m.pois.length], s = newMoveState(poi.x + rng.range(-28, 28), m.top + 30, poi.z + rng.range(-28, 28));
      let yaw = rng.range(0, 6), b: number = BTN.FWD;
      for (let i = 0; i < 900; i++) {
        if (i % 40 === 0) { yaw += rng.range(-1.5, 1.5); const st = rng.next(); b = BTN.FWD | (rng.chance(0.6) ? BTN.SPRINT : 0) | (rng.chance(0.45) ? BTN.JUMP : 0) | (st < 0.15 ? BTN.CROUCH : st < 0.3 ? BTN.PRONE : 0); }
        w.step(s, b, yaw);
        if (s.y < m.height(s.x, s.z) - 1e-3) bad++;
        for (const i of w.near(s.x, s.z)) {
          const bx = w.boxes[i];
          if (bx.door !== undefined) continue;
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
  it("parachutes down onto land or into the sea and stays there", () => {
    for (let i = 0; i < 6; i++) {
      const f = planFlight(makeRng(i), map.radius, 0), p = flightAt(f, f.ms * (i / 5)), s = newMoveState(p.x, p.y, p.z, MODE.FREEFALL);
      let steps = 0;
      while (s.mode !== MODE.GROUND && steps < 60 * 40) { world.step(s, BTN.FWD, i); steps++; }
      expect(steps / 60).toBeGreaterThan(6);
      expect(steps / 60).toBeLessThan(26);
      expect(s.grounded || s.swim).toBe(true);
    }
  });
  it("flies every plane across the middle of the map and ends over it", () => {
    for (let i = 0; i < 40; i++) for (const r of [map.radius, 250]) {
      const f = planFlight(makeRng(i), r, 1000), a = flightAt(f, 1000), b = flightAt(f, 1000 + f.ms), len = Math.hypot(b.x - a.x, b.z - a.z);
      expect(Math.hypot(a.x, a.z)).toBeLessThan(r); expect(Math.hypot(b.x, b.z)).toBeLessThan(r * 0.9);
      expect(len).toBeGreaterThan(r * 1.5); expect(f.ms).toBeGreaterThan(12000); expect(f.ms).toBeLessThan(45000);
      const off = Math.abs(a.x * (b.z - a.z) - a.z * (b.x - a.x)) / len; expect(off).toBeLessThan(r * 0.31);
      const s = newMoveState(a.x, a.y, a.z, MODE.PLANE); world.step(s, BTN.FWD | BTN.JUMP, 1); expect([s.x, s.y, s.z]).toEqual([a.x, a.y, a.z]);
    }
  });
  it("glides further than it dives, and opens the parachute early only on a fresh press", () => {
    const world = getWorld("island", "L"), fall = (b: (n: number) => number) => { const s = newMoveState(0, 345, 0, MODE.FREEFALL); s.cool = 0.3; let n = 0, open = 0; while (s.mode !== MODE.GROUND && n < 60 * 90) { world.step(s, b(n), 0); n++; if (!open && s.mode === MODE.CHUTE) open = s.y; } return { far: Math.hypot(s.x, s.z), t: n / 60, open }; };
    const dive = fall(() => 0), glide = fall(() => BTN.FWD), held = fall(() => BTN.JUMP), early = fall((n) => (n > 60 && n < 64 ? BTN.FWD | BTN.JUMP : BTN.FWD));
    expect(glide.far).toBeGreaterThan(250); expect(dive.t).toBeLessThan(glide.t); expect(held.open).toBeLessThan(150); expect(early.open).toBeGreaterThan(290); expect(early.far).toBeGreaterThan(glide.far * 1.3);
  });
  it("tires after half a minute of running, gently, and recovers faster than it tired", () => {
    const w = getWorld("urban", "L"), s = newMoveState(0, 0, 0); s.grounded = true;
    const flat = { x: 0, z: 0 }; let fresh = 0;
    // Only the clock matters here, so the runner is put back whenever they get far.
    const run = (b: number, sec: number) => { for (let i = 0; i < sec * 60; i++) { if (Math.hypot(s.x - flat.x, s.z - flat.z) > 6) { s.x = flat.x; s.z = flat.z; } s.y = w.map.height(s.x, s.z); w.step(s, b, 0); } return Math.hypot(s.vx, s.vz); };
    fresh = run(BTN.FWD | BTN.SPRINT, 10); expect(fresh).toBeGreaterThan(6); expect(s.worn).toBeLessThan(0.5);
    const late = run(BTN.FWD | BTN.SPRINT, 40); expect(s.worn).toBe(1); expect(late).toBeGreaterThan(fresh * 0.88); expect(late).toBeLessThan(fresh * 0.95);
    run(BTN.FWD, 4); expect(s.worn).toBeLessThan(0.8); run(0, 8); expect(s.worn).toBeLessThan(0.05);
    expect(run(BTN.FWD | BTN.SPRINT, 1)).toBeGreaterThan(6);
  });
  it("goes slower sideways, backwards and at a slant than straight ahead", () => {
    const go = (b: number) => { const s = newMoveState(FX, map.height(FX, FZ), FZ); s.grounded = true; let v = 0; for (let i = 0; i < 40; i++) { world.step(s, b, Math.PI); v = Math.max(v, Math.hypot(s.vx, s.vz)); } return v; };
    const walk = go(BTN.FWD), run = go(BTN.FWD | BTN.SPRINT), slant = go(BTN.FWD | BTN.RIGHT | BTN.SPRINT);
    for (const b of [BTN.LEFT, BTN.RIGHT, BTN.BACK, BTN.BACK | BTN.LEFT]) for (const s of [0, BTN.SPRINT]) expect(go(b | s)).toBeCloseTo(walk * 0.75, 1);
    expect(slant).toBeLessThan(run * 0.95); expect(slant).toBeGreaterThan(walk);
  });
  it("sprints faster than it walks and jumps about a metre", () => {
    // flat spot: fort yard
    const run = (b: number) => { const s = newMoveState(FX, map.height(FX, FZ), FZ); s.grounded = true; const z = s.z; for (let i = 0; i < 60; i++) world.step(s, b, Math.PI); return Math.abs(s.z - z); };
    const w = run(BTN.FWD), sp = run(BTN.FWD | BTN.SPRINT);
    expect(w).toBeGreaterThan(3.8); expect(sp).toBeGreaterThan(w * 1.3);
    const s = newMoveState(FX, map.height(FX, FZ), FZ); s.grounded = true; const y = s.y; let top = 0;
    for (let i = 0; i < 60; i++) { world.step(s, i < 3 ? BTN.JUMP : 0, 0); top = Math.max(top, s.y - y); }
    expect(top).toBeGreaterThan(1); expect(top).toBeLessThan(1.4);
  });
  it("climbs the watchtower stairs", () => {
    const t = map.lootSpots.find((l) => Math.abs(l.y - (map.height(map.pois[0].x, map.pois[0].z) + 5.1)) < 0.01 && l.x > map.pois[0].x + 35)!;
    const s = newMoveState(t.x - 11, map.height(t.x - 11, t.z), t.z - 0.3);
    for (let i = 0; i < 240; i++) world.step(s, BTN.FWD, -Math.PI / 2);
    expect(s.y).toBeGreaterThan(t.y - 0.2);
  });
});

describe("stances", () => {
  const flat = () => { const s = newMoveState(FX, map.height(FX, FZ), FZ); s.grounded = true; return s; };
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
    const low = { ...map, boxes: [{ x: FX, y: map.height(FX, FZ) + 1.6, z: FZ, hx: 3, hy: 0.2, hz: 3, yaw: 0, c: 1, s: 0, mat: "planks" as const, tint: 0, vis: true, solid: true }], cyls: [] };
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
      if (sill.solid || !sill.vis || Math.abs(sill.hy - 0.0425) > 1e-6 || sill.hx < 0.6 && sill.hz < 0.6) continue;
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
        return world.boxes.some((b) => { if (b.soft || b.leaf !== undefined) return false; const dx = px - b.x, dz = pz - b.z; return Math.abs(dx * b.c - dz * b.s) < b.hx - 0.01 && Math.abs(dx * b.s + dz * b.c) < b.hz - 0.01 && Math.abs(py - b.y) < b.hy - 0.01; });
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
    const w = getWorld("valley", "S"), f = w.boxes.find((b) => b.soft && Math.abs(b.y - b.hy - w.map.height(b.x, b.z)) < 0.6)!;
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

it("has a grid that covers each map, and a large map 1500 m across", () => {
  for (const w of all) { const { span, half, n, cell } = w.map.grid; expect(cell * (n - 1)).toBeCloseTo(span, 6); expect(half * 2).toBe(span); for (let v = -half; v <= half; v += cell) for (const [x, z] of [[v, -half], [v, half], [-half, v], [half, v]]) if (w.map.height(x, z) > -4) throw new Error(`${w.map.key} runs off its grid at ${x},${z}`); expect(GRID[w.map.size].span).toBe(span); }
  for (const id of MAP_IDS) { const l = getWorld(id, "L").map.radius, s = getWorld(id, "S").map.radius; expect(l).toBeGreaterThan(720); expect(l).toBeLessThan(960); expect(s).toBeGreaterThan(230); expect(s).toBeLessThan(320); }
});

it("adds a north island to the large Military Island without changing anything on it", () => {
  const l = getWorld("island", "L").map, xl = getWorld("island", "XL").map, dz = ISLE_SHIFT, g = xl.grid;
  // Three of the places that stand only once move to the north island, so what stood in their way is back.
  const north = ["Airport", "Prison", "School"], gone = l.pois.filter((p) => north.includes(p.name)), key = (x: number, y: number, z: number) => `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
  const away = (x: number, z: number) => gone.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + 60) && !l.roads.some((r) => gone.some((p) => Math.hypot(r[0][0] - p.x, r[0][1] - p.z) < p.r + 4) && r.some(([a, c]) => Math.hypot(a - x, c - z) < 30));
  const there = new Set(xl.boxes.map((b) => key(b.x, b.y, b.z - dz))), old = l.boxes.filter((b) => away(b.x, b.z));
  expect(old.length).toBeGreaterThan(l.boxes.length * 0.6); const lost = old.filter((b) => !there.has(key(b.x, b.y, b.z)));
  // Every named place is the same to the last box. A crate or two in the lone places may differ.
  expect(lost.filter((b) => l.pois.some((p) => p.name && !p.big && Math.hypot(p.x - b.x, p.z - b.z) < p.r - 4)).length).toBe(0); expect(lost.length / old.length).toBeLessThan(0.1);
  const places = l.pois.filter((p) => !north.includes(p.name)); expect(gone.length).toBe(3);
  expect(xl.pois.slice(0, places.length).map((p) => [p.name, p.x, +(p.z - dz).toFixed(6)])).toEqual(places.map((p) => [p.name, p.x, +p.z.toFixed(6)]));
  // the ground too, apart from the two new roads
  let off = 0, land = 0; for (let x = -800; x < 800; x += 3.2) for (let z = -800; z < 800; z += 3.2) if (l.height(x, z) > 0.5 && away(x, z)) { land++; if (Math.abs(l.height(x, z) - xl.height(x, z + dz)) > 0.01) off++; }
  expect(off / land).toBeLessThan(0.02);
  // three islands: without the bridges there is no way on foot between them
  const of = new Int8Array(g.n * g.n), sizes: number[] = [];
  for (let s = 0; s < of.length; s++) if (!of[s] && xl.heights[s] > 0) { const id = sizes.length + 1, todo = [s]; let k = 0; of[s] = id; while (todo.length) { const c = todo.pop()!; k++; for (const d of [1, -1, g.n, -g.n]) if (!of[c + d] && xl.heights[c + d] > 0) { of[c + d] = id; todo.push(c + d); } } sizes.push(k * g.cell * g.cell); if (sizes.length > 120) break; }
  const big = sizes.filter((a) => a > 50000); expect(big.length).toBe(3); expect(Math.max(...sizes.filter((a) => a <= 50000), 0)).toBeLessThan(4000);
  const at = (x: number, z: number) => of[Math.round((z + g.half) / g.cell) * g.n + Math.round((x + g.half) / g.cell)];
  for (const b of xl.bridges) expect(at(b.ax - (b.bx - b.ax) * 0.1, b.az - (b.bz - b.az) * 0.1)).not.toBe(at(b.bx + (b.bx - b.ax) * 0.1, b.bz + (b.bz - b.az) * 0.1));
});
it("has no two surfaces in one plane that would flicker through each other", () => {
  for (const key of ["ruins-A", "town-A", "island-XL"]) {
    const [id, size] = key.split("-") as [MapId, MapSize], cells = new Map<string, Box[]>(), bad: string[] = [];
    // bridge piers end inside the deck, where nobody can see them
    const seen = new Set<string>(), V = getWorld(id, size).map.boxes.filter((b) => b.vis && b.hx * b.hz > 0.5 && b.mat !== "concrete");
    V.forEach((b) => { const r = Math.hypot(b.hx, b.hz); for (let x = Math.floor((b.x - r) / 8); x <= (b.x + r) / 8; x++) for (let z = Math.floor((b.z - r) / 8); z <= (b.z + r) / 8; z++) { const k = `${x},${z},${Math.round((b.y + b.hy) * 20)}`, c = cells.get(k); if (c) c.push(b); else cells.set(k, [b]); } });
    for (const c of cells.values()) for (let i = 0; i < c.length; i++) for (let j = 0; j < i; j++) {
      const [p, q] = [c[i], c[j]].sort((a, b) => a.hx * a.hz - b.hx * b.hz); if (Math.abs(p.y + p.hy - q.y - q.hy) > 0.004 || (p.mat === q.mat && p.tint === q.tint)) continue;
      let hit = 0; for (let u = -0.9; u < 1; u += 0.2) for (let v = -0.9; v < 1; v += 0.2) { const lx = u * p.hx, lz = v * p.hz, x = p.x + lx * p.c + lz * p.s - q.x, z = p.z - lx * p.s + lz * p.c - q.z; if (Math.abs(x * q.c - z * q.s) < q.hx - 0.01 && Math.abs(x * q.s + z * q.c) < q.hz - 0.01) hit++; }
      const area = (hit / 100) * 4 * p.hx * p.hz, k = `${key}: ${p.mat} ${area.toFixed(1)} m2 at ${p.x.toFixed(0)},${(p.y + p.hy).toFixed(1)},${p.z.toFixed(0)}`; if (area > 1.5 && !seen.has(k)) { seen.add(k); bad.push(k); }
    }
    expect(bad.join("; ")).toBe("");
  }
});

/** Yaw that walks from one point to another. */
const toward = (ax: number, az: number, bx: number, bz: number) => Math.atan2(-(bx - ax), -(bz - az));
const rivers = all.filter((w) => w.map.bridges.length);
describe("rivers and bridges", () => {
  it("runs through every large map", () => expect(rivers.map((w) => w.map.id)).toEqual(expect.arrayContaining([...MAP_IDS])));
  it("has two bridges on each, well apart, and two more to the north island of the extra large map", () => { for (const w of rivers) { const b = w.map.bridges; expect(b.length, w.map.key).toBe(w.map.size === "XL" ? 4 : 2); for (let i = 0; i < b.length; i += 2) expect(Math.hypot(b[i].ax - b[i + 1].ax, b[i].az - b[i + 1].az), w.map.key).toBeGreaterThan(w.map.radius * 0.4); } });
  it("is deep, and takes a while to swim across", () => {
    for (const w of rivers) {
      // straight across, a few metres beside each bridge
      const took = w.map.bridges.map((b) => {
        const l = Math.hypot(b.bx - b.ax, b.bz - b.az), dx = (b.bx - b.ax) / l, dz = (b.bz - b.az) / l;
        let wide = 0, deep = 0;
        for (let t = 0; t <= l; t += 0.5) { const h = w.map.height(b.ax + dx * t - dz * 14, b.az + dz * t + dx * 14); deep = Math.min(deep, h); if (h < -SWIM_DEPTH) wide += 0.5; }
        return [wide, -deep];
      });
      process.stderr.write(JSON.stringify({ river: w.map.key, bridges: w.map.bridges.map((b) => Math.round(Math.hypot(b.bx - b.ax, b.bz - b.az))), wide: took.map((t) => Math.round(t[0])), deep: took.map((t) => +t[1].toFixed(1)) }) + "\n");
      const wide = took.map((t) => t[0]).sort((a, b) => a - b)[took.length >> 1], deep = Math.max(...took.map((t) => t[1]));
      if (w.map.size !== "S") { expect(wide / 2.2, w.map.key).toBeGreaterThan(20); expect(deep, w.map.key).toBeGreaterThan(5); } else { expect(wide / 2.2, w.map.key).toBeGreaterThan(8); expect(deep, w.map.key).toBeGreaterThan(3); }
    }
  });
  it("has no drop at either end of a bridge", () => {
    for (const w of rivers) for (const b of w.map.bridges) { const l = Math.hypot(b.bx - b.ax, b.bz - b.az), dx = (b.bx - b.ax) / l, dz = (b.bz - b.az) / l; for (const [x, z, s] of [[b.ax, b.az, -1], [b.bx, b.bz, 1]]) for (let t = 0, h = b.y; t <= 16; t += 1) { const g = w.map.height(x + dx * t * s, z + dz * t * s); expect(Math.abs(g - h), `${w.map.key} ${x.toFixed(0)},${z.toFixed(0)} ${t}`).toBeLessThan(0.75); h = g; } }
  });
  it("can be crossed on foot on every bridge, without getting wet", () => {
    for (const w of rivers) for (const b of w.map.bridges) {
      const l = Math.hypot(b.bx - b.ax, b.bz - b.az), dx = (b.bx - b.ax) / l, dz = (b.bz - b.az) / l, s = newMoveState(b.ax - dx * 8, 0, b.az - dz * 8);
      s.y = w.groundAt(s.x, s.z, w.map.height(s.x, s.z) + 2); s.grounded = true;
      let low = 99, k = 0;
      for (; k < 60 * 60 && (s.x - b.ax) * dx + (s.z - b.az) * dz < l + 6; k++) { w.step(s, BTN.FWD | BTN.SPRINT, toward(s.x, s.z, b.bx + dx * 12, b.bz + dz * 12)); low = Math.min(low, s.y); expect(s.swim).toBe(false); }
      expect((s.x - b.ax) * dx + (s.z - b.az) * dz, `${w.map.key} ${b.ax.toFixed(0)},${b.az.toFixed(0)}`).toBeGreaterThan(l + 5); expect(low, w.map.key).toBeGreaterThan(0.3);
    }
  });
  it("can be crossed by every vehicle, both ways", () => {
    for (const w of rivers) for (const b of w.map.bridges) for (const id of VEHICLE_IDS) for (const back of [false, true]) {
      const [ax, az, bx, bz] = back ? [b.bx, b.bz, b.ax, b.az] : [b.ax, b.az, b.bx, b.bz], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, def = VEHICLES[id], x = ax - dx * 5, z = az - dz * 5;
      const d = newDrive(x, w.groundAt(x, z, w.map.height(x, z) + 2) + 0.1, z, toward(ax, az, bx, bz)), hull = newHull(), room = w.fork(); room.movers.push(hull);
      const along = () => (d.x - ax) * dx + (d.z - az) * dz;
      for (let k = 0; k < 60 * 45 && along() < l + 2; k++) {
        const off = Math.atan2(Math.sin(toward(d.x, d.z, bx + dx * 14, bz + dz * 14) - d.yaw), Math.cos(toward(d.x, d.z, bx + dx * 14, bz + dz * 14) - d.yaw));
        driveStep(room, d, def, BTN.FWD | (off > 0.03 ? BTN.LEFT : off < -0.03 ? BTN.RIGHT : 0), true, hull); setHull(hull, d, def);
      }
      expect(along(), `${w.map.key} ${id} ${back} ${b.ax.toFixed(0)},${b.az.toFixed(0)}`).toBeGreaterThan(l);
    }
  });
});

describe("swimming", () => {
  const w = getWorld("valley", "L"), b = w.map.bridges[0], l = Math.hypot(b.bx - b.ax, b.bz - b.az), dx = (b.bx - b.ax) / l, dz = (b.bz - b.az) / l;
  /** the middle of the river, clear of the bridge */
  const X = (b.ax + b.bx) / 2 - dz * 30, Z = (b.az + b.bz) / 2 + dx * 30;
  const afloat = () => { const s = newMoveState(X, 4, Z); for (let i = 0; i < 240; i++) w.step(s, 0, 0); return s; };
  it("breaks a fall, then floats with the head above water", () => {
    const s = newMoveState(X, 30, Z); let hard = 0;
    for (let i = 0; i < 400; i++) { w.step(s, 0, 0); hard = Math.max(hard, s.impact); }
    expect(hard).toBeLessThan(1); expect(s.swim).toBe(true); expect(submerged(s)).toBe(false); expect(s.y + heightOf(0)).toBeGreaterThan(WATER_LEVEL + 0.2); expect(s.air).toBe(BREATH_S);
  });
  it("is slower than walking, and gets across and out on the other side", () => {
    const s = newMoveState(b.ax - dz * 30, 0, b.az + dx * 30); s.y = w.groundAt(s.x, s.z, 5); s.grounded = true;
    let wet = 0, k = 0, last = s.x; const yaw = Math.atan2(-dx, -dz);
    for (; k < 60 * 120; k++) { last = s.x; w.step(s, BTN.FWD, yaw); if (s.swim) wet++; if (wet && !s.swim && s.grounded && s.y > 0.3) break; expect(Math.abs(s.x - last)).toBeLessThan(0.1); }
    expect(wet / 60).toBeGreaterThan(20); expect(s.y).toBeGreaterThan(0.3); expect(s.swim).toBe(false);
  });
  it("dives to the bed, uses up the air and gets it back at the surface", () => {
    const s = afloat(), bed = w.map.height(s.x, s.z);
    expect(bed).toBeLessThan(-5);
    for (let i = 0; i < 60 * 6; i++) w.step(s, BTN.CROUCH, 0);
    expect(submerged(s)).toBe(true); expect(s.y).toBeLessThan(bed + 0.6); expect(s.air).toBeLessThan(BREATH_S - 4);
    for (let i = 0; i < 60 * BREATH_S; i++) w.step(s, BTN.CROUCH, 0);
    expect(s.air).toBe(0);
    let up = 0; for (; up < 600 && submerged(s); up++) w.step(s, BTN.JUMP, 0);
    expect(up / 60).toBeLessThan(6);
    for (let i = 0; i < 60 * 5; i++) w.step(s, 0, 0);
    expect(s.air).toBe(BREATH_S); expect(MAX_HP / DROWN_DPS).toBeGreaterThan(4);
  });
  it("comes up by itself when nothing is pressed", () => { const s = afloat(); for (let i = 0; i < 120; i++) w.step(s, BTN.CROUCH, 0); for (let i = 0; i < 420; i++) w.step(s, 0, 0); expect(submerged(s)).toBe(false); });
});

describe("edge of the map", () => {
  it("has a few lone posts with loot near the border", () => {
    for (const w of all) {
      // loot far out and away from every named place, counted by the building it belongs to
      const { radius, pois, lootSpots, key, size } = w.map, posts: { x: number; z: number }[] = [];
      for (const s of lootSpots) if (Math.hypot(s.x, s.z) > radius * 0.62 && pois.every((p) => Math.hypot(s.x - p.x, s.z - p.z) > p.r + 8) && posts.every((p) => Math.hypot(p.x - s.x, p.z - s.z) > 40)) posts.push(s);
      process.stderr.write(JSON.stringify({ key, posts: posts.length }) + "\n");
      expect(posts.length, key).toBeGreaterThanOrEqual(size === "S" ? 1 : 3);
    }
  });
});

describe("small places between the named ones", () => {
  it("are spread over every map with open country, clear of each other, the named places and the water", () => {
    for (const w of all) {
      const { sites, pois, key, radius, size } = w.map;
      if (key === "urban-S") { expect(sites.length).toBe(0); continue; }
      expect(sites.length, key).toBeGreaterThanOrEqual(size === "S" ? 4 : 34);
      expect(new Set(sites.map((s) => s.kind)).size, key).toBeGreaterThanOrEqual(size === "S" ? 5 : 12);
      expect(sites.some((s) => s.kind === "cave"), key).toBe(true);
      sites.forEach((s, i) => {
        expect(Math.hypot(s.x, s.z) + s.r, key).toBeLessThan(radius);
        expect(w.map.height(s.x, s.z), key).toBeGreaterThan(0.5);
        for (const p of pois) expect(Math.hypot(p.x - s.x, p.z - s.z), `${key} ${s.kind} ${p.name}`).toBeGreaterThan((p.big ? p.r - 14 : p.r) + s.r);
        for (const q of sites.slice(i + 1)) expect(Math.hypot(q.x - s.x, q.z - s.z), `${key} ${s.kind} ${q.kind}`).toBeGreaterThan(q.r + s.r);
      });
      // A quarter of a large map is never left empty. A big place takes the ground of several small ones.
      if (size === "L") for (const a of [0, 1, 2, 3]) expect([...sites, ...pois.filter((p) => p.big).flatMap((p) => [p, p, p])].filter((s) => Math.floor((Math.atan2(s.z, s.x) / Math.PI) * 2 + 2) % 4 === a).length, key).toBeGreaterThan(4);
    }
  });
  it("lets a player walk through every temple, amphitheatre, wreck and underground bunker", () => {
    const WAYS: Record<string, [number, number][]> = {
      temple: [[-14, 0], [-6, 0], [-1.75, 1.2], [-1.8, 5], [0, 7.4], [-1.8, 5], [0.6, 1], [6, 0], [13, 0]],
      arena: [[16.4, 0], [9, 0], [2, -1.9], [-2, -1.9], [-9, 0], [-16.4, 0]],
      underground: [[12, 4.1], [8.4, 4.1], [4.2, 4.1], [3.9, -0.6], [2, -0.6], [-2, 0.6], [-4, 0.6], [-4.1, -4.1], [-8.4, -4.1], [-12, -4.1]],
      wreck: [[-3.2, 0.2], [0, 0], [3, 0.1], [6.6, 0]],
    }, seen: Record<string, number> = {};
    for (const w of all) for (const c of w.map.sites) {
      const way = WAYS[c.kind]; if (!way) continue;
      const mine = w.fork(), at = ([x, z]: [number, number]) => [c.x + x * Math.cos(c.yaw) + z * Math.sin(c.yaw), c.z - x * Math.sin(c.yaw) + z * Math.cos(c.yaw)], [x0, z0] = at(way[0]), s = newMoveState(x0, 0, z0);
      s.y = mine.groundAt(x0, z0, w.map.height(x0, z0) + (c.kind === "underground" ? 3 : 0.5)); s.grounded = true; const start = s.y; let low = s.y;
      for (const p of way.slice(1)) {
        const [tx, tz] = at(p); let t = 0;
        for (; t < 700 && Math.hypot(tx - s.x, tz - s.z) > 0.5; t++) mine.step(s, BTN.FWD, Math.atan2(-(tx - s.x), -(tz - s.z)));
        expect(t, `${w.map.key} ${c.kind} at ${c.x.toFixed()},${c.z.toFixed()} to ${p}`).toBeLessThan(700); low = Math.min(low, s.y);
      }
      if (c.kind === "underground") { expect(start - low).toBeGreaterThan(3); expect(s.y).toBeGreaterThan(low + 3); }
      seen[c.kind] = (seen[c.kind] ?? 0) + 1;
    }
    process.stderr.write(JSON.stringify(seen) + "\n");
    for (const k of Object.keys(WAYS)) expect(seen[k], k).toBeGreaterThan(5);
    for (const w of all) if (w.map.size === "L") for (const k of Object.keys(WAYS)) expect(w.map.sites.some((s) => s.kind === k), `${w.map.key} has no ${k}`).toBe(true);
  });
  it("lets a player climb the great stair of a temple", () => {
    for (const w of all) for (const c of w.map.sites.filter((s) => s.kind === "temple")) {
      const at = (x: number, z: number) => [c.x + x * Math.cos(c.yaw) + z * Math.sin(c.yaw), c.z - x * Math.sin(c.yaw) + z * Math.cos(c.yaw)], [x0, z0] = at(0, -16.4), s = newMoveState(x0, w.map.height(x0, z0), z0), y = s.y, [tx, tz] = at(0, 0); s.grounded = true;
      for (let t = 0; t < 600 && Math.hypot(tx - s.x, tz - s.z) > 0.5; t++) w.step(s, BTN.FWD, Math.atan2(-(tx - s.x), -(tz - s.z)));
      expect(s.y - y, w.map.key).toBeGreaterThan(7);
    }
  });
  it("lets a player run in at one end of a cave, past the chamber and out at the other", () => {
    let caves = 0;
    for (const w of all) for (const c of w.map.sites.filter((s) => s.kind === "cave")) {
      const at = (x: number, z: number) => [c.x + x * Math.cos(c.yaw) + z * Math.sin(c.yaw), c.z - x * Math.sin(c.yaw) + z * Math.cos(c.yaw)], [x0, z0] = at(-10.5, 0), s = newMoveState(x0, w.map.height(x0, z0), z0);
      let inside = false;
      for (const [lx, lz] of [[-6, 0.4], [-0.5, 1], [0.6, 4.4], [2, 0.6], [4.2, -2], [4.3, -10]]) {
        const [tx, tz] = at(lx, lz);
        let t = 0;
        for (; t < 600 && Math.hypot(tx - s.x, tz - s.z) > 0.5; t++) w.step(s, BTN.FWD, Math.atan2(-(tx - s.x), -(tz - s.z)));
        expect(t, `${w.map.key} cave at ${c.x.toFixed()},${c.z.toFixed()} to ${lx},${lz}`).toBeLessThan(600);
        if (lx === 0.6) inside = w.raycast(s.x, s.y + 1.2, s.z, 0, 1, 0, 4, false) < 4;
      }
      expect(inside).toBe(true); caves++;
    }
    expect(caves).toBeGreaterThan(12);
  });
});

describe("weapons and modes", () => {
  const guns = GUNS.map((g) => WEAPONS[g]);
  const ttk = (w: (typeof guns)[number], dist: number) => (Math.ceil(MAX_HP / (damageAt(w, dist) * w.pellets)) - 1) * w.interval;
  it("gives every class its own range to win at", () => {
    const best = (dist: number) => [...guns].filter((w) => w.range >= dist).sort((a, b) => ttk(a, dist) - ttk(b, dist))[0].cls;
    expect(["shotgun", "smg"]).toContain(best(6));
    for (const s of guns.filter((w) => w.cls === "sniper")) for (const c of guns.filter((w) => w.cls === "smg" || w.cls === "shotgun")) expect(damageAt(s, 150)).toBeGreaterThan(damageAt(c, 150) * c.pellets * 2);
    for (const w of guns) { expect(w.id in WEAPONS).toBe(true); expect(ttk(w, 5)).toBeLessThan(4300); expect(w.falloffEnd).toBeLessThanOrEqual(w.range); }
  });
  it("makes shotguns deadly up close and weak at a distance, and loads assault rifles in under two seconds", () => {
    for (const w of guns.filter((q) => q.cls === "shotgun")) { expect(damageAt(w, 4) * w.pellets).toBeGreaterThan(MAX_HP / 2); expect(damageAt(w, 30) * w.pellets).toBeLessThan(MAX_HP / 7); }
    expect(damageAt(WEAPONS.shotgun, 4) * WEAPONS.shotgun.pellets).toBeGreaterThan(MAX_HP);
    for (const w of guns.filter((q) => q.cls === "assault")) expect(w.reloadMs).toBeLessThan(2000);
  });
  it("covers all seven classes", () => expect(new Set(guns.map((w) => w.cls)).size).toBe(7));
  it("starts every mode from settings that survive validation", () => {
    for (const m of Object.values(MODES)) { const d = defaultSettings(m.id); expect(mergeSettings(d, d)).toEqual(d); expect(allowedGuns(d).length).toBeGreaterThan(0); }
  });
  it("closes the classic zone in the 15 to 25 minutes the host picked, and in 30 on the extra large map", () => {
    const xl = defaultSettings("classic"); expect(xl).toMatchObject({ map: "island", size: "XL", duration: 30 }); expect(mergeSettings(xl, { duration: 15 }).duration).toBe(30); expect(mergeSettings(xl, { map: "valley" })).toMatchObject({ size: "L", duration: 25 });
    const d = mergeSettings(xl, { size: "L" }); expect(d.duration).toBe(25); expect(mergeSettings(d, { size: "XL" }).duration).toBe(30); expect(mergeSettings(d, { duration: 30 }).duration).toBe(25); expect(d.squad).toBe(4); expect(rulesOf(d).teams).toBe(true);
    for (const duration of [15, 20, 25]) { const s = mergeSettings(d, { duration }); expect(s.duration).toBe(duration); expect((zonePace(s) * ZONE_SECONDS) / 60).toBeCloseTo(duration, 6); }
    expect(mergeSettings(d, { duration: 5 }).duration).toBe(25);
    expect(mergeSettings(defaultSettings("hold"), { target: 150 }).target).toBe(150); expect(mergeSettings(defaultSettings("hold"), { target: 0 }).target).toBe(100);
  });
  it("gives every mode its own maps", () => {
    for (const m of Object.values(MODES)) for (const id of [...MAP_IDS, ...ARENA_IDS]) {
      const s = mergeSettings(defaultSettings(m.id), { map: id }); expect(mapsOf(m.id)).toContain(s.map); expect(s.map === id).toBe(mapsOf(m.id).includes(id)); expect(s.size === "A").toBe(!m.royale);
    }
    const big = mergeSettings(defaultSettings("classic"), { map: "desert", size: "S" }); expect([big.map, big.size]).toEqual(["desert", "S"]);
    expect(mergeSettings(big, { size: "A" }).size).toBe("S"); expect(mergeSettings(mergeSettings(big, { mode: "tdm" }), { mode: "classic" }).size).toBe("XL"); expect(MODES.hold.endless).toBe(true); expect(mergeSettings(defaultSettings("hold"), { duration: 15 }).duration).toBe(0);
  });
  it("lets an unarmoured player survive a few hits, but not a sniper to the head", () => {
    for (const w of guns) if (w.pellets === 1 && w.cls !== "sniper") expect(Math.ceil(MAX_HP / w.damage), w.id).toBeGreaterThanOrEqual(3);
    expect(WEAPONS.sniper.damage).toBeLessThan(MAX_HP); expect(WEAPONS.sniper.damage * WEAPONS.sniper.headMult).toBeGreaterThan(MAX_HP);
    for (const w of guns) expect(w.headMult).toBeGreaterThanOrEqual(1);
  });
  it("ignores malformed settings", () => {
    const d = defaultSettings("survival");
    for (const bad of [null, 5, "x", [], { mode: "toString" }, { duration: NaN }, { squad: 7 }, { size: "XL" }, { map: "toString" }, { map: 3 }]) expect(mergeSettings(d, bad)).toEqual(d);
  });
});

describe("sights", () => {
  it("gives every weapon one sight: zoom scopes to snipers, 4x to marksmen, small ones to the rest, and pistols none", () => {
    for (const w of Object.values(WEAPONS)) {
      const s = SIGHTS[w.sight];
      expect("sights" in w, w.id).toBe(false); expect(!!s.max, w.id).toBe(w.cls === "sniper");
      if (w.cls === "pistol") expect(w.sight).toBe("iron"); else if (w.cls !== "sniper") expect(s.zoom, w.id).toBeLessThanOrEqual(w.cls === "dmr" ? 4 : 2);
    }
    expect([SIGHTS.vario.zoom, SIGHTS.vario.max]).toEqual([2, 8]);
  });
  it("magnifies by the number on the scope", () => {
    const half = (deg: number) => Math.tan((deg * Math.PI) / 360);
    for (const s of Object.values(SIGHTS)) expect(half(62) / half(zoomFov(62, s.zoom))).toBeCloseTo(s.zoom, 6);
  });
  it("turns the dial from 2 to 8, stops at the ends, goes round by marks, and shows more than the number at the top", () => {
    let m = 2; for (let i = 0; i < 12; i++) { const n = turnDial(m, 1); expect(n - m).toBe(m < 8 ? 1 : 0); expect(dialZoom(n)).toBeGreaterThanOrEqual(dialZoom(m)); m = n; }
    expect(m).toBe(8); expect(turnDial(2, -1)).toBe(2); expect(DIAL.map(nextMark)).toEqual([4, 6, 8, 2]); expect(nextMark(5)).toBe(6);
    expect(dialZoom(2)).toBe(2); expect(dialZoom(8)).toBeCloseTo(10, 6);
  });
});

describe("rocks", () => {
  it("keeps everybody out of the stone that is drawn, from every side and from above", () => {
    for (const w of all) {
      const rng = makeRng(5); let deep = 0, tried = 0;
      for (let n = 0; n < 60 && w.map.rocks.length; n++) {
        const k = w.map.rocks[rng.int(w.map.rocks.length)], a = rng.next() * 6.28, far = Math.max(k.sx, k.sz) * 1.3 + 0.8, s = newMoveState(k.x + Math.cos(a) * far, 0, k.z + Math.sin(a) * far);
        if (n % 3 === 0) { s.x = k.x + Math.cos(a) * k.sx * 0.8; s.z = k.z + Math.sin(a) * k.sx * 0.8; s.y = k.y + k.sy * 1.4 + 1; } else { s.y = w.map.height(s.x, s.z); if (s.y < 0.2 || !w.clear(s.x, s.z, PLAYER_RADIUS, s.y + 0.46, s.y + 1.7)) continue; s.grounded = true; }
        for (let i = 0; i < 150; i++) {
          w.step(s, BTN.FWD | BTN.SPRINT | (n % 2 && i % 40 === 20 ? BTN.JUMP : 0), Math.atan2(s.x - k.x, s.z - k.z));
          if (s.vault > 0) continue;
          tried++;
          // the middle of the body at three heights
          if ([0.6, 1.1, 1.6].some((h) => inRock(k, s.x, s.y + h, s.z))) deep++;
        }
      }
      expect(deep, `${w.map.key} of ${tried}`).toBeLessThanOrEqual(tried * 0.002);
    }
  });
  it("lets go of somebody who drops between rocks that stand too close together", () => {
    const w = getWorld("island", "XL"), stuck: string[] = []; let gaps = 0;
    for (const k of w.map.rocks) for (const q of w.map.rocks) {
      const d = Math.hypot(k.x - q.x, k.z - q.z); if (k === q || d > 2.5 || k.x > q.x) continue;
      const s = newMoveState((k.x + q.x) / 2, Math.max(k.y + k.sy, q.y + q.sy) + 2.5, (k.z + q.z) / 2); gaps++;
      for (let i = 0; i < 90; i++) w.step(s, 0, 0);
      const far = [0, 1, 2, 3, 4, 5, 6, 7].map((a) => { const t = { ...s }; for (let i = 0; i < 150; i++) w.step(t, BTN.FWD | (i % 30 === 5 ? BTN.JUMP : 0), (a * Math.PI) / 4); return Math.hypot(t.x - s.x, t.z - s.z); });
      if (Math.max(...far) < 1) stuck.push(`${s.x.toFixed(1)},${s.z.toFixed(1)}`);
    }
    expect(gaps).toBeGreaterThan(0); expect(stuck).toEqual([]);
  });
  it("stops bullets where the stone is and nowhere else", () => {
    const w = all[0], rng = makeRng(9);
    for (let n = 0; n < 40; n++) {
      const k = w.map.rocks[rng.int(w.map.rocks.length)], c = w.cyls.find((q) => q.rock === k)!, a = rng.next() * 6.28, y = k.y + k.sy * rng.range(0.2, 1.1), o = c.r + 0.1, aim = rng.range(-1, 1) * c.r, dx = -Math.cos(a), dz = -Math.sin(a), ox = k.x - dx * o - dz * aim, oz = k.z - dz * o + dx * aim;
      const t = rayRock(k, c.r, c.y0, c.y1, ox, y, oz, dx, 0, dz, o * 2);
      let seen = Infinity; for (let q = 0; q < o * 2; q += 0.01) if (inRock(k, ox + dx * q, y, oz + dz * q)) { seen = q; break; }
      if (seen === Infinity) expect(t).toBe(Infinity); else expect(Math.abs(t - seen)).toBeLessThan(0.15);
    }
  });
});

describe("doors and ladders", () => {
  it("opens doors for whoever walks into them, never for someone standing or passing by, and never shuts them again", () => {
    for (const w of all) {
      let passed = 0, tried = 0;
      const mine = w.fork(), other = w.fork();
      for (const [i, d] of w.map.doors.entries()) {
        if (i % 3) continue;
        const nx = Math.sin(d.yaw), nz = Math.cos(d.yaw), at = () => { const s = newMoveState(d.x + nx * 0.6, d.y, d.z + nz * 0.6); s.y = mine.groundAt(s.x, s.z, d.y + 0.4); s.grounded = true; return s; };
        mine.setDoor(i, DOOR.SHUT);
        const idle = at(); for (let k = 0; k < 30; k++) mine.step(idle, 0, Math.atan2(nx, nz));
        const past = at(); for (let k = 0; k < 30; k++) mine.step(past, BTN.FWD, d.yaw + Math.PI / 2);
        const away = at(); for (let k = 0; k < 30; k++) mine.step(away, BTN.FWD, Math.atan2(-nx, -nz));
        expect(mine.doors[i], `${w.map.key} door ${i} opened by itself`).toBe(DOOR.SHUT);
        const s = newMoveState(d.x + nx * 1.1, d.y, d.z + nz * 1.1); s.y = mine.groundAt(s.x, s.z, d.y + 0.4); s.grounded = true;
        for (let k = 0; k < 60; k++) mine.step(s, BTN.FWD, Math.atan2(nx, nz));
        tried++; if ((s.x - d.x) * nx + (s.z - d.z) * nz < -0.4) passed++;
        if (mine.doors[i] === DOOR.OPEN) { for (let k = 0; k < 200; k++) mine.step(s, BTN.FWD, d.yaw); expect(mine.doors[i]).toBe(DOOR.OPEN); }
        expect(other.doors[i]).toBe(DOOR.SHUT);
      }
      expect(passed / tried, w.map.key).toBeGreaterThan(0.8);
    }
  });
  it("stops people at the leaf of an open door and lets them through the doorway beside it, both ways", () => {
    for (const w of all) {
      const mine = w.fork(); let through = 0, tried = 0, before = 0, held = 0, pushed = 0;
      for (const [i, d] of w.map.doors.entries()) {
        if (i % 2) continue;
        const nx = Math.sin(d.yaw), nz = Math.cos(d.yaw);
        for (const side of [1, -1]) {
          const walk = () => { const s = newMoveState(d.x + nx * side * 1.1, d.y, d.z + nz * side * 1.1); s.y = mine.groundAt(s.x, s.z, d.y + 0.4); s.grounded = true; for (let k = 0; k < 60; k++) mine.step(s, BTN.FWD, Math.atan2(nx * side, nz * side)); return ((s.x - d.x) * nx + (s.z - d.z) * nz) * side < -0.4; };
          mine.setDoor(i, DOOR.GONE); const free = walk();
          mine.setDoor(i, DOOR.OPEN); tried++; if (free) before++; if (walk()) through++;
        }
        // straight at the middle of the leaf, from the side of the doorway
        const l = mine.boxes.find((b) => b.leaf === i)!, ax = d.x - l.x, az = d.z - l.z, sign = Math.sign(ax * l.s + az * l.c) || 1, qx = l.s * sign, qz = l.c * sign;
        const s = newMoveState(l.x + qx * 0.55, d.y, l.z + qz * 0.55); s.y = mine.groundAt(s.x, s.z, d.y + 0.4); s.grounded = true;
        if (!mine.leafSolid(i) || Math.abs(s.y - d.y) > 0.6 || !mine.clear(s.x, s.z, PLAYER_RADIUS, s.y + 0.5, s.y + 1.7)) continue;
        pushed++;
        for (let k = 0; k < 30; k++) mine.step(s, BTN.FWD | BTN.SPRINT, Math.atan2(qx, qz));
        if ((s.x - l.x) * qx + (s.z - l.z) * qz > 0.3 || Math.abs((s.x - l.x) * l.c - (s.z - l.z) * l.s) > l.hx) held++;
      }
      expect(through / before, `${w.map.key} ${through} of ${before} of ${tried}`).toBeGreaterThan(0.97);
      if (pushed) expect(held, `${w.map.key} leaf`).toBe(pushed);
    }
  }, 30000);
  it("never closes a room off with the leaf of its open door", () => {
    const shut: string[] = [];
    for (const [id, size] of [["desert", "S"], ["town", "A"], ["range", "A"]] as const) {
      const w = getWorld(id, size).fork(), S = 0.15;
      /** How much floor on the far side of a doorway can be walked to from the near side. */
      const beyond = (i: number, state: number) => {
        const d = w.map.doors[i], c = Math.cos(d.yaw), s = Math.sin(d.yaw); w.setDoor(i, state);
        const ok = (a: number, b: number) => { const x = d.x + a * S * c + b * S * s, z = d.z - a * S * s + b * S * c, y = w.groundAt(x, z, d.y + 0.5, 0.1); return Math.abs(y - d.y) < 0.6 && w.clear(x, z, PLAYER_RADIUS, y + 0.45, y + 1.7); };
        const reach = (way: 1 | -1) => {
          const seen = new Set<string>(), todo: [number, number][] = []; for (let a = -4; a <= 4; a++) if (ok(a, -6 * way)) todo.push([a, -6 * way]);
          while (todo.length) { const [a, b] = todo.pop()!, k = `${a},${b}`; if (seen.has(k)) continue; seen.add(k); for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(a + p) < 12 && Math.abs(b + q) < 13 && ok(a + p, b + q)) todo.push([a + p, b + q]); }
          return [...seen].filter((k) => Number(k.split(",")[1]) * way > 2).length;
        };
        const n = Math.min(reach(1), reach(-1)); w.setDoor(i, DOOR.SHUT); return n;
      };
      w.map.doors.forEach((d, i) => { if (d.w > 1.1 && beyond(i, DOOR.GONE) > 30 && beyond(i, DOOR.OPEN) < 25) shut.push(`${id} ${d.x.toFixed(0)},${d.z.toFixed(0)}`); });
    }
    expect(shut).toEqual([]);
  }, 30000);
  it("shields from bullets with an open door, and an explosion can still reach it", () => {
    const w = all[0].fork(), i = 0, l = w.boxes.find((b) => b.leaf === i)!, ray = () => w.raycast(l.x + l.s * 0.4, l.y, l.z + l.c * 0.4, -l.s, 0, -l.c, 0.8);
    w.setDoor(i, DOOR.OPEN); expect(ray()).toBeLessThan(0.5); expect(w.hitDoor()).toBe(i);
    w.setDoor(i, DOOR.GONE); expect(w.hitDoor() === i && ray() < 0.5).toBe(false);
  });
  it("stops shots at the leaf of every open door, also where people can walk through it", () => {
    for (const w0 of all) {
      const w = w0.fork(); let loose = 0; const buried: number[] = [];
      w.map.doors.forEach((_, i) => {
        if (!w.leafSolid(i)) loose++;
        w.setDoor(i, DOOR.OPEN);
        const l = w.boxes.find((b) => b.leaf === i)!; let hit = 0;
        for (const way of [1, -1]) for (const y of [-0.3, 0.5]) { w.raycast(l.x + l.s * 0.07 * way, l.y + y, l.z + l.c * 0.07 * way, -l.s * way, 0, -l.c * way, 0.6); if (w.hitDoor() === i) hit++; }
        if (!hit) buried.push(i);
      });
      // A few leaves end up inside the wall beside them, where nobody sees them either.
      expect(buried.length, `${w.map.key} ${buried.slice(0, 9)}`).toBeLessThan(w.map.doors.length * 0.05);
      if (w.map.key.startsWith("island")) expect(loose).toBeGreaterThan(0);
    }
  });
  it("keeps head and feet of people lying down on their side of the wall", () => {
    const rng = makeRng(5);
    /** How far a body sticks out of what is around it, at either end. */
    const out = (w: World, s: MoveState, yaw: number) => Math.max(...[[1, 0.8], [-1, 1.15]].map(([way, long]) => { const t = Math.tan(w.tilt(s, yaw)), n = Math.hypot(1, t); return long - w.raycast(s.x, s.y + 0.5, s.z, (-Math.sin(yaw) * way) / n, (t * way) / n, (-Math.cos(yaw) * way) / n, long * n, false) / n; }));
    let towers = 0, crawled = 0, lay = 0; const poked: string[] = [];
    for (const w of all) {
      const floors = w.boxes.filter((b) => Math.abs(b.hx - 1.8) < 0.01 && Math.abs(b.hy - 0.09) < 0.01 && Math.abs(b.hz - 1.8) < 0.01);
      for (const b of floors.slice(0, 4)) {
        towers++;
        const s = newMoveState(b.x, b.y + b.hy, b.z); s.grounded = true;
        for (let turn = 0; turn < 10; turn++) {
          const yaw = rng.next() * Math.PI * 2;
          // crawling ahead as far as it goes, and sideways, with the slowest turn of a mouse in between
          for (let k = 0; k < 90; k++) w.step(s, BTN.PRONE | (k % 60 < 40 ? BTN.FWD : BTN.LEFT), yaw);
          for (let k = 0; k < 30; k++) w.step(s, BTN.PRONE, yaw);
          if (Math.hypot(s.x - b.x, s.z - b.z) > 2.4) break;
          expect(s.stance, "lies down in a tower").toBeGreaterThan(1.9);
          lay++; const n = out(w, s, yaw); if (n > 0.1) poked.push(`${w.map.key} ${n.toFixed(2)} yaw ${yaw.toFixed(2)} at ${(s.x - b.x).toFixed(2)},${(s.y - b.y).toFixed(2)},${(s.z - b.z).toFixed(2)}`);
        }
      }
      // through doorways and along open ground crawling still gets people somewhere
      for (const [i, d] of w.map.doors.entries()) {
        if (i % 9 || d.w > 1.6 || d.w < 1) continue;
        const f = w.fork(), nx = Math.sin(d.yaw), nz = Math.cos(d.yaw); f.setDoor(i, DOOR.GONE);
        const s = newMoveState(d.x + nx * 1.6, d.y, d.z + nz * 1.6); s.y = f.groundAt(s.x, s.z, d.y + 0.5); s.grounded = true;
        for (let k = 0; k < 260; k++) f.step(s, BTN.FWD | BTN.PRONE, Math.atan2(nx, nz));
        if ((s.x - d.x) * nx + (s.z - d.z) * nz < -0.3) crawled++; else crawled -= 0.0001;
      }
    }
    expect(lay).toBeGreaterThan(60); expect(poked.length, `${lay}: ${poked.join("; ")}`).toBeLessThan(lay * 0.01);
    expect(towers).toBeGreaterThan(3); expect(crawled).toBeGreaterThan(20);
    expect(Math.round((1 - (Math.ceil(crawled) - crawled) * 10000 / Math.ceil(crawled)) * 100)).toBeGreaterThan(85);
  }, 30000);
  it("lets people climb every ladder and step off at the top", () => {
    for (const w of all) for (const l of w.map.ladders) {
      const s = newMoveState(l.x + l.nx * 0.55, l.y0 + 0.3, l.z + l.nz * 0.55); s.y = w.groundAt(s.x, s.z, l.y0 + 1.2); s.grounded = true;
      let k = 0; for (; k < 60 * (7 + Math.max(0, l.y1 - l.y0 - 14)) && !(s.grounded && s.y > l.y1 - 1); k++) w.step(s, BTN.FWD, Math.atan2(l.nx, l.nz));
      expect(s.y, `${w.map.id} ${l.x.toFixed(0)},${l.z.toFixed(0)}`).toBeGreaterThan(l.y1 - 1); expect(s.grounded).toBe(true);
    }
  });
  it("lets people climb down every ladder from the roof, forwards or backwards, without a fall", () => {
    for (const w of all) for (const l of w.map.ladders) for (const back of [false, true]) for (const extra of [0, BTN.CROUCH]) {
      const wall = Math.atan2(l.nx, l.nz), s = newMoveState(l.x + l.nx * 0.55, 0, l.z + l.nz * 0.55); s.y = w.groundAt(s.x, s.z, l.y0 + 1.2); s.grounded = true;
      for (let k = 0; k < 420 + Math.max(0, l.y1 - l.y0 - 14) * 60 && !(s.grounded && s.y > l.y1 - 1); k++) w.step(s, BTN.FWD, wall);
      for (let k = 0; k < 20; k++) w.step(s, BTN.FWD, wall);
      let hard = 0, on = false, k = 0;
      // Crouching only once on the rungs: it slides down instead of letting go.
      for (; k < 480 + Math.max(0, l.y1 - l.y0 - 14) * 60 && !(on && s.grounded); k++) { w.step(s, (back ? BTN.BACK : BTN.FWD) | (on ? extra : 0), back ? wall : wall + Math.PI); on ||= s.climb; hard = Math.max(hard, s.impact); }
      expect(on && s.grounded && s.y < l.y0 + 1.3 && hard < 1, `${w.map.id} ${l.x.toFixed(0)},${l.z.toFixed(0)} ${back} ${extra}`).toBe(true);
    }
  });
});

describe("reach", () => {
  it("never reaches through a floor, a wall or a shut door", () => {
    for (const w of all) {
      let floors = 0;
      for (const a of w.map.lootSpots) {
        expect(canReach(w, { x: a.x, y: a.y, z: a.z, stance: 0 }, a), w.map.id).toBe(true);
        for (const b of w.map.lootSpots) if (Math.hypot(a.x - b.x, a.z - b.z) < 2.6 && Math.abs(a.y - b.y) > 2) { floors++; expect(canReach(w, { ...b, stance: 0 }, a)).toBe(false); }
      }
      if (w.map.id === "urban") expect(floors).toBeGreaterThan(5);
      const d = w.map.doors[0], nx = Math.sin(d.yaw), nz = Math.cos(d.yaw), p = { x: d.x + nx * 0.9, y: d.y, z: d.z + nz * 0.9, stance: 0 }, l = { x: d.x - nx * 0.9, y: d.y, z: d.z - nz * 0.9 }, r = w.fork();
      expect(canReach(r, p, l)).toBe(false); r.setDoor(0, DOOR.OPEN); expect(canReach(r, p, l)).toBe(true);
    }
  });
});

describe("vehicles", () => {
  it("has room to stand wherever one is parked, on most parks", () => {
    for (const w of all) {
      const ok = w.map.parks.filter((p) => w.clear(p.x, p.z, 2.1, p.y + 0.5, p.y + 1.8));
      process.stderr.write(JSON.stringify({ id: w.map.id, parks: w.map.parks.length, free: ok.length }) + "\n");
      expect(ok.length, w.map.key).toBeGreaterThan(w.map.size === "S" ? 7 : 25);
    }
  });
  it("drives, turns, brakes and never leaves the map or sinks into it", () => {
    for (const w of all) for (const id of VEHICLE_IDS) {
      const def = VEHICLES[id], p = w.map.parks.filter((q) => w.clear(q.x, q.z, 2.1, q.y + 0.5, q.y + 1.8))[4], d = newDrive(p.x, p.y, p.z, p.yaw), hull = newHull(), room = w.fork(), rng = makeRng(5);
      room.movers.push(hull);
      let best = 0, b: number = BTN.FWD;
      for (let i = 0; i < 60 * 40; i++) {
        if (i % 45 === 0) b = (rng.chance(0.8) ? BTN.FWD : BTN.BACK) | (rng.chance(0.3) ? BTN.LEFT : rng.chance(0.4) ? BTN.RIGHT : 0) | (rng.chance(0.08) ? BTN.JUMP : 0);
        const x = d.x, z = d.z;
        driveStep(room, d, def, b, true, hull); setHull(hull, d, def);
        best = Math.max(best, driveSpeed(d));
        expect(Number.isFinite(d.x + d.y + d.z + d.yaw + d.pitch)).toBe(true);
        expect(Math.hypot(d.x - x, d.z - z)).toBeLessThan(1.6);
        expect(d.y).toBeGreaterThan(w.map.height(d.x, d.z) - 1.3);
        expect(Math.hypot(d.x, d.z)).toBeLessThanOrEqual(w.map.radius);
      }
      expect(best, `${w.map.id} ${id}`).toBeGreaterThan(6);
      expect(best).toBeLessThan(def.top * 1.4);
    }
  });
  it("is the same on both ends of the wire", () => {
    const p = all[0].map.parks[3], run = () => { const w = all[0].fork(), d = newDrive(p.x, p.y, p.z, p.yaw), h = newHull(); for (let i = 0; i < 600; i++) driveStep(w, d, VEHICLES.jeep, BTN.FWD | (i % 90 < 30 ? BTN.LEFT : 0), true, h); return d; };
    expect(run()).toEqual(run());
  });
  it("rolls to a stop with an empty tank, and stops people walking through it", () => {
    const w = all[0].fork(), y = map.height(FX, FZ), d = newDrive(FX, y, FZ, 0), hull = newHull(), def = VEHICLES.jeep;
    w.movers.push(hull); d.vz = -8;
    for (let i = 0; i < 400; i++) driveStep(w, d, def, BTN.FWD, false, hull);
    expect(Math.hypot(d.vx, d.vz)).toBeLessThan(0.2);
    setHull(hull, d, def);
    const s = newMoveState(d.x + 3.2, d.y, d.z); s.grounded = true;
    for (let i = 0; i < 80; i++) w.step(s, BTN.FWD, Math.PI / 2);
    expect(s.x).toBeGreaterThan(d.x + def.half[0]);
    expect(w.raycast(d.x + 4, d.y + 0.7, d.z, -1, 0, 0, 10)).toBeCloseTo(4 - def.half[0], 1); expect(w.hitMover).toBe(0);
    const seat = seatAt(d, def, 0); expect(Math.hypot(seat[0] - d.x, seat[2] - d.z)).toBeLessThan(1);
  });
});

describe("explosives", () => {
  it("flies, bounces and comes to rest on the ground", () => {
    for (const w of all) for (let k = 0; k < 40; k++) {
      const q = w.map.lootSpots[(k * 7) % w.map.lootSpots.length], n = throwFrom(w, { ...q, stance: 0 }, k, 0.3 - (k % 5) * 0.2, (k % 4) / 3);
      const x = n.x, z = n.z;
      for (let i = 0; i < (THROWS.frag.fuse / 1000) * 60; i++) nadeStep(w, n);
      expect(Math.hypot(n.x - x, n.z - z)).toBeLessThan(75);
      expect(n.y, `${w.map.id} ${k}`).toBeGreaterThan(w.map.height(n.x, n.z) - 0.05);
    }
  });
  it("hurts less with distance and not at all behind a wall", () => {
    expect(blastAt("frag", 0)).toBeGreaterThan(MAX_HP); expect(blastAt("frag", 5)).toBeLessThan(blastAt("frag", 3)); expect(blastAt("frag", 9)).toBe(0);
    const w = all[0], d = w.map.doors[0], nx = Math.sin(d.yaw), nz = Math.cos(d.yaw), p = { x: d.x + nx * 1.2, y: d.y, z: d.z + nz * 1.2, stance: 0 }, r = w.fork();
    expect(exposure(r, d.x - nx * 1.2, d.y + 0.3, d.z - nz * 1.2, p)).toBe(0); r.setDoor(0, DOOR.GONE); expect(exposure(r, d.x - nx * 1.2, d.y + 0.3, d.z - nz * 1.2, p)).toBe(1);
  });
  it("hides what is behind smoke", () => {
    const c = [{ x: 0, y: 1, z: -10, r: 6 }];
    expect(smoked(c, 0, 1.6, 0, 0, 1, -20)).toBe(true); expect(smoked(c, 0, 1.6, 0, 20, 1, -20)).toBe(false);
  });
});

it("ends matches all over the map, on ground people can stand on", () => {
  const ends = Array.from({ length: 60 }, (_, k) => planZones(makeRng(k), map.radius, (x, z) => map.height(x, z) > 1).at(-1)!);
  for (const e of ends) expect(map.height(e.x, e.z)).toBeGreaterThan(-0.5);
  const quarter = new Set(ends.map((e) => `${e.x > 0}${e.z > 0}`)); expect(quarter.size).toBe(4);
  expect(ends.filter((e) => Math.hypot(e.x, e.z) > map.radius * 0.4).length).toBeGreaterThan(15);
});

describe("firing", () => {
  it("opens up while the trigger is held and settles after a short pause", () => {
    const w = WEAPONS.rifle; let h = 0;
    for (let i = 0; i < 12; i++) h = heatUp(w, heatNow(w, h, w.interval));
    expect(h).toBeCloseTo(1); expect(heatNow(w, h, w.interval)).toBeCloseTo(1); expect(heatNow(w, h, 700)).toBe(0);
    expect(spreadFor(w, false, 0, 0, false, 1)).toBeGreaterThan(spreadFor(w, false, 0, 0, false));
  });
  it("is good enough from the hip to hit a person across a street, and always better aimed", () => {
    for (const g of ["rifle", "scar", "ak", "smg", "pdw"] as const) { const w = WEAPONS[g]; expect(Math.tan(spreadFor(w, false, 0, 0, false)) * 15, g).toBeLessThan(0.36); expect(w.aimSpread, g).toBeLessThan(w.hipSpread); }
  });
  it("climbs the same way every time and drifts more in a long burst", () => {
    for (const g of GUNS) {
      const w = WEAPONS[g]; expect(recoilOf(w, 4)).toEqual(recoilOf(w, 4)); expect(recoilOf(w, 4)[0]).toBeGreaterThan(0);
      const side = (a: number) => Math.max(...Array.from({ length: 14 }, (_, i) => Math.abs(recoilOf(w, a + i)[1])));
      if (w.auto) expect(side(12), g).toBeGreaterThan(Math.abs(recoilOf(w, 0)[1]));
      for (let n = 0; n < 40; n++) expect(Math.abs(recoilOf(w, n)[1])).toBeLessThan(recoilOf(w, n)[0]);
    }
  });
});

describe("teams in a royale", () => {
  const size = (squad: number) => rulesOf({ mode: "classic", squad });
  it("offers only teams with a free place", () => {
    const duo = size(2), two = size(4);
    expect(nextTeam(duo, [0, 0, 1], 0)).toBe(1); expect(nextTeam(duo, [0, 1, 1], 0)).toBe(2); expect(nextTeam(duo, [0, 0, 1, 1, 2, 2], 0)).toBe(3); expect(nextTeam(duo, [0, 1, 1, 2, 2, 3, 3], 0)).toBe(4); expect(nextTeam(duo, [0, 1, 1, 2, 2, 3, 3, 4, 4], 0)).toBeNull();
    const seats = [0, 0, 0, 0, 0], order = Array.from({ length: 6 }, () => { const t = seatTeam(duo, seats); seats[t]++; return t; }); expect(order).toEqual([0, 1, 0, 1, 2, 2]);
    expect(nextTeam(two, [0, 1, 1, 1], 0)).toBe(1); expect(nextTeam(two, [1], 1)).toBe(2); expect(nextTeam(size(0), [1], 1)).toBe(0); expect(nextTeam(two, [0, 1, 1, 1, 1], 0)).toBe(2); expect(nextTeam(two, [0, 1, 1, 1, 1, 2, 2, 2, 2], 0)).toBeNull();
    for (const squad of SQUADS) {
      const m = size(squad), n = Array.from({ length: m.sides }, () => 0); expect(m.teams).toBe(squad !== 1);
      if (m.teams) { for (let i = 0; i < MAX_PLAYERS; i++) n[seatTeam(m, n)]++; expect(n.reduce((a, b) => a + b)).toBe(MAX_PLAYERS); expect(Math.max(...n.map((k, i) => (k > 0 ? i : -1)))).toBeLessThan(TEAM_NAMES.length); if (m.crew) expect(Math.max(...n)).toBeLessThanOrEqual(m.crew); }
    }
  });
  it("comes in every size in every mode, starting out as each mode always was", () => {
    for (const mode of (Object.keys(MODES) as (keyof typeof MODES)[]).filter((m) => m !== "waves")) for (const squad of SQUADS) {
      const m = rulesOf({ mode, squad }); expect(m).toMatchObject({ id: mode, teams: squad !== 1, respawns: MODES[mode].respawns }); if (squad) expect(m.teams ? m.crew : 1).toBe(squad);
      expect(mergeSettings(defaultSettings(mode), { squad }).squad).toBe(squad);
    }
    // Against the waves everybody is on the same side, whatever is asked for.
    for (const squad of SQUADS) expect(mergeSettings(defaultSettings("waves"), { squad }).squad).toBe(ONE_TEAM);
    expect((["classic", "tdm", "hold", "gungame", "sniper", "survival"] as const).map((m) => defaultSettings(m).squad)).toEqual([4, 0, 0, 1, 1, 1]);
    expect(mergeSettings(defaultSettings("classic"), { mode: "sniper" }).squad).toBe(1); expect(mergeSettings(defaultSettings("classic"), { mode: "sniper", squad: 3 }).squad).toBe(3);
  });
  it("lets everybody play in one team, in a royale only", () => {
    const s = mergeSettings(defaultSettings("classic"), { squad: ONE_TEAM, zombies: true }), m = rulesOf(s); expect(s).toMatchObject({ squad: ONE_TEAM, zombies: true, size: "XL" }); expect(isCoop(m)).toBe(true);
    for (let i = 0; i < MAX_PLAYERS; i++) expect(seatTeam(m, [i])).toBe(0);
    expect(teamGap(m, [0, 0, 0, 0])).toBeNull(); expect(nextTeam(m, [0, 0], 0)).toBeNull(); expect(ONE_TEAM).toBeGreaterThanOrEqual(MAX_PLAYERS);
    expect(mergeSettings(s, { mode: "tdm" }).squad).toBe(0); expect(mergeSettings(defaultSettings("tdm"), { squad: ONE_TEAM }).squad).toBe(0);
    for (const squad of SQUADS) expect(isCoop(rulesOf({ mode: "classic", squad }))).toBe(false);
  });
  it("has room for fifty bots in a royale, and for nine everywhere else", () => {
    const of = (mode: "classic" | "tdm" | "waves", squad: number) => mergeSettings(defaultSettings(mode), { squad, bots: 50 }).bots;
    for (const squad of SQUADS) { expect(of("classic", squad)).toBe(50); const m = size(squad); if (m.crew) expect(m.sides * m.crew).toBeGreaterThanOrEqual(60); }
    expect(of("tdm", 0)).toBe(0); expect(of("waves", ONE_TEAM)).toBe(0); expect(of("classic", ONE_TEAM)).toBe(0);
    const many = mergeSettings(defaultSettings("classic"), { bots: 40 }); expect(mergeSettings(many, { mode: "tdm" }).bots).toBe(9); expect(mergeSettings(many, { squad: ONE_TEAM }).bots).toBe(9); expect(mergeSettings(many, { mode: "waves" }).bots).toBe(0);
    for (const bots of [1, 17, 43]) expect(mergeSettings(defaultSettings("classic"), { bots }).bots).toBe(bots);
    expect(teamName(0)).toBe("Orange team"); expect(teamName(7)).toBe("Team 8"); expect(SKILL_NOTES).toHaveLength(BOT_SKILLS.length);
  });
  it("needs two teams before a match can start", () => {
    expect(teamGap(size(2), [2, 2])).toBeTruthy(); expect(teamGap(size(2), [1, 2])).toBeNull(); expect(teamGap(size(2), [0])).toBeNull();
    expect(teamGap(rulesOf({ mode: "tdm", squad: 0 }), [0, 0])).toBe("Blue team needs a player"); expect(teamGap(size(1), [0, 0])).toBeNull();
  });
});

describe("time of day", () => {
  it("is only for royales, on the extra large map or with zombies", () => {
    for (const zombies of [true, false]) expect(hasNight({ mode: "classic", size: "XL", zombies })).toBe(true);
    for (const size of ["S", "L"] as const) { expect(hasNight({ mode: "classic", size, zombies: false })).toBe(false); expect(hasNight({ mode: "classic", size, zombies: true })).toBe(true); }
    expect(hasNight({ mode: "survival", size: "A", zombies: false })).toBe(false);
  });
  it("runs from 2 PM through one night into a bright morning", () => {
    const a = dayAt(0), c = dayAt(1);
    expect(a).toMatchObject({ hour: 14, night: 0, sun: 1, sunlight: 1, moonlight: 0, lamps: 0 });
    expect(c).toMatchObject({ night: 0, sunlight: 1, moonlight: 0, lamps: 0 }); expect(clockText(c.hour)).toBe("11:00 AM"); expect(clockText(a.hour)).toBe("2:00 PM"); expect(clockText(0)).toBe("12:00 AM");
    expect(dayAt(-1)).toEqual(a); expect(dayAt(2)).toEqual(c);
  });
  it("is equally dark all the way from 8 PM to 4 AM", () => {
    expect(clockText(dayAt(DARK + 1e-6).hour)).toBe("8:00 PM"); expect(clockText(dayAt(PALE + 1e-6).hour)).toBe("4:00 AM");
    for (let i = 0; i <= 50; i++) expect(dayAt(DARK + (PALE - DARK) * i / 50)).toMatchObject({ night: 1, sunlight: 0, lamps: 1 });
    expect(dayAt(DARK - 0.03).night).toBeLessThan(1); expect(dayAt(PALE + 0.03).night).toBeLessThan(1);
  });
  it("changes too slowly to notice, and never has sun and moon at once", () => {
    // seconds of a match of 30 minutes
    let was = dayAt(0), dark = 0;
    for (let s = 1; s <= 1800; s++) {
      const d = dayAt(s / 1800);
      for (const k of ["night", "sunlight", "moonlight", "lamps"] as const) expect(Math.abs(d[k] - was[k]), `${k} at ${s} s`).toBeLessThan(0.02);
      expect(Math.min(d.sunlight, d.moonlight)).toBeLessThan(0.001);
      if (d.night > 0.8) dark++;
      was = d;
    }
    // eight of the 21 hours are full night, and dusk and dawn add a little
    expect(dark).toBeGreaterThan(686); expect(dark).toBeLessThan(900);
  });
});

describe("zombies and lamps", () => {
  it("can be switched on in a royale on Military Island in every size", () => {
    const d = defaultSettings("classic"); expect(d.zombies).toBe(false);
    const on = mergeSettings(d, { size: "XL", zombies: true }); expect(on.zombies).toBe(true); expect(hasZombies(on)).toBe(true);
    expect(mergeSettings(on, { duration: 20 }).zombies).toBe(true); for (const size of ["S", "L"]) { const s = mergeSettings(on, { size }); expect(s).toMatchObject({ size, zombies: true }); expect(hasZombies(s)).toBe(true); expect(mergeSettings(mergeSettings(d, { size }), { zombies: true }).zombies).toBe(true); }
    for (const map of MAP_IDS) expect(mergeSettings(on, { map }).zombies, map).toBe(map === "island");
    expect(mergeSettings(on, { mode: "tdm" }).zombies).toBe(false);
    expect(mergeSettings(on, { zombies: 1 }).zombies).toBe(true);
  });
  it("travel in ten bytes each without losing their place", () => {
    const list = [{ id: 7, x: -812.34, y: 41.2, z: 903.7, yaw: 1.2, s: Z.RUN, k: 3 }, { id: 60001, x: 0, y: -0.4, z: 1400, yaw: 6.1, s: Z.DEAD, k: 0 }], b = packZombies(1234567.5, list), out = unpackZombies(b);
    expect(b.byteLength).toBe(28); expect(out.time).toBe(1234567.5);
    out.list.forEach((z, i) => { expect(z.id).toBe(list[i].id); expect(z.s).toBe(list[i].s); for (const k of ["x", "y", "z", "yaw"] as const) expect(Math.abs(z[k] - list[i][k])).toBeLessThan(0.03); });
  });
  it("leave a body with its place and heading", () => { expect(unpackBody(packBody({ x: -812.346, y: 41.2, z: 3.999, yaw: 1.234, k: 4 }))).toEqual({ x: -812.35, y: 41.2, z: 4, yaw: 1.23, k: 4 }); });
  it("are hit where they are drawn", () => {
    const p = { x: 0, y: 0, z: 0, yaw: 0 };
    expect(hitZombie(p, 0, 1, -10, 0, 0, 1)).toMatchObject({ head: false }); expect(hitZombie(p, 0, 1.5, -10, 0, 0, 1)).toMatchObject({ head: true });
    expect(hitZombie(p, 1, 1, -10, 0, 0, 1)).toBeNull(); expect(hitZombie(p, 0, 1, -10, 0, 0, -1)).toBeNull();
  });
  it("lamps are hit like small things", () => {
    const l = { x: 0, y: 3, z: 0, at: 0, street: false };
    expect(hitLamp(l, 0, 3, -5, 0, 0, 1)).toBeCloseTo(5); expect(hitLamp(l, 0.5, 3, -5, 0, 0, 1)).toBe(Infinity); expect(hitLamp(l, 0, 3, 5, 0, 0, 1)).toBe(Infinity);
  });
});
