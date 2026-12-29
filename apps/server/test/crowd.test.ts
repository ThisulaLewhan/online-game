import { expect, it } from "vitest";
import { MODE, WEAPONS, getWorld, heightOf, sees } from "@dropzone/shared";
import { leavesOf, veiled, view } from "../src/bots/leaves";
import { Aim } from "../src/bots/aim";
import { SKILL } from "../src/bots/crew";
import { suits, watch, worthIt } from "../src/bots/tactics";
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
  const best = found.sort((a, b) => b!.score - a!.score)[0]!, x = best.x - Math.sin(best.yaw) * 28, z = best.z - Math.cos(best.yaw) * 28;
  expect(best.score).toBeGreaterThan(1.5); expect(view(w, best.x, best.y + 1.15, best.z, x, w.map.height(x, z) + 1.2, z, 1)).toBeGreaterThan(0);
});

it("a wounded bot with an almost empty gun finishes its med kit, then loads", async () => {
  const { r, run, start } = await room({ squad: 1 }, 1); start(); const b = r.robots[0];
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
  start(); await run(60); const t0 = performance.now(); await run(30); const each = (performance.now() - t0) / 900;
  expect(crew.minds.size).toBeGreaterThan(20); expect(each).toBeLessThan(12);
  r.state.phase = "lobby"; r.applySettings({ mode: "tdm" }); expect(r.state.bots).toBe(9); expect(r.robots).toHaveLength(8);
}, 60000);

it("a bot that is sniped from far away gets out of the line of fire and knows where it came from", async () => {
  const { r, me, run, start, crew, at } = await room({ squad: 1, skill: 2 }, 1); start(); const b = r.robots[0], w = r.world; await run(6);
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
    const { r, me, run, start, kills } = await room({ mode, squad, ...(mode === "classic" ? {} : { map: "depot" }) }, 3); start(); await run(mode === "classic" ? 1 : 12);
    // Somebody whose team mate is still on their feet, so that only the mode decides.
    const all = [me, ...r.robots], c = all.find((q: any) => all.some((o: any) => o !== q && o.state.team === q.state.team)); expect(c).toBeTruthy();
    c.move.mode = MODE.GROUND; c.state.alive = true; c.move.down = false; c.state.safe = false; c.safeUntil = 0; c.state.hp = 1; r.hurt(c, 50, null, "fall", 0, 0); expect(c.move.down, mode).toBe(down); expect(kills.at(-1).down, mode).toBe(down); expect(c.state.alive, mode).toBe(down);
  }
}, 40000);

it.each([[{ map: "island", size: "L" }, 50], [{ map: "desert", size: "L" }, 50], [{ mode: "survival", map: "depot" }, 9], [{ mode: "survival", map: "town" }, 9], [{ mode: "survival", map: "range" }, 9]] as const)("bots climb the ladders of %o and come down again", async (o, n) => {
  {
    const { r, run, start, crew } = await room({ squad: 1, ...o }, n), list = r.world.map.ladders as any[]; start(); for (let i = 0; i < 60 && !(r.state.phase === "playing" && r.robots.every((q: any) => crew.minds.has(q) || q.move.mode !== MODE.GROUND)); i++) await run(1); await run(3);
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
  const { r, run, start, crew } = await room({ squad: 1, map: "island", size: "S" }, 50), list = r.world.map.ladders as any[]; start(); for (let i = 0; i < 60 && !(r.state.phase === "playing" && r.robots.every((q: any) => crew.minds.has(q))); i++) await run(1); await run(3);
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
  // Two pistols in the hands and a rifle on the ground a few steps away.
  const c = r.robots.find((q: any) => q.state.alive && q.move.mode === MODE.GROUND), m = crew.minds.get(c), guns: [string, any][] = []; r.state.loot.forEach((q: any, k: string) => { if (["rifle", "scar", "ak", "smg", "pdw"].includes(q.kind) && q.n > 0 && !r.crated.has(k)) guns.push([k, q]); });
  crew.look = () => {}; r.hurt = () => 0; r.state.zone.r = r.state.zone.nr = 5000; let got = 0;
  for (const [, l] of guns.slice(0, 10)) {
    crew.halt(m); m.clear = false; m.foe = m.by = m.track = m.nest = m.post = m.rung = null; m.loot = ""; m.scan = 0; m.fails = 0; m.ban.clear(); c.shun.clear(); c.healUntil = c.reloadUntil = 0;
    c.inv.slots = [{ w: "pistol", mag: 15 }, { w: "magnum", mag: 7 }]; Object.assign(c.move, { x: l.x, y: l.y, z: l.z, vx: 0, vy: 0, vz: 0, climb: false, grounded: true });
    await run(8); if (WEAPONS[c.inv.slots[c.inv.active].w as "rifle"].cls !== "pistol") got++;
  }
  expect(got).toBeGreaterThan(7);
}, 60000);

it.each([["island", "S"], ["city", "S"]])("bots climb and jump through windows and over walls on %s %s", async (map, size) => {
  const { r, run, start, crew } = await room({ map, size, squad: 1 }, 30), nav = crew.paths.nav; let begun = 0, natural = 0, failed = 0, hurt = 0; const old = crew.leap;
  crew.leap = function (c: any, m: any, ...a: any[]) { const first = !m.leapAt, step = m.step, way = m.way, on = old.call(this, c, m, ...a); if (first && m.leapAt) begun++; if (!on && way && (m.step > step || (m.way === null && !m.wants))) natural++; else if (!on) failed++; return on; };
  start(); await run(100); crew.leap = old;
  // Every kind of them, one after the other: sills of windows first, and from upper floors too.
  const all: { a: any; b: any; high: number }[] = []; const at = (i: number) => ({ x: nav.x[i], y: nav.y[i], z: nav.z[i] });
  for (const [i, to] of nav.leaps) for (const j of to) { const a = at(i), b = at(j), roof = (p: any) => r.world.raycast(p.x, p.y + 1.5, p.z, 0, 1, 0, 12, false) < 12; if (roof(a) || roof(b)) all.push({ a, b, high: a.y - b.y }); }
  const pick = [...all.filter((q) => q.high > 2).filter((_, i, l) => i % Math.ceil(l.length / 8) === 0), ...all.filter((q) => q.high <= 2).filter((_, i, l) => i % Math.ceil(l.length / 16) === 0)];
  expect(pick.length).toBeGreaterThan(10); crew.look = () => {}; crew.think = () => {}; r.state.zone.r = r.state.zone.nr = 5000; r.hurt = (q: any) => { if (q === c) hurt++; return 0; };
  const c = r.robots.find((q: any) => q.state.alive && !q.state.ride), m = crew.minds.get(c); for (const q of r.robots) if (q !== c) q.move.x += 3000; let good = 0;
  for (const { a, b } of pick) {
    crew.halt(m); m.clear = m.run = m.dash = false; m.foe = m.by = m.track = m.nest = m.post = m.rung = m.nade = null; m.leapAt = 0; c.healUntil = c.reloadUntil = 0;
    Object.assign(c.move, { x: a.x, y: a.y, z: a.z, vx: 0, vy: 0, vz: 0, climb: false, swim: false, down: false, stance: 0, vault: 0, mode: MODE.GROUND, grounded: true });
    m.goal = { ...b }; m.way = [{ ...a }, { ...b, leap: true }]; m.step = 1; let ok = false;
    await run(4, () => { const l = Math.hypot(b.x - a.x, b.z - a.z), along = ((c.move.x - a.x) * (b.x - a.x) + (c.move.z - a.z) * (b.z - a.z)) / l; if (c.move.grounded && along > 0.95 && along < l + 1.6 && (a.y - b.y < 2 ? Math.abs(c.move.y - b.y) < 0.8 : a.y - c.move.y > 1)) ok = true; }); if (ok) good++;
  }
  expect(good / pick.length).toBeGreaterThan(0.85); expect(hurt).toBe(0); expect(natural).toBeGreaterThan(3); expect(failed / begun).toBeLessThan(0.2);
}, 60000);
