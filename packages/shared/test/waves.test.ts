import { describe, expect, it } from "vitest";
import {
  ARENA_IDS, Flow, MODES, ONE_TEAM, PERK_IDS, SILL, STAND_HEIGHT, WARD_X, WARD_Z, WAVE_MAP, areaAt, atStation, bossHp, defaultSettings, durationsOf, getWorld, hasNight, hasZombies, insideOf, edgeOf, lampsOf, mapsOf, mergeSettings, offerAt,
  openAreas, squadsOf, targetsOf, waveCrowd, waveKind, waveSize, waveTough, type InvMsg, type Station, type Wallet, type WeaponId,
} from "../src";

const inv = (...w: WeaponId[]): InvMsg => ({ slots: [w[0] ? { w: w[0], mag: 1 } : null, w[1] ? { w: w[1], mag: 1 } : null], active: 0, ammo: { ammo556: 0, ammo762: 0, ammo9: 0, ammo50: 0, shells: 0 }, medkits: 0, frags: 0, smokes: 0, stones: 0, cans: 0, flares: 0, reload: 0, heal: 0, busy: "", busyMs: 0, busyLeft: 0 });
const purse = (p: Partial<Wallet> = {}): Wallet => ({ points: 5000, perks: 0, power: false, inv: inv("pistol"), armor: 0, helmet: 0, id: "me", alone: true, winds: 0, crate: { crate: 0, by: "", gun: "", at: 0 }, now: 0, ...p });

describe("the mode", () => {
  it("is one team on a map of its own, at night, with nothing to choose but the number of waves", () => {
    const s = defaultSettings("waves");
    expect(mapsOf("waves")).toEqual([WAVE_MAP]); expect(ARENA_IDS).not.toContain(WAVE_MAP);
    for (const m of ["classic", "tdm", "hold", "gungame", "sniper", "survival"] as const) expect(mapsOf(m)).not.toContain(WAVE_MAP);
    expect(squadsOf("waves")).toEqual([ONE_TEAM]); expect(durationsOf("waves", "A")).toEqual([0]); expect([...targetsOf("waves")]).toEqual([10, 20, 30, 0]);
    expect([s.map, s.size, s.squad, s.duration, s.target]).toEqual([WAVE_MAP, "A", ONE_TEAM, 0, 0]);
    expect(hasNight(s) && hasZombies(s)).toBe(true); expect(MODES.waves.respawns).toBe(false);
  });
  it("goes back to an ordinary map and daylight with another mode", () => {
    const s = mergeSettings(defaultSettings("waves"), { mode: "tdm" });
    expect(s.map).not.toBe(WAVE_MAP); expect(hasZombies(s)).toBe(false); expect(hasNight(s)).toBe(false);
  });
  it("gets harder with every wave and every player", () => {
    for (let n = 1; n < 40; n++) { expect(waveSize(n + 1, 1)).toBeGreaterThan(waveSize(n, 1)); expect(waveTough(n + 1)).toBeGreaterThan(waveTough(n)); expect(waveSize(n, 2)).toBeGreaterThan(waveSize(n, 1)); expect(waveCrowd(n, 10)).toBeLessThanOrEqual(38); }
    expect(waveTough(1)).toBe(1); expect(bossHp(10, 1)).toBeGreaterThan(bossHp(5, 1));
    for (let r = 0; r < 1; r += 0.05) expect(waveKind(1, r)).toBe(0);
  });
});

describe("the shop", () => {
  const at = (k: Station["k"], what: string, price: number): Station => ({ k, what, price, x: 0, y: 0, z: 0, yaw: 0 });
  it("sells a gun, then its bullets for half", () => {
    expect(offerAt(at("gun", "smg", 1300), 0, purse())).toMatchObject({ price: 1300 });
    expect(offerAt(at("gun", "smg", 1300), 0, purse({ points: 100 }))!.poor).toBe(true);
    expect(offerAt(at("gun", "smg", 1300), 0, purse({ inv: inv("smg") }))).toMatchObject({ price: 650 });
  });
  it("needs power for every machine but one, and sells each once", () => {
    for (const id of PERK_IDS) { const o = offerAt(at("perk", id, 1), 0, purse())!; expect(!!o.why).toBe(id !== "wind"); expect(offerAt(at("perk", id, 1), 0, purse({ power: true }))!.why).toBeUndefined(); expect(offerAt(at("perk", id, 1), 0, purse({ power: true, perks: 15 }))!.why).toBeTruthy(); }
    expect(offerAt(at("power", "power", 0), 0, purse({ power: true }))).toBeNull();
  });
  it("hands what the crate found only to whoever paid", () => {
    const c = { crate: 0, by: "me", gun: "ak", at: 10 };
    expect(offerAt(at("crate", "0", 950), 0, purse({ crate: c, now: 0 }))!.why).toBeTruthy();
    expect(offerAt(at("crate", "0", 950), 0, purse({ crate: c, now: 20 }))).toMatchObject({ price: 0 });
    expect(offerAt(at("crate", "0", 950), 0, purse({ crate: c, now: 20, id: "you" }))!.why).toBeTruthy();
    expect(offerAt(at("crate", "1", 950), 0, purse())).toBeNull();
  });
});

describe("the hospital", () => {
  const w = getWorld(WAVE_MAP, "A"), m = w.map, site = m.waves!, flow = new Flow(w);
  it("has four areas behind five gates, and only the court is open at first", () => {
    expect(site.areas.length).toBe(4); expect(site.gates.length).toBe(5); expect(m.doors.length).toBe(5);
    expect([...openAreas(site, () => false)]).toEqual([0]); expect(openAreas(site, () => true).size).toBe(4);
    for (const s of m.spawns!) expect(areaAt(site, s.x, s.z)).toBe(0);
    expect(m.spawns!.length).toBe(10);
  });
  it("lets everybody stand where they start", () => {
    for (const s of m.spawns!) expect(w.clear(s.x, s.z, 0.35, s.y + 0.3, s.y + STAND_HEIGHT)).toBe(true);
  });
  it("keeps the dead in the areas whose gates are open, then leads them everywhere", () => {
    const start = m.spawns![0]; flow.aim([start]);
    for (const b of site.breaches) expect(Number.isFinite(flow.far(b.x + b.nx * 1.1, b.z + b.nz * 1.1))).toBe(b.region === 0);
    site.gates.forEach((_, i) => flow.setOpen(i)); flow.aim([start]);
    const away: string[] = [];
    for (const b of site.breaches) if (!Number.isFinite(flow.far(b.x + b.nx * 1.1, b.z + b.nz * 1.1))) away.push(`window ${b.x},${b.z}`);
    for (const [x, , z] of site.graves) if (!Number.isFinite(flow.far(x, z))) away.push(`grave ${x},${z}`);
    for (const l of m.lootSpots) if (!Number.isFinite(flow.far(l.x, l.z))) away.push(`room ${l.x},${l.z}`);
    for (const s of site.stations) { const x = s.x + Math.sin(s.yaw) * 1.2, z = s.z + Math.cos(s.yaw) * 1.2; if (!Number.isFinite(flow.far(x, z)) || !atStation({ x, y: s.y, z }, s)) away.push(`${s.k} ${s.what}`); }
    expect(away).toEqual([]);
  });
  it("leaves no open ground that cannot be walked to", () => {
    let lost = 0; const spots: string[] = [];
    flow.y.forEach((y, i) => { if (y === y && flow.cost[i] >= 1e9) { lost++; if (spots.length < 12) spots.push(flow.place(i).join()); } });
    expect(spots).toEqual([]); expect(lost).toBe(0);
  });
  it("keeps things to buy and windows apart, each in its own area", () => {
    const all = [...site.stations.map((s) => ({ n: `${s.k} ${s.what}`, x: s.x, z: s.z })), ...site.breaches.map((b) => ({ n: `window ${b.x},${b.z}`, x: b.x, z: b.z })), ...site.gates.map((g) => ({ n: `gate ${g.door}`, x: m.doors[g.door].x, z: m.doors[g.door].z }))], close: string[] = [];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => { if (Math.hypot(a.x - b.x, a.z - b.z) < 2.6) close.push(`${a.n} and ${b.n}`); }));
    expect(close).toEqual([]);
    expect(site.breaches.map((b) => b.region).sort().join("")).toBe("000111222333");
  });
  it("holds everybody in, over the gates and through the windows as well", () => {
    const edge = edgeOf(WAVE_MAP), seen = new Set<string>(), s = m.spawns![0], todo: [number, number, number][] = [[s.x, s.y, s.z]], S = 0.25; let out = 0, over = 0;
    while (todo.length) {
      const [x, y, z] = todo.pop()!;
      for (const [dx, dz] of [[S, 0], [-S, 0], [0, S], [0, -S]]) {
        const a = x + dx, c = z + dz, h = w.groundAt(a, c, y + 2.2, 0.1); if (!w.clear(a, c, 0.35, Math.max(h, y) + 0.45, Math.max(h, y) + STAND_HEIGHT - 0.1)) continue;
        const k = `${Math.round(a / S)},${Math.round(c / S)},${Math.round(h / 1.5)}`; if (seen.has(k)) continue; seen.add(k); todo.push([a, h, c]);
        if (insideOf(edge, a, c) < -0.3) out++; if (areaAt(site, a, c) > 0 && Math.abs(Math.abs(a) - 16) > 0.5 && Math.abs(c - 2) > 0.5) over++;
      }
    }
    expect([out, over]).toEqual([0, 0]);
  });
  it("lets bullets through the windows and lights every house", () => {
    for (const b of site.breaches) expect(w.raycast(b.x + b.nx * 2, m.height(b.x, b.z) + SILL + 0.6, b.z + b.nz * 2, -b.nx, 0, -b.nz, 6)).toBeGreaterThanOrEqual(6);
    expect(lampsOf(m, w).filter((l) => !l.street).length).toBeGreaterThanOrEqual(8); expect(WARD_X * WARD_Z).toBeGreaterThan(1000);
  });
});
