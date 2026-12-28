import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AMMO, BOARDS, DOOR, MAX_HP, MODE, Z, ZK, areaAt, defaultSettings, getWorld, isBossWave, makeRng, waveSize, type InvMsg } from "@dropzone/shared";
import { WaveState } from "../src/schemas/state";
import type { Combatant } from "../src/systems/player";
import { Waves } from "../src/systems/waves";
import type { Cloud } from "../src/systems/zombies";
import { Bot, sleep, startServer, until } from "./harness";

const base = getWorld("ward", "A"), site = base.map.waves!;
const inv = (): InvMsg => ({ slots: [{ w: "pistol", mag: 5 }, null], active: 0, ammo: { ammo556: 0, ammo762: 0, ammo9: 10, ammo50: 0, shells: 0 }, medkits: 0, frags: 0, smokes: 0, stones: 0, cans: 0, flares: 0, reload: 0, heal: 0, busy: "", busyMs: 0, busyLeft: 0 });
const person = (id: string, x: number, z: number, y = base.groundAt(x, z, 6)) => ({ state: { id, alive: true, ride: "", flags: 0, points: 0, perks: 0, slain: 0, armor: 0, helmet: 0, vest: 0, lid: 0 }, move: { x, y, z, vx: 0, vz: 0, mode: MODE.GROUND, stance: 0, swim: false, down: false }, inv: inv(), winds: 0, nailed: 0, nextFire: 0, cancelActions() {}, publish() {} }) as unknown as Combatant;
/** A match without a network, as fast as it can be worked out. */
function stage(who: Combatant[], goal = 0, seed = 3) {
  const world = base.fork(), clouds: Cloud[] = [], state = new WaveState(), said: string[] = [], gone: number[] = []; let now = 0, bites = 0, won = 0, rests = 0, most = 0;
  const w = new Waves({ world, rng: makeRng(seed), state, now: () => now, crew: () => who, zombies: { world, rng: makeRng(seed + 1), clouds: () => clouds, bite: () => { bites++; }, pound() {}, fell: (q) => gone.push(q.k), spit() {} },
    openGate: (i) => world.setDoor(i, DOOR.GONE), power() {}, tell: (k) => said.push(k), rest: () => { rests++; }, won: () => { won++; } }, goal);
  return { world, clouds, state, w, said, gone, stat: () => ({ bites, won, rests, most }), now: () => now,
    run(s: number, each?: () => boolean | void) { for (let i = 0; i < s * 30; i++) { now += 1000 / 30; w.tick(now, 1000 / 30); most = Math.max(most, w.dead.all.filter((q) => q.s !== Z.DEAD).length); if (each?.()) return true; } return false; } };
}

describe("a wave", () => {
  it("tears the boards off, climbs in and reaches somebody who stands still", () => {
    const p = person("a", 0, 22), s = stage([p]); let climbed = 0;
    s.run(11); expect(s.w.dead.all.length).toBe(0); expect(s.state.at).toBeGreaterThan(0);
    expect(s.run(60, () => { climbed += Number(s.w.dead.all.some((q) => q.s === Z.CLIMB)); return s.stat().bites > 2; })).toBe(true);
    console.error(`first bites after ${Math.round(s.now() / 1000 - 12)} s`); expect(climbed).toBeGreaterThan(5);
    expect([...s.state.boards].some((n) => n < BOARDS)).toBe(true);
    // Only through the windows of the court, since every gate is shut.
    expect([...s.state.boards].every((n, i) => n === BOARDS || site.breaches[i].region === 0)).toBe(true);
    for (const q of s.w.dead.all) if (q.pen < 0 && q.s !== Z.DEAD) expect(areaAt(site, q.x, q.z)).toBe(0);
  });
  it("loses somebody in smoke and finds them again once it is gone", () => {
    const p = person("a", 0, 22), s = stage([p]), near = () => Math.min(99, ...s.w.dead.all.filter((q) => q.pen < 0 && q.s !== Z.RISE && q.s !== Z.DEAD).map((q) => Math.hypot(q.x - p.move.x, q.z - p.move.z)));
    expect(s.run(60, () => near() < 9)).toBe(true); s.clouds.push({ x: 0, y: p.move.y + 0.9, z: 22, r: 6.2 });
    s.run(5); const inside = s.w.dead.all.filter((q) => q.pen < 0 && q.s !== Z.DEAD); expect(inside.length).toBeGreaterThan(0); expect(inside.every((q) => !q.target)).toBe(true); expect(s.stat().bites).toBe(0);
    s.clouds.length = 0; expect(s.run(25, () => s.stat().bites > 0)).toBe(true);
  });
  it("comes to an end when all of them are dead, and the next one is larger", () => {
    const p = person("a", 0, 22), s = stage([p]), sizes: number[] = [];
    const slay = () => { for (const q of [...s.w.dead.all]) if (q.s !== Z.DEAD && q.s !== Z.RISE) { s.w.dead.hurt(q, 1e6, p, s.now()); s.w.scored(p, q, true, "body"); } };
    for (let n = 1; n <= 6; n++) { const from = s.gone.length; expect(s.state.n).toBe(n); expect(s.run(200, () => { slay(); return s.state.n > n; })).toBe(true); sizes.push(s.gone.length - from); }
    expect(sizes).toEqual([1, 2, 3, 4, 5, 6].map((n) => waveSize(n, 1) + Number(isBossWave(n)))); expect(s.stat().rests).toBe(6);
    expect(s.gone.filter((k) => k === ZK.WARDEN).length).toBe(1); expect(p.state.points).toBeGreaterThan(3000); expect(p.state.slain).toBe(s.gone.length);
  }, 30000);
  it("finds the way through the whole hospital once the gates are open, and nobody gets lost", () => {
    const spots: [number, number][] = [[-36, 6], [-37, -24], [27, -2], [40, 26], [1, -16], [-12, -28], [-24, 29], [38, -26], [0, 14.6], [9, 10.2]], late: string[] = []; let steps = 0;
    for (const [x, z] of spots) {
      const p = person("a", x, z), s = stage([p]); p.state.points = 1e6;
      for (const g of site.gates) { const d = base.map.doors[g.door], keep = { ...p.move }; Object.assign(p.move, { x: d.x, z: d.z + 0.6 }); s.w.gate(p, g.door); Object.assign(p.move, keep); }
      expect(s.world.doors.filter((d) => d === DOOR.GONE).length).toBe(5);
      s.state.n = 8; const t0 = performance.now(); let n = 0;
      const met = s.run(75, () => { n++; const all = s.w.dead.all.filter((q) => q.s !== Z.DEAD); return s.stat().bites > 4 && all.length > 8 && all.filter((q) => Math.hypot(q.x - x, q.z - z) < 7).length >= all.length * 0.6; });
      steps = Math.max(steps, (performance.now() - t0) / n);
      if (!met) late.push(`${x},${z}: ${s.w.dead.all.filter((q) => q.s !== Z.DEAD).map((q) => `${q.x.toFixed(1)},${q.z.toFixed(1)}/${q.pen}/${q.s}`).join(" ")}`);
    }
    console.error(`${steps.toFixed(2)} ms a tick at worst`); expect(late).toEqual([]);
  }, 60000);
  it("holds no more at once than a phone can take, with ten players and in late waves", () => {
    const who = Array.from({ length: 10 }, (_, i) => person(`p${i}`, (i - 5) * 1.5, 22)), s = stage(who); s.state.n = 25;
    s.run(60); expect(s.stat().most).toBeGreaterThan(30); expect(s.stat().most).toBeLessThanOrEqual(39);
  });
  it("leaves those alone who are down, and waits while nobody is up", () => {
    const a = person("a", -6, 20), b = person("b", 8, 22), s = stage([a, b]); a.move.down = true; s.state.n = 6; s.run(50);
    expect(s.w.dead.all.filter((q) => q.target).every((q) => q.target === b)).toBe(true); expect(s.stat().bites).toBeGreaterThan(0);
    b.move.down = true; s.run(1); const n = s.stat().bites; s.run(5); expect(s.stat().bites).toBe(n);
  });
  it("ends the match after the wave that was asked for", () => {
    const p = person("a", 0, 22), s = stage([p], 2); s.run(200, () => { for (const q of [...s.w.dead.all]) if (q.s !== Z.DEAD) s.w.dead.hurt(q, 1e6, p, s.now()); return s.stat().won > 0; });
    expect(s.stat().won).toBe(1); expect(s.state.n).toBe(2);
  });
});

describe("points", () => {
  const front = (p: Combatant, i: number) => { const q = site.stations[i]; Object.assign(p.move, { x: q.x + Math.sin(q.yaw) * 1.3, y: q.y, z: q.z + Math.cos(q.yaw) * 1.3 }); };
  const find = (k: string, what?: string) => site.stations.findIndex((q) => q.k === k && (what === undefined || q.what === what));
  it("buy guns, bullets, machines and the workbench, and never go below nothing", () => {
    const p = person("a", 0, 22), s = stage([p]), smg = find("gun", "smg"); p.state.points = 1200; front(p, smg); s.w.buy(p, smg); expect(p.inv.slots[1]).toBeNull();
    p.state.points = 2000; s.w.buy(p, smg); expect(p.inv.slots[1]).toMatchObject({ w: "smg" }); expect(p.inv.active).toBe(1); expect(p.state.points).toBe(700); expect(p.inv.ammo.ammo9).toBe(AMMO.ammo9.max * 2);
    s.w.buy(p, smg); expect(p.state.points).toBe(700); p.inv.ammo.ammo9 = 0; s.w.buy(p, smg); expect(p.state.points).toBe(50);
    const far = find("gun", "ak"); p.state.points = 9e4; s.w.buy(p, far); expect(p.state.points).toBe(9e4);
    const skin = find("perk", "skin"); front(p, skin); s.w.buy(p, skin); expect(p.state.perks).toBe(0);
    const pow = find("power"); front(p, pow); s.w.buy(p, pow); expect(s.state.power).toBe(true); front(p, skin); s.w.buy(p, skin); expect(p.state.perks).toBe(2); s.w.buy(p, skin); expect(p.state.points).toBe(9e4 - 2500);
    const bench = find("bench"); front(p, bench); s.w.buy(p, bench); s.w.buy(p, bench); s.w.buy(p, bench); expect(p.inv.slots[1]!.up).toBe(2); expect(p.state.points).toBe(9e4 - 2500 - 13000);
    const q = s.w.dead.rise(0, 20, 0); expect(s.w.power(p, q, 10, true)).toBeCloseTo(40); p.state.perks |= 8; expect(s.w.power(p, q, 10, true)).toBeCloseTo(60); expect(s.w.power(p, q, 10, false)).toBe(10);
  });
  it("open the crate, which hands its gun only to the one who paid", () => {
    const p = person("a", 0, 22), o = person("b", 0, 22), s = stage([p, o]), i = find("crate", String(s.state.crate)), other = site.stations.findIndex((q) => q.k === "crate" && q.what !== String(s.state.crate));
    p.state.points = o.state.points = 5000; front(p, other); s.w.buy(p, other); expect(p.state.points).toBe(5000);
    front(p, i); front(o, i); s.w.buy(p, i); expect(p.state.points).toBe(4050); s.w.buy(p, i); expect(p.inv.slots[1]).toBeNull();
    s.run(4); s.w.buy(o, i); expect(o.inv.slots[1]).toBeNull(); const gun = s.state.gun; s.w.buy(p, i); expect(p.inv.slots[1]!.w).toBe(gun); expect(s.state.by).toBe("");
    s.w.buy(o, i); s.run(17); expect(s.state.by).toBe(""); expect(o.inv.slots[1]).toBeNull();
  });
  it("are paid for boards, only for so many", () => {
    const p = person("a", 0, 30.6), s = stage([p]), i = site.breaches.findIndex((b) => b.region === 0 && b.x === 0); expect(s.w.loose(p, i)).toBe(false);
    s.state.boards[i] = 0; expect(s.w.loose(p, i)).toBe(true); for (let k = 0; k < 20; k++) { s.state.boards[i] = 0; s.w.nail(p, i); } expect(p.state.points).toBe(120); p.move.z = 24; expect(s.w.loose(p, i)).toBe(false);
  });
  it("count twice, one hit is enough, and a shockwave ends them all, each when it was picked up", () => {
    const p = person("a", 0, 22), s = stage([p]); s.state.n = 9; s.run(22); const n = s.w.dead.all.filter((q) => q.s !== Z.DEAD).length; expect(n).toBeGreaterThan(5);
    s.w.drop("double", 0, p.move.y, 22); s.w.drop("onehit", 0, p.move.y, 22); s.run(0.1); s.w.pay(p, 10); expect(p.state.points).toBe(20);
    const q = s.w.dead.all.find((o) => o.s !== Z.DEAD)!; expect(s.w.power(p, q, 1, false)).toBeGreaterThanOrEqual(q.hp);
    s.w.drop("blast", 0, p.move.y, 22); s.run(0.1); expect(s.w.dead.all.filter((o) => o.s !== Z.DEAD).length).toBeLessThan(2); expect(s.said).toEqual(["double", "onehit", "blast"]);
  });
});

describe("in a room", () => {
  const PORT = 2631, URL = `http://localhost:${PORT}`; let server: ChildProcess;
  beforeAll(async () => { server = await startServer(PORT, { DROPZONE_TEST: "1" }); }, 90000);
  afterAll(() => { server.kill(); });
  const begin = async (name: string, o: object = {}) => { const b = await new Bot(URL, name).create({ ...defaultSettings("waves"), ...o }); b.room.onMessage("boon", () => {}); b.room.onMessage("dead", () => {}); b.room.onMessage("knife", () => {}); b.room.onMessage("spit", () => {}); await sleep(200); return b; };
  const beat = (b: Bot) => { const t = setInterval(() => b.me?.alive && b.input(0, 0), 33); return () => clearInterval(t); };
  it("is played alone: buying, a second wind, then the end with nothing left over in the lobby", async () => {
    const b = await begin("Solo"); expect([b.state.mode, b.state.map]).toEqual(["waves", "ward"]); b.room.send("start"); await until(() => b.state.phase === "playing", 9000); const stop = beat(b);
    expect([b.me.points, b.state.wave.n, b.state.wave.boards.length]).toEqual([500, 1, 12]); expect(b.inv!.slots.map((q) => q?.w)).toEqual(["pistol", undefined]); expect(b.state.loot.size).toBe(0);
    const i = site.stations.findIndex((q) => q.what === "wind"), q = site.stations[i]; b.test({ at: [q.x, q.y, q.z + 1.3] }); await sleep(150); b.use("buy", i); await until(() => b.me.perks === 1); expect(b.me.points).toBe(0);
    const g = site.gates[0], d = base.map.doors[g.door]; b.test({ at: [d.x + 1.2, d.y, d.z] }); await sleep(150); b.use("door", g.door); b.use("gate", g.door); await sleep(200); expect(b.state.doors.size).toBe(0);
    b.test({ points: 800 }); b.use("gate", g.door); await until(() => b.state.doors.get(String(g.door)) === DOOR.GONE); expect(b.me.points).toBe(50);
    // Down once and up again, then out for good.
    b.test({ at: [0, 4.5, 22], state: { hp: 1 }, wave: 8, soon: 0 }); await until(() => b.me.flags & 1024 || b.kills.length > 0, 45000, "going down"); expect(b.kills[0].down).toBe(true); expect(b.state.phase).toBe("playing");
    await until(() => b.me.hp === MAX_HP * 0.6, 9000, "getting up"); expect(b.me.perks).toBe(0); await sleep(2700); b.test({ state: { hp: 1 } });
    await until(() => b.results.length, 45000, "the end"); expect(b.results[0]).toMatchObject({ mode: "waves", why: "last", wave: 8, team: -1 });
    await until(() => b.state.phase === "lobby", 9000); expect([b.me.points, b.state.wave.n, b.state.bodies.size]).toEqual([0, 0, 0]); stop(); await b.room.leave();
  }, 150000);
  it("brings those who are out back with the next wave, and keeps their points", async () => {
    const a = await begin("Ann", { target: 10 }), b = await new Bot(URL, "Ben").join(a.state.code); for (const k of ["boon", "dead", "knife", "spit", "mark"]) b.room.onMessage(k, () => {});
    b.room.send("ready", true); await until(() => a.others[0]?.ready); await sleep(200); a.room.send("start"); await until(() => a.state.phase === "playing", 9000); const s1 = beat(a), s2 = beat(b);
    b.test({ points: 700, state: { hp: 1 } }); b.test({ at: [0, 60, 22] }); await until(() => !b.me.alive || a.kills.some((k) => k.down), 9000, "Ben falling"); 
    await until(() => !b.me.alive, 40000, "Ben bleeding out"); expect(a.state.phase).toBe("playing");
    a.test({ wave: 3, soon: 0 }); await until(() => a.state.wave.n === 3 && a.state.wave.at === 0); a.test({ clear: 1 }); await until(() => a.state.wave.n === 4, 20000, "the wave to end"); await until(() => b.me.alive, 3000); expect(b.me.points).toBe(700); expect(b.spawns.length).toBeGreaterThan(0);
    a.test({ wave: 10, soon: 0 }); await until(() => a.state.wave.n === 10 && a.state.wave.at === 0); a.test({ clear: 1 }); await until(() => a.results.length, 20000, "the last wave to end"); expect(a.results[0]).toMatchObject({ why: "score", wave: 10, team: 0, goal: 10 });
    s1(); s2(); await a.room.leave(); await b.room.leave();
  }, 150000);
});
