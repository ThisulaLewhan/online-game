import { expect, it } from "vitest";
import { MODE, WEAPONS, getWorld, heightOf, sees } from "@dropzone/shared";
import { leavesOf, veiled, view } from "../src/bots/leaves";
import { Aim } from "../src/bots/aim";
import { SKILL } from "../src/bots/crew";
import { suits, watch, worthIt } from "../src/bots/tactics";
import { dropLoot } from "../src/systems/loot";
import { BattleRoom } from "../src/rooms/BattleRoom";

/** A room without a network, whose clock is turned by hand. */
async function room(o: object, bots: number) {
  const r: any = new BattleRoom(), kills: any[] = []; let now = 0;
  r.roomId = "TEST01"; r.setSimulationInterval = () => {}; r.setPrivate = async () => {}; r.broadcast = (t: string, m: any) => { if (t === "kill") kills.push(m); };
  Object.defineProperty(r, "now", { get: () => now });
  r.onCreate({ mode: "classic", map: "island", size: "S", ...o }); r.onJoin({ sessionId: "me", send() {}, sendBytes() {}, leave() {} }, { nickname: "Me" }); r.applySettings({ bots });
  while (r.robots.length < bots || !r.crewOfBots.paths?.ready) await new Promise((k) => setTimeout(k, 30));
  const me = r.combatants.get("me"); me.state.loaded = true;
  return { r, me, kills, crew: r.crewOfBots, start: () => r.startMatch(), run: async (s: number, each?: () => void) => { for (let i = 0; i < s * 30; i++) { now += 1000 / 30; r.tick(); each?.(); if (i % 60 === 0) await new Promise((k) => setImmediate(k)); } }, at: () => now };
}
/** For tests that put bots somewhere: all of them on foot, and no vehicle to take. */
const onFoot = (r: any) => { r.crewOfBots.hitch = () => false; for (const c of r.robots) { if (c.state.ride) r.garage.leave(c); const m = r.crewOfBots.minds.get(c); if (m) { m.car = ""; m.trip = m.course = null; } } };

it("leaves hide people from bots, and open ground does not", () => {
  const w = getWorld("island", "S"), l = leavesOf(w.map); let pines = 0, shut = 0;
  for (const t of w.map.trees) {
    if (t.kind !== 0 || t.scale < 0.8) continue;
    // Straight through the crown at the height of the eyes, past the trunk.
    const n = l.between(t.x - 14, t.y + 1.7, t.z + 0.6, t.x + 14, t.y + 1.7, t.z + 0.6); pines++; if (n > 2.4) shut++;
  }
  expect(pines).toBeGreaterThan(50); expect(shut / pines).toBeGreaterThan(0.95);
  // Rays that bots see along: every one of them is free of walls, and none leads through a thick crown.
  let through = 0, open = 0;
  for (let i = 0; i < w.map.trees.length && through < 40; i++) {
    const t = w.map.trees[i], a = [t.x - 12, t.y + 1.7, t.z + 0.8] as const, b = [t.x + 12, t.y + 1.7, t.z + 0.8] as const; if (t.kind !== 0 || t.scale < 0.8 || !sees(w, ...a, ...b)) continue;
    through++; expect(view(w, ...a, ...b)).toBe(0); expect(veiled(w, ...a, ...b)).toBe(true);
  }
  expect(through).toBeGreaterThan(10);
  for (let i = 0; i < 400; i++) { const x = (i % 20) * 12 - 114, z = Math.floor(i / 20) * 12 - 114, y = w.map.height(x, z) + 30; if (view(w, x, y, z, x + 30, y, z) === 1) open++; }
  expect(open).toBeGreaterThan(380);
});

it("a shot is worth more at somebody near, still and busy than at a runner far away", () => {
  const q = { d: 60, speed: 6, clear: 1, busy: false, fights: false, away: false, nears: true }, calm = 0.02;
  expect(worthIt(q, calm)).toBeLessThan(0.3); expect(worthIt({ ...q, speed: 0, busy: true, nears: false }, calm)).toBeGreaterThan(0.6); expect(worthIt({ ...q, d: 15 }, calm)).toBeGreaterThan(worthIt(q, calm));
  expect(suits(WEAPONS.sniper, 80)).toBeGreaterThan(suits(WEAPONS.smg, 80)); expect(suits(WEAPONS.shotgun, 6)).toBeGreaterThan(suits(WEAPONS.sniper, 6)); expect(suits(WEAPONS.fists, 5)).toBe(0);
});

it("a place to keep watch from has a view to one side and something at its back", () => {
  const w = getWorld("island", "S"), found = w.map.lootSpots.slice(0, 150).map((p) => watch(w, p, null)).filter((p) => p); expect(found.length).toBeGreaterThan(20);
  // The way it faces is one of ten, turned by chance, so one of the good places may look at a single trunk.
  const best = found.sort((a, b) => b!.score - a!.score).slice(0, 5); expect(best[0]!.score).toBeGreaterThan(1.5);
  expect(best.filter((q) => { const x = q!.x - Math.sin(q!.yaw) * 28, z = q!.z - Math.cos(q!.yaw) * 28; return view(w, q!.x, q!.y + 1.15, q!.z, x, w.map.height(x, z) + 1.2, z, 1) > 0; }).length).toBeGreaterThan(2);
});

it("a wounded bot with an almost empty gun finishes its med kit, then loads", async () => {
  const { r, run, start } = await room({ squad: 1 }, 1); start(); onFoot(r); const b = r.robots[0];
  await run(6); Object.assign(b.move, { x: r.world.map.lootSpots[0].x, y: r.world.map.lootSpots[0].y, z: r.world.map.lootSpots[0].z, mode: MODE.GROUND, grounded: true }); b.state.tow = false; b.state.lead = "";
  await run(1); b.inv.slots[0] = { w: "rifle", mag: 3 }; b.inv.active = 0; b.inv.ammo[WEAPONS.rifle.ammo!] = 90; b.inv.medkits = 2; b.state.hp = 60;
  let began = 0, was = 0; await run(14, () => { if (b.healUntil && !was) began++; was = b.healUntil; });
  expect(began).toBe(1); expect(b.state.hp).toBeGreaterThan(200); expect(b.inv.slots[0].mag).toBeGreaterThan(20);
}, 30000);

it("fifty bots fill up teams around the people, and the server keeps up easily", async () => {
  const { r, me, run, start, crew } = await room({ squad: 4 }, 50); expect(r.state.players.size).toBe(51);
  const n = new Map<number, number>(); for (const p of r.state.players.values()) n.set(p.team, (n.get(p.team) ?? 0) + 1); expect(Math.max(...n.values())).toBe(4); expect(n.get(me.state.team)).toBe(4);
  expect(new Set([...r.state.players.values()].map((p: any) => p.name)).size).toBe(51); expect(new Set([...r.state.players.values()].map((p: any) => p.slot)).size).toBe(51);
  // A friend still has a place, and nobody has to go for them.
  r.onJoin({ sessionId: "friend", send() {}, sendBytes() {}, leave() {} }, { nickname: "Friend" }); expect(r.robots).toHaveLength(50); r.combatants.get("friend").state.loaded = true;
  start(); await run(60); onFoot(r); const t0 = performance.now(); await run(30); const each = (performance.now() - t0) / 900;
  expect(crew.minds.size).toBeGreaterThan(20); expect(each).toBeLessThan(12);
  r.state.phase = "lobby"; r.applySettings({ mode: "tdm" }); expect(r.state.bots).toBe(9); expect(r.robots).toHaveLength(8);
}, 60000);

it("a bot that is sniped from far away gets out of the line of fire and knows where it came from", async () => {
  const { r, me, run, start, crew, at } = await room({ squad: 1, skill: 2 }, 1); start(); onFoot(r); const b = r.robots[0], w = r.world; await run(6);
  let safe = 0, near = 0, n = 0;
  for (let k = 0; k < 3000 && n < 14; k++) {
    const p = w.map.lootSpots[(k * 37 + 5) % w.map.lootSpots.length], a = k * 2.4, x = p.x + Math.cos(a) * 14, z = p.z + Math.sin(a) * 14, qx = x + Math.cos(a) * 125, qz = z + Math.sin(a) * 125, y = w.groundAt(x, z, w.map.height(x, z) + 1), qy = w.groundAt(qx, qz, w.map.height(qx, qz) + 1);
    if (y < 1 || qy < 1 || Math.hypot(qx, qz) > w.map.radius - 10 || !sees(w, qx, qy + 1.6, qz, x, y + 1, z, 0.5)) continue;
    n++;
    for (const [c, X, Y, Z] of [[b, x, y, z], [me, qx, qy, qz]] as const) { Object.assign(c.move, { x: X, y: Y, z: Z, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, down: false, swim: false }); c.state.tow = false; c.state.lead = ""; c.state.hp = 250; c.healUntil = c.reloadUntil = 0; }
    b.inv.slots[0] = { w: "smg", mag: 30 }; b.inv.active = 0; crew.minds.delete(b); crew.side(b).clear(); r.state.zone.r = r.state.zone.nr = 5000; await run(0.6);
    const from = { ...b.move }, yaw = Math.atan2(-(from.x - qx), -(from.z - qz));
    me.inv.slots[0] = { w: "sniper", mag: 5 }; me.inv.active = 0; me.nextFire = 0; me.move.x = qx; me.move.z = qz;
    // Past the ear: nobody was hit, and the bot still has to understand it.
    const o = [qx, qy + 1.5, qz], dx = from.x + Math.cos(yaw) * 1.2 - o[0], dy = from.y + 1.2 - o[1], dz = from.z - Math.sin(yaw) * 1.2 - o[2], l = Math.hypot(dx, dy, dz); me.shotAt = at(); crew.heard(me, o, [dx / l, dy / l, dz / l], 400);
    const t = crew.side(b).get(me); if (t && Math.hypot(t.x - qx, t.z - qz) < 25) near++;
    await run(7, () => { me.move.x = qx; me.move.y = qy; me.move.z = qz; });
    if (!sees(w, qx, qy + 1.6, qz, b.move.x, b.move.y + heightOf(b.move.stance) * 0.6, b.move.z, 0.4)) safe++;
  }
  expect(n).toBe(14); expect(near).toBeGreaterThan(11); expect(safe).toBeGreaterThan(6);
}, 60000);

it("nobody is knocked down outside a royale", async () => {
  for (const [mode, squad, down] of [["tdm", 0, false], ["survival", 2, false], ["classic", 2, true]] as const) {
    const { r, me, run, start, kills } = await room({ mode, squad, ...(mode === "classic" ? {} : { map: "depot" }) }, 3); start(); await run(mode === "classic" ? 1 : 12); onFoot(r);
    // Somebody whose team mate is still on their feet, so that only the mode decides.
    const all = [me, ...r.robots], c = all.find((q: any) => all.some((o: any) => o !== q && o.state.team === q.state.team)); expect(c).toBeTruthy();
    c.move.mode = MODE.GROUND; c.state.alive = true; c.move.down = false; c.state.safe = false; c.safeUntil = 0; c.state.hp = 1; r.hurt(c, 50, null, "fall", 0, 0); expect(c.move.down, mode).toBe(down); expect(kills.at(-1).down, mode).toBe(down); expect(c.state.alive, mode).toBe(down);
  }
}, 40000);

it.each([[{ map: "island", size: "L" }, 50], [{ map: "desert", size: "L" }, 50], [{ mode: "survival", map: "depot" }, 9], [{ mode: "survival", map: "town" }, 9], [{ mode: "survival", map: "range" }, 9]] as const)("bots climb the ladders of %o and come down again", async (o, n) => {
  {
    const { r, run, start, crew } = await room({ squad: 1, ...o }, n), list = r.world.map.ladders as any[]; start(); onFoot(r); for (let i = 0; i < 60 && !(r.state.phase === "playing" && r.robots.every((q: any) => crew.minds.has(q) || q.move.mode !== MODE.GROUND)); i++) await run(1); await run(3);
    // Nobody sees or wants anything: only the way counts.
    crew.look = crew.roam = crew.travel = crew.engage = crew.heard = crew.struck = () => {}; r.state.zone.r = r.state.zone.nr = 5000; r.hurt = () => 0;
    const w = r.world, all = list.slice(0, r.robots.length).map((l, i) => { const c = r.robots[i], x = l.x - l.nx * 1.2, z = l.z - l.nz * 1.2; return { c, l, foot: { x: l.x + l.nx * 2.5, y: 0, z: l.z + l.nz * 2.5 }, top: { x, y: w.groundAt(x, z, l.y1 + 0.5, 0.12), z }, up: false, down: false }; });
    for (const q of all) { q.foot.y = w.groundAt(q.foot.x, q.foot.z, q.l.y0 + 1.2, 0.12); Object.assign(q.c.move, { ...q.foot, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, climb: false, swim: false }); q.c.state.tow = false; q.c.state.lead = ""; q.c.state.alive = true; }
    await run(0.3);
    const send = (to: "top" | "foot") => { for (const q of all) { const m = crew.minds.get(q.c); crew.halt(m); m.clear = false; m.foe = m.by = m.nest = m.post = null; m.pinned = m.fails = 0; m.nextPost = Infinity; crew.goTo(m, q[to], 0.2); } };
    const there = (q: any, p: any) => q.c.move.grounded && !q.c.move.climb && Math.abs(q.c.move.y - p.y) < 0.9 && Math.hypot(q.c.move.x - p.x, q.c.move.z - p.z) < 3;
    send("top"); await run(20, () => { for (const q of all) q.up ||= there(q, q.top); }); send("foot"); await run(26, () => { for (const q of all) q.down ||= q.up && there(q, q.foot); });
    const bad = all.filter((q) => !q.up || !q.down).map((q) => `${(q.l.y1 - q.l.y0).toFixed(1)} m ${q.up ? "down" : "up"} at ${q.l.x.toFixed(0)},${q.l.z.toFixed(0)}`);
    expect(all.length).toBeGreaterThan(1); expect(bad).toEqual([]);
  }
}, 60000);

it("a ladder beside the way does not hold a bot", async () => {
  const { r, run, start, crew } = await room({ squad: 1, map: "island", size: "S" }, 50), list = r.world.map.ladders as any[]; start(); onFoot(r); for (let i = 0; i < 60 && !(r.state.phase === "playing" && r.robots.every((q: any) => crew.minds.has(q))); i++) await run(1); await run(3);
  crew.look = crew.roam = crew.travel = crew.engage = crew.heard = crew.struck = () => {}; r.state.zone.r = r.state.zone.nr = 5000; r.hurt = () => 0; let bad: string[] = [];
  for (const side of [-1, 1]) {
    // From the foot of every ladder to the far side of what it leans on.
    const all = r.robots.map((c: any, i: number) => ({ c, l: list[i % list.length], far: 10 + 14 * Math.floor(i / list.length) }));
    for (const { c, l, far } of all) {
      const x = l.x + l.nx * 0.5, z = l.z + l.nz * 0.5, m = crew.minds.get(c); Object.assign(c.move, { x, z, y: r.world.groundAt(x, z, l.y0 + 0.8, 0.12), vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, climb: false, swim: false }); c.state.tow = false; c.state.lead = ""; c.state.alive = true;
      crew.halt(m); m.clear = false; m.foe = m.by = m.nest = m.post = m.rung = null; m.pinned = m.fails = 0; m.nextPost = Infinity; const gx = l.x - l.nx * far + l.nz * side * 7, gz = l.z - l.nz * far - l.nx * side * 7; crew.goTo(m, { x: gx, y: r.world.groundAt(gx, gz, l.y0 + 1.5, 0.12), z: gz }, 0.5);
    }
    await run(12);
    for (const { c, l, far } of all) if (c.move.climb || Math.hypot(c.move.x - l.x, c.move.z - l.z) < 2) bad.push(`${l.x.toFixed(0)},${l.z.toFixed(0)} far ${far} side ${side} ${c.move.climb ? "climbs" : "stands"}`);
  }
  expect(bad).toEqual([]);
}, 60000);

it("bots aim like a hand: worse at whoever dodges, late when somebody turns around, and better with every level", () => {
  /** Share of the time the view points at a body 12 m away, and how long it runs on in the old direction after a turn. */
  const track = (level: number, dodges: boolean) => {
    let on = 0, n = 0, late = 0, turns = 0;
    for (let k = 0; k < 30; k++) {
      const aim = new Aim(); let yaw = 0.3, pitch = 0, x = 0, v = 0, flip = 0, turned = -1, dir = 1;
      for (let t = 0; t < 8000; t += 1000 / 30) {
        if (dodges && t > flip) { if (turned < 0 && t > 1500) turned = t; flip = t + 450 + Math.random() * 500; dir = -dir; v = 3.6 * dir; } x += v / 30;
        const [side, up] = aim.step("him", { x, y: 1, z: -12 }, { x: 0, y: 1.5, z: 0 }, { vx: 0, vz: 0 }, yaw, pitch, t, 1 / 30, SKILL[level]); yaw += side; pitch += up;
        if (turned >= 0 && -Math.sign(side) === Math.sign(v)) { late += t - turned; turns++; turned = -1; }
        if (t > 1000) { n++; if (Math.abs(-Math.tan(yaw) * 12 - x) < 0.28) on++; }
      }
    }
    return { on: on / n, late: late / Math.max(1, turns) };
  };
  const calm = [0, 1, 2].map((l) => track(l, false).on), wild = [0, 1, 2].map((l) => track(l, true));
  expect(calm[2]).toBeGreaterThan(0.85); expect(calm[2]).toBeGreaterThan(calm[0]);
  for (const l of [0, 1, 2]) { expect(wild[l].on).toBeLessThan(calm[l] * 0.6); expect(wild[l].late).toBeGreaterThan(100); }
  expect(wild[2].on).toBeGreaterThan(wild[0].on); expect(wild[0].late).toBeGreaterThan(wild[2].late);
});

it("bots give a pistol away for a bigger gun, and hardly any is left with one once the houses are searched", async () => {
  const { r, run, start, crew } = await room({ squad: 1 }, 50); start(); let small = 0, n = 0;
  await run(75); for (let i = 0; i < 8; i++) { await run(10); for (const c of r.robots) if (c.state.alive && c.move.mode === MODE.GROUND) { n++; if (!crew.big(c)) small++; } }
  expect(n).toBeGreaterThan(40); expect(small / n).toBeLessThan(0.2);
  onFoot(r);
  // Two pistols in the hands and a rifle on the ground a few steps away.
  const c = r.robots.find((q: any) => q.state.alive && q.move.mode === MODE.GROUND), m = crew.minds.get(c), guns: [string, any][] = []; r.state.loot.forEach((q: any, k: string) => { if (["rifle", "scar", "ak", "smg", "pdw"].includes(q.kind) && q.n > 0 && !r.crated.has(k)) guns.push([k, q]); });
  crew.look = () => {}; r.hurt = () => 0; r.state.zone.r = r.state.zone.nr = 5000; for (const q of r.robots) if (q !== c) q.move.x += 3000; let got = 0;
  for (const [, l] of guns.slice(0, 10)) {
    crew.halt(m); m.clear = false; m.foe = m.by = m.track = m.nest = m.post = m.rung = null; m.loot = ""; m.scan = 0; m.fails = 0; m.ban.clear(); c.shun.clear(); c.healUntil = c.reloadUntil = 0;
    c.inv.slots = [{ w: "pistol", mag: 15 }, { w: "magnum", mag: 7 }]; Object.assign(c.move, { x: l.x, y: l.y, z: l.z, vx: 0, vy: 0, vz: 0, climb: false, grounded: true });
    await run(8); if (WEAPONS[c.inv.slots[c.inv.active].w as "rifle"].cls !== "pistol") got++;
  }
  expect(got).toBeGreaterThan(7);
}, 60000);

it.each([["island", "S"], ["city", "S"]])("bots climb and jump through windows and over walls on %s %s", async (map, size) => {
  const { r, run, start, crew } = await room({ map, size, squad: 1 }, 30), nav = crew.paths.nav; let begun = 0, natural = 0, failed = 0; const hurt: string[] = [], old = crew.leap;
  crew.leap = function (c: any, m: any, ...a: any[]) { const first = !m.leapAt, step = m.step, way = m.way, on = old.call(this, c, m, ...a); if (first && m.leapAt) begun++; if (!on && way && (m.step > step || (m.way === null && !m.wants))) natural++; else if (!on) failed++; return on; };
  start(); await run(100); onFoot(r); crew.leap = old;
  // Every kind of them, one after the other: sills of windows first, and from upper floors too.
  const all: { a: any; b: any; high: number }[] = []; const at = (i: number) => ({ x: nav.x[i], y: nav.y[i], z: nav.z[i] });
  for (const [i, to] of nav.leaps) for (const j of to) { const a = at(i), b = at(j), roof = (p: any) => r.world.raycast(p.x, p.y + 1.5, p.z, 0, 1, 0, 12, false) < 12; if (roof(a) || roof(b)) all.push({ a, b, high: a.y - b.y }); }
  const pick = [...all.filter((q) => q.high > 2).filter((_, i, l) => i % Math.ceil(l.length / 8) === 0), ...all.filter((q) => q.high <= 2).filter((_, i, l) => i % Math.ceil(l.length / 16) === 0)];
  expect(pick.length).toBeGreaterThan(10); crew.look = () => {}; crew.think = () => {}; r.state.zone.r = r.state.zone.nr = 5000; r.hurt = (q: any, a: number, by: any, src: string) => { if (q === c) hurt.push(`${a.toFixed(1)} ${src} ${by ? "by somebody" : ""} at ${c.move.y.toFixed(1)}`); return 0; };
  const c = r.robots.find((q: any) => q.state.alive && !q.state.ride), m = crew.minds.get(c); for (const q of r.robots) if (q !== c) q.move.x += 3000; let good = 0;
  for (const { a, b } of pick) {
    crew.halt(m); m.clear = m.run = m.dash = false; m.foe = m.by = m.track = m.nest = m.post = m.rung = m.nade = null; m.leapAt = 0; c.healUntil = c.reloadUntil = 0;
    Object.assign(c.move, { x: a.x, y: a.y, z: a.z, vx: 0, vy: 0, vz: 0, climb: false, swim: false, down: false, stance: 0, vault: 0, mode: MODE.GROUND, grounded: true });
    m.goal = { ...b }; m.way = [{ ...a }, { ...b, leap: true }]; m.step = 1; let ok = false;
    await run(4, () => { const l = Math.hypot(b.x - a.x, b.z - a.z), along = ((c.move.x - a.x) * (b.x - a.x) + (c.move.z - a.z) * (b.z - a.z)) / l; if (c.move.grounded && along > 0.95 && along < l + 1.6 && (a.y - b.y < 2 ? Math.abs(c.move.y - b.y) < 0.8 : a.y - c.move.y > 1)) ok = true; }); if (ok) good++;
  }
  expect(good / pick.length).toBeGreaterThan(0.85); expect(hurt).toEqual([]); expect(natural).toBeGreaterThan(3); expect(failed / begun).toBeLessThan(0.2);
}, 60000);

it("whoever waits for a better shot takes it before the target is close, and without a long rifle nobody waits", async () => {
  const { r, me, start, crew, run, at } = await room({ map: "desert", squad: 1, skill: 2 }, 1); start(); await run(8); onFoot(r);
  const b = r.robots[0], w = r.world, places = w.map.parks.flatMap((p: any) => Array.from({ length: 12 }, (_, i) => ({ x: p.x, y: w.map.height(p.x, p.z), z: p.z, dx: Math.cos(i * 0.524), dz: Math.sin(i * 0.524) })));
  // Open ground, on which somebody can be seen at every distance.
  const open = places.find((p: any) => p.y > 1 && [15, 25, 35, 45, 55, 60, 65, 70].every((d) => { const x = p.x + p.dx * d, z = p.z + p.dz * d, y = w.map.height(x, z); return y > 0.5 && view(w, p.x, p.y + 1.5, p.z, x, y + 1.1, z) > 0.95; })); expect(open).toBeTruthy(); const { dx, dz } = open;
  r.state.zone.r = r.state.zone.nr = 5000; r.hurt = () => 0; crew.roam = () => {}; let shot = 0, dist = 0; const fire = r.fire.bind(r); r.fire = (c: any, m: any) => { if (c === b && !shot) { shot = at(); dist = Math.hypot(me.move.x - b.move.x, me.move.z - b.move.z); } fire(c, m); };
  const go = async (gun: string, from: number, speed: number, s: number) => {
    shot = 0; crew.minds.delete(b); crew.sides.clear(); b.shotAt = b.hurtAt = me.shotAt = me.hurtAt = -99999; b.inv.slots = [{ w: gun, mag: 5 }, null]; b.inv.active = 0; b.reloadUntil = b.healUntil = 0; const t0 = at(); let d = from;
    Object.assign(b.move, { x: open.x, y: open.y, z: open.z, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, stance: 0 }); b.state.yaw = Math.atan2(-dx, -dz); b.state.pitch = 0;
    // They look away, so that nobody could know that they noticed anything.
    await run(s, () => { if (shot) return; if (crew.minds.get(b)) crew.minds.get(b).guile = 1; d = Math.max(3, d - speed / 30); const x = b.move.x + dx * d, z = b.move.z + dz * d; Object.assign(me.move, { x, y: w.map.height(x, z), z, vx: -dx * speed, vy: 0, vz: -dz * speed, mode: MODE.GROUND, grounded: true, stance: 0, down: false }); me.state.yaw = b.state.yaw; me.state.hp = 250; });
    return { shot: shot > 0, s: (shot - t0) / 1000, dist };
  };
  const rifle = await go("rifle", 60, 0, 12), comes = await go("sniper", 70, 5, 16), waits = await go("sniper", 65, 0, 16);
  expect(rifle.shot).toBe(true); expect(rifle.s).toBeLessThan(3); expect(comes.shot).toBe(true); expect(comes.dist).toBeGreaterThan(25); expect(waits.shot).toBe(true); expect(waits.s).toBeLessThan(9);
}, 60000);

it("only bots with a long rifle keep watch from a place, and no bot of a team without people is an exception", async () => {
  // In some matches hardly anybody finds a long rifle or lives long enough to use it.
  let posts = 0, wrong = 0; for (let match = 0; match < 3 && posts < 20; match++) {
  const { r, crew, start, run } = await room({ squad: 1, skill: 2 }, 50); start(); onFoot(r);
  await run(60); for (let i = 0; i < 60; i++) { await run(3); for (const c of r.robots) { const m = crew.minds.get(c); if (!c.state.alive || c.move.mode !== MODE.GROUND || !m?.post || !crew.at(c, m.post, 1.1)) continue; posts++; if (crew.long(c) < 0) wrong++; } }
  r.onDispose?.(); }
  expect(posts).toBeGreaterThan(5); expect(wrong / posts).toBeLessThan(0.05);
}, 90000);

it("team mates lie down in the grass beside a person who does, stay down when they shoot, and get up again with them", async () => {
  const { r, me, crew, start, run, at } = await room({ squad: 4, skill: 1 }, 7); start(); await run(8); onFoot(r);
  const w = r.world, pals = r.robots.filter((c: any) => c.state.team === me.state.team); expect(pals.length).toBeGreaterThan(1); r.state.zone.r = r.state.zone.nr = 5000;
  const spots = w.map.lootSpots.flatMap((p: any) => w.hides(p.x, p.z, 45)).map(([x, z]: number[]) => ({ x, y: w.map.height(x, z), z })), g = spots.find((p: any) => w.hidden(p, 2) && p.y > 1 && w.hides(p.x, p.z, 10).length > 4); expect(g).toBeTruthy();
  let low = 2; const hold = () => { Object.assign(me.move, { ...g, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, stance: low, down: false }); };
  pals.forEach((c: any, i: number) => { const x = g.x + 5 + i, z = g.z + 4; Object.assign(c.move, { x, y: w.map.height(x, z), z, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, stance: 0 }); c.state.ride = ""; c.inv.slots = [{ w: "sniper", mag: 5 }, { w: "rifle", mag: 30 }]; });
  const down = () => pals.filter((c: any) => c.move.stance > 1.5 && Math.hypot(c.move.x - g.x, c.move.z - g.z) < 24).length;
  for (const c of r.robots) if (!pals.includes(c)) c.move.x += 3000;
  await run(18, hold); expect(down()).toBe(pals.length); expect(pals.filter((c: any) => w.hidden(c.move, c.move.stance)).length).toBeGreaterThan(0); expect(pals.every((c: any) => WEAPONS[c.inv.slots[c.inv.active].w as "sniper"].cls === "sniper")).toBe(true);
  // A shot at something far away does not make them jump up.
  me.shotAt = at(); await run(4, hold); expect(down()).toBe(pals.length);
  low = 0; await run(8, () => { hold(); }); expect(down()).toBe(0);
}, 60000);

it("bots trade the gun they need least for a better one, never for a worse one, and take the right one of two in a fight", async () => {
  const { r, me, crew, start, run } = await room({ squad: 1, skill: 1 }, 6); start(); await run(8); onFoot(r);
  const c = r.robots[0], far: any = r.crewOfBots.paths.far, w = r.world, flat = () => { for (;;) { const q = far.spot(0, 0, 200); if (Math.abs(w.map.height(q.x + 4, q.z + 1) - q.y) < 0.3 && w.clear(q.x + 4, q.z + 1, 0.8, q.y + 0.5, q.y + 1.8) && view(w, q.x, q.y + 0.7, q.z, q.x + 4, q.y + 0.7, q.z + 1) === 1) return q; } }, at = flat(); r.state.zone.r = r.state.zone.nr = 5000; r.hurt = () => 0; for (const q of [me, ...r.robots.slice(1)]) q.move.x += 3000;
  const lay = async (has: [string, number][], kind: string, n: number) => {
    const m = crew.minds.get(c), look = crew.look; crew.look = () => {}; r.state.loot.clear(); crew.halt(m); m.clear = false; m.foe = m.by = m.track = m.nest = m.post = m.rung = null; m.loot = ""; m.scan = m.fails = 0; m.ban.clear(); c.shun.clear(); c.healUntil = c.reloadUntil = 0; crew.sides.clear();
    c.inv.slots = has.map(([w, mag]) => ({ w, mag })); c.inv.active = 0; for (const k of Object.keys(c.inv.ammo)) c.inv.ammo[k] = 60; Object.assign(c.move, { ...at, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, climb: false, stance: 0 });
    const l = [...r.state.loot.values()]; expect(l.length).toBe(0); dropLoot(r.state, r.world, kind as any, n, at.x + 4, at.y, at.z + 1); await run(12); crew.look = look; return c.inv.slots.map((g: any) => g?.w).sort().join();
  };
  expect(await lay([["shotgun", 5], ["smg", 30]], "rifle", 30)).toContain("rifle"); expect(await lay([["smg", 30], ["pdw", 25]], "ak", 30)).toContain("ak"); expect(await lay([["scar", 30], ["rifle", 30]], "scout", 5)).toContain("scout");
  expect(await lay([["rifle", 30], ["sniper", 5]], "smg", 30)).toBe("rifle,sniper"); expect(await lay([["rifle", 30], ["shotgun", 5]], "pistol", 15)).toBe("rifle,shotgun");
  // The hand holds what fits the distance.
  const m = crew.minds.get(c), fight = (d: number) => { crew.look = () => { m.clear = true; m.foe = me; m.seen = 0; }; Object.assign(me.move, { x: c.move.x + d, y: c.move.y, z: c.move.z, mode: MODE.GROUND }); me.state.alive = true; };
  c.inv.slots = [{ w: "shotgun", mag: 5 }, { w: "rifle", mag: 30 }]; c.inv.active = 0; await run(3, () => fight(45)); expect(c.weapon.id).toBe("rifle"); await run(4, () => fight(7)); expect(c.weapon.id).toBe("shotgun");
}, 60000);

it("at night bots carry a light until it gives them away, slip past the dead, and use the knife before the gun", async () => {
  const { r, me, start, crew, run, at } = await room({ squad: 1, skill: 1, zombies: true }, 1); start(); await run(8); onFoot(r);
  const b = r.robots[0], w = r.world, z = r.dead; r.state.zone.r = r.state.zone.nr = 5000; r.hurt = () => 0; const roam = crew.roam.bind(crew), stay = (c: any, m: any) => crew.halt(m); crew.roam = stay;
  const open = w.map.parks.find((p: any) => p.y > 1 && [5, 12, 25, 40].every((d) => Math.abs(w.map.height(p.x + d, p.z) - p.y) < 2.5 && view(w, p.x, p.y + 1.5, p.z, p.x + d, w.map.height(p.x + d, p.z) + 1.1, p.z) > 0.95) && [110, 105, 100, 95, 90, 85, 80, 75, 70, 65].some((d) => { const y = w.map.height(p.x + d, p.z); if (y < 1 || Math.abs(y - p.y) > 20 || view(w, p.x, p.y + 1.5, p.z, p.x + d, y + 1.5, p.z) < 0.95) return false; p.far = d; return true; })); expect(open).toBeTruthy();
  let shots = 0, cuts = 0; const fire = r.fire.bind(r); r.fire = (c: any, m: any) => { if (c === b) shots++; fire(c, m); }; r.broadcast = (t: string, m: any) => { if (t === "knife" && m[1] === "slash") cuts++; };
  const spot = (d: number) => ({ x: open.x + d, y: w.map.height(open.x + d, open.z), z: open.z });
  // Only those a test asks for rise.
  const rise = z.rise.bind(z); z.rise = () => ({ pack: {} }); const clean = (d: number) => {
    z.all.length = 0; z.given.clear(); crew.minds.delete(b); crew.sides.clear(); shots = cuts = 0; b.shotAt = b.hurtAt = me.shotAt = me.hurtAt = -99999; b.inv.slots = [{ w: "rifle", mag: 30 }, null]; b.inv.active = 0; b.reloadUntil = b.healUntil = 0;
    Object.assign(b.move, { ...spot(0), vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, stance: 0 }); b.state.yaw = -Math.PI / 2; stand(d);
  }, stand = (d: number) => { Object.assign(me.move, { ...spot(d), vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, stance: 0, down: false }); me.state.yaw = -Math.PI / 2; me.state.hp = 250; };
  clean(400); await run(4); expect(b.state.lamp).toBe(false);
  r.state.startAt -= r.state.duration * 60000 * 0.45; expect(crew.dark < 1).toBe(true); await run(4); expect(crew.dark).toBe(1); expect(b.state.lamp).toBe(true);
  // Somebody with a light is about: out with it. Somebody without one it only sees by its own.
  clean(25); me.state.lamp = true; await run(5, () => stand(25)); expect(b.state.lamp).toBe(false); expect(shots).toBeGreaterThan(0); me.state.lamp = false;
  clean(25); b.state.lamp = true; crew.roam = roam; await run(12, () => stand(25)); crew.roam = stay; expect(shots).toBeGreaterThan(0);
  // In the dark somebody without a light is not made out from far away. One with a lamp on, or who fires, is.
  crew.shine = () => { b.state.lamp = false; }; const seen = async (d: number, on: boolean, fires = false) => { clean(d); me.state.lamp = on; let n = 0; await run(4, () => { stand(d); if (fires) me.shotAt = at(); if (crew.minds.get(b)?.clear) n++; }); me.state.lamp = false; return n > 0; };
  expect(await seen(38, false)).toBe(false); expect(await seen(38, true)).toBe(true); expect(await seen(38, false, true)).toBe(true); expect(await seen(9, false)).toBe(true);
  // From further off a light is no target, but the bot knows where somebody is. That holds for every level.
  for (const level of [0, 2]) { r.state.skill = level; const know = async (on: boolean) => { clean(open.far); me.state.lamp = on; let yes = false; await run(12, () => { stand(open.far); const t = [...crew.side(b).values()][0] as any; yes ||= !!t && Math.hypot(t.x - me.move.x, t.z - me.move.z) < 25; }); me.state.lamp = false; return yes; }; expect(await know(false)).toBe(false); expect(await know(true)).toBe(true); }
  r.state.skill = 1;
  // A lamp shows whoever it falls on, also when somebody else carries it.
  expect(crew.range({ move: me.move, state: me.state, shotAt: -99999 }, 25, 70, at())).toBeLessThan(25); clean(25); await run(1, () => { stand(25); b.state.lamp = true; b.state.yaw = -Math.PI / 2; }); b.state.lamp = true; b.state.yaw = -Math.PI / 2; me.shotAt = -99999; expect(crew.range(me, 25, 70, at())).toBeGreaterThanOrEqual(25); b.state.yaw = Math.PI / 2; expect(crew.range(me, 25, 70, at())).toBeLessThan(25);
  delete crew.shine;
  // One that wanders by and knows of nothing is left in peace, and is not told by loud steps either.
  clean(400); const calm = rise(open.x + 12, open.z, at()); await run(5, () => { calm.target = null; Object.assign(calm, { x: open.x + 12, z: open.z, y: spot(12).y, s: 1, yaw: -Math.PI / 2, hp: 100 }); }); expect(shots).toBe(0); expect(b.move.stance).toBeGreaterThan(0.8);
  // One that comes for it gets the knife. A whole crowd is something else.
  clean(400); const one = rise(open.x + 8, open.z, at() - 9000); await run(10, () => { if (one.s !== 5) { one.target ??= b; one.seen = at(); } }); expect(cuts).toBeGreaterThan(1); expect(shots).toBe(0); expect(one.s).toBe(5);
  // With the dead around nobody shoots at a stranger far away, but does at one who is close.
  const crowd = () => { r.state.alive = 20; for (let i = 0; i < 5; i++) { const q = z.all[i] ?? rise(open.x - 45, open.z + i * 3, at()); Object.assign(q, { target: null, x: open.x - 45, z: open.z + i * 3, s: 1, yaw: 0, hp: 100 }); } };
  clean(40); crowd(); await run(5, () => { stand(40); crowd(); }); const far = shots; clean(13); crowd(); await run(5, () => { stand(13); crowd(); }); expect(far).toBe(0); expect(shots).toBeGreaterThan(0);
}, 60000);

it("bots take a vehicle for a long way, bring a team mate along, and get out where they wanted to be", async () => {
  const { r, start, crew, run, at } = await room({ squad: 2, skill: 1, size: "L" }, 7); start(); await run(5); r.state.zone.r = r.state.zone.nr = 5000; r.hurt = () => 0; crew.foes = () => []; crew.heard = () => {}; crew.hurry = () => false;
  const far = crew.paths.far, team = new Map<number, any[]>(); for (const c of r.robots) team.set(c.state.team, [...(team.get(c.state.team) ?? []), c]);
  const cars = [...r.garage.all.values()], groups = [...team.values()].filter((l) => l.every((c) => c.state.bot)).map((l) => l.sort((a: any, b: any) => (a.state.id < b.state.id ? -1 : 1))), trips = groups.slice(0, 4).map((l, i) => {
    const v: any = cars[i]; v.fuel = 80; let to: any; for (let k = 0; k < 500; k++) { to = far.spot(v.drive.x, v.drive.z, 380); if (Math.hypot(to.x - v.drive.x, to.z - v.drive.z) > 220 && Math.hypot(to.x - v.drive.x, to.z - v.drive.z) < 360) break; }
    l.forEach((c: any) => { const p = far.spot(v.drive.x, v.drive.z, 14); Object.assign(c.move, { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true }); c.inv.slots = [{ w: "rifle", mag: 30 }, null]; }); return { l, v, to, from: at(), wheel: false, beside: false, done: 0, left: Infinity };
  });
  // Nobody sets out for a place of their own.
  const still = () => { Object.assign(r.state.zone, { stage: 4, r: 5000, nr: 5000, shrinking: false }); }; still(); expect(trips.length).toBeGreaterThan(2); const roam = crew.roam.bind(crew);
  crew.roam = (c: any, m: any, ...a: any[]) => { const t = trips.find((q) => q.l.includes(c)); if (!t) return; if (t.l[0] === c) { if (!t.wheel) crew.goTo(m, t.to, 0.5); } else if (!t.done) roam(c, m, ...a); };
  for (let i = 0; i < 95 && trips.some((t) => !t.done); i++) { await run(1, still); for (const t of trips) { const c = t.l[0]; if (c.state.ride && c.state.seat === 0) t.wheel = true; if (t.l[1]?.state.ride && t.l[1].state.seat > 0) t.beside = true; if (t.wheel && !c.state.ride && !t.done) { t.done = at(); t.left = Math.hypot(c.move.x - t.to.x, c.move.z - t.to.z); expect(c.state.alive).toBe(true); } } }
  // Trees and hills differ from match to match, and now and then one is wrecked on the way.
  const good = trips.filter((t) => t.left < 60); expect(trips.filter((t) => t.wheel).length).toBeGreaterThanOrEqual(trips.length - 1); expect(good.length).toBeGreaterThanOrEqual(trips.length / 2); expect(trips.some((t) => t.beside)).toBe(true);
}, 60000);

it("bots stay with a person of the team who walks on, however many others wait for a way", async () => {
  const { r, me, run, start, crew } = await room({ squad: 4, size: "L", skill: 1 }, 15); const hurt = r.hurt.bind(r); r.hurt = (c: any, ...a: any[]) => (c.state.team === me.state.team ? 0 : hurt(c, ...a));
  start(); await run(6); onFoot(r); crew.foes = () => []; const w = r.world, far = crew.paths.far, mates = r.robots.filter((c: any) => c.state.team === me.state.team); expect(mates).toHaveLength(3);
  let legs: any[] = []; for (let i = 0; i < 200 && !legs.length; i++) {
    const a = far.spot(0, 0, 400), b = a && far.spot(a.x, a.z, 300); if (!b || Math.hypot(a.x - b.x, a.z - b.z) < 190) continue;
    const g = far.way(a, b, false); let s = g.next(); while (!s.done) s = g.next(); if (s.value && !s.value.some((l: any) => l.wet)) legs = s.value;
  }
  expect(legs.length).toBeGreaterThan(5); const P = { x: legs[0].x, y: legs[0].y, z: legs[0].z }, put = (c: any, q: any) => { c.state.tow = false; c.state.lead = ""; Object.assign(c.move, { x: q.x, y: q.y, z: q.z, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, climb: false, swim: false, down: false, stance: 0 }); };
  // Two have a rifle. The third still looks for a gun, and may go a little further for it.
  mates.forEach((c: any, i: number) => { put(c, far.spot(P.x, P.z, 8)); crew.minds.delete(c); c.inv.slots = i < 2 ? [{ w: "rifle", mag: 30 }, null] : [null, null]; c.inv.active = 0; c.inv.ammo[WEAPONS.rifle.ammo!] = i < 2 ? 90 : 0; });
  let k = 1, n = 0, stood = 0; const sum = [0, 0, 0]; const last = new Map<any, any>();
  for (let s = 0; s < 26; s++) {
    // As on a big map with fifty of them: always a line of others with long ways to work out.
    while (crew.paths.waiting < 25) crew.paths.travel(far.spot(0, 0, 500) ?? P, far.spot(0, 0, 500) ?? P, true);
    await run(1, () => { const q = legs[k]; if (q) { const dx = q.x - P.x, dz = q.z - P.z, l = Math.hypot(dx, dz), v = 5 / 30; if (l < 0.5) k++; else { P.x += (dx / l) * v; P.z += (dz / l) * v; P.y = w.groundAt(P.x, P.z, Math.max(P.y, q.y) + 1, 0.12); } } put(me, P); Object.assign(r.state.zone, { x: 0, z: 0, nx: 0, nz: 0, r: 5000, nr: 5000, shrinking: false }); });
    for (const c of mates) { const d = Math.hypot(c.move.x - P.x, c.move.z - P.z), o = last.get(c); n++; sum[mates.indexOf(c)] += d; if (o && d > 20 && Math.hypot(o.x - c.move.x, o.z - c.move.z) < 0.5) stood++; last.set(c, { x: c.move.x, z: c.move.z }); }
  }
  expect(Math.max(sum[0], sum[1]) / 26).toBeLessThan(27); expect(sum[2] / 26).toBeLessThan(48); expect(stood / n).toBeLessThan(0.1);
}, 60000);

it("whoever goes with a person gets their way first, and one that nobody waits for is left out", async () => {
  const { crew } = await room({ squad: 4, size: "S" }, 3), p = crew.paths, a = p.far.spot(0, 0, 150), b = p.far.spot(0, 0, 150);
  const late = Array.from({ length: 20 }, () => p.travel(a, b, true)), gone = p.travel(a, b, true, { first: true, live: () => false }), mine = p.travel(a, b, true, { first: true });
  let left = 0; for (let i = 0; i < 5000 && !mine.done; i++) p.work(0.2); left = late.filter((t) => !t.done).length; expect(mine.done).toBe(true); expect(left).toBeGreaterThan(15);
  while (p.waiting) p.work(5); p.work(50); expect(gone.done).toBe(false); expect(late.every((t) => t.done)).toBe(true);
}, 30000);

it("on a roof with a low wall around it a bot knows that it has left the ladder", async () => {
  const { r, run, start, crew } = await room({ squad: 1, map: "island", size: "L" }, 20), w = r.world; start(); onFoot(r); for (let i = 0; i < 60 && !r.robots.every((q: any) => crew.minds.has(q)); i++) await run(1);
  // The roof lies a good deal lower there than the top of the ladder.
  const roofs = (w.map.ladders as any[]).map((l) => { const x = l.x - l.nx * 1.6, z = l.z - l.nz * 1.6; return { l, x, z, y: w.groundAt(x, z, l.y1 + 0.5, 0.12) }; }).filter((q) => q.y < q.l.y1 - 0.4 && q.y > q.l.y1 - 1.4).slice(0, 10), bots = r.robots.filter((c: any) => c.state.alive).slice(0, roofs.length); expect(roofs.length).toBeGreaterThan(3);
  crew.foes = () => []; crew.roam = () => {}; let lost = 0, up = 0;
  bots.forEach((c: any, i: number) => { const q = roofs[i], { l } = q, m = crew.minds.get(c); c.state.tow = false; c.state.hp = 250; Object.assign(c.move, { x: l.x + l.nx * 0.6, y: w.groundAt(l.x + l.nx * 0.6, l.z + l.nz * 0.6, l.y0 + 1.5, 0.12), z: l.z + l.nz * 0.6, vx: 0, vy: 0, vz: 0, mode: MODE.GROUND, grounded: true, climb: false, swim: false }); crew.halt(m); m.rung = { x: l.x, z: l.z, nx: l.nx, nz: l.nz, y0: l.y0, y1: l.y1, up: true }; m.rungAt = r.now; });
  await run(12, () => bots.forEach((c: any, i: number) => { const { l } = roofs[i], out = (c.move.x - l.x) * l.nx + (c.move.z - l.z) * l.nz; if (crew.minds.get(c)?.rung && out < -2.5) lost++; }));
  bots.forEach((c: any, i: number) => { if (c.move.y > roofs[i].y - 0.6 && !crew.minds.get(c)?.rung) up++; }); expect(lost).toBe(0); expect(up).toBeGreaterThanOrEqual(bots.length - 2);
}, 60000);
