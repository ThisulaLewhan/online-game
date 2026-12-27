import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { AMMO, ARMOR_VALUE, BOOMS, BTN, DOWN_HP, FLAG, HOLD_RADIUS, MAX_HP, MAX_MEDKITS, REVIVE_HP, VEHICLES } from "@dropzone/shared";
import { Bot, sleep, startServer, until } from "./harness";

const URL_ = "http://localhost:2611";
let srv: ChildProcess;
beforeAll(async () => { srv = await startServer(2611, { DROPZONE_TEST: "1" }); }, 20000);
afterAll(() => void srv.kill());

async function match(n: number, mode: string, teams?: number[], map = "island") {
  const host = await new Bot(URL_, "P0").create({ mode, map, minPlayers: Math.min(n, 2), duration: 5, target: 0 });
  const all = [host, ...(await Promise.all(Array.from({ length: n - 1 }, (_, i) => new Bot(URL_, `P${i + 1}`).join(host.state.code))))];
  teams?.forEach((t, i) => all[i].room.send("team", t));
  all.slice(1).forEach((b) => b.room.send("ready", true));
  await until(() => host.others.length === n - 1 && host.others.every((p) => p.ready) && (!teams || all.every((b, i) => host.state.players.get(b.room.sessionId).team === teams[i])));
  host.room.send("start");
  await until(() => all.every((b) => b.state.phase === "playing"), 8000, "playing");
  return all;
}
/** Aims for a moment first: a shot from the hip scatters. */
const snipe = async (b: Bot, x: number, y: number, z: number) => { await press(b, BTN.AIM, 200); b.shootAt(x, y, z); };
const leave = (all: Bot[]) => Promise.all(all.map((b) => b.room.leave()));
const press = async (b: Bot, buttons: number, ms: number, yaw = 0) => { const end = Date.now() + ms; while (Date.now() < end) { b.input(buttons, yaw); await sleep(33); } };
const poi = (b: Bot, i = 0) => b.world.map.pois[i];
/** Flat, empty ground in the fort yard. */
const yard = (b: Bot, dx = 0, dz = 0): [number, number, number] => { const p = poi(b), x = p.x + 4 + dx, z = p.z + 13 + dz; return [x, b.world.map.height(x, z), z]; };

it.concurrent("opens, shuts and breaks doors for everyone", async () => {
  const all = await match(2, "blitz"), [a, b] = all, i = a.world.map.doors.findIndex((d) => d.w > 1.2 && a.world.clear(d.x + Math.sin(d.yaw) * 9, d.z + Math.cos(d.yaw) * 9, 0.6, d.y + 0.4, d.y + 1.8) && a.world.raycast(d.x + Math.sin(d.yaw) * 9, d.y + 1.4, d.z + Math.cos(d.yaw) * 9, -Math.sin(d.yaw), 0, -Math.cos(d.yaw), 9) > 8.5), d = a.world.map.doors[i], nx = Math.sin(d.yaw), nz = Math.cos(d.yaw), far: [number, number, number] = [d.x + nx * 9, d.y, d.z + nz * 9];
  a.use("door", i); await sleep(200);
  expect(b.state.doors.size).toBe(0); // out of reach
  a.test({ at: [d.x + nx * 1.2, d.y, d.z + nz * 1.2] }); await until(() => a.ack && Math.hypot(a.ack.x - d.x, a.ack.z - d.z) < 2);
  a.use("door", i); await until(() => b.state.doors.get(String(i)) === 1, 2000, "open for the other player");
  a.test({ at: [d.x, d.y, d.z] }); await sleep(120);
  a.use("door", i); await sleep(200); expect(b.state.doors.get(String(i))).toBe(1); // somebody stands in it
  a.test({ at: [d.x + nx * 1.2, d.y, d.z + nz * 1.2] }); await sleep(120);
  a.use("door", i); await until(() => !b.state.doors.has(String(i)), 2000, "shut again");
  // walking at a shut door goes nowhere, a broken one lets people through
  const side = () => (a.ack!.x - d.x) * nx + (a.ack!.z - d.z) * nz, at = Math.atan2(nx, nz);
  await press(a, BTN.FWD, 500, at); expect(side()).toBeGreaterThan(0.2);
  b.test({ at: far, inv: { slots: [{ w: "rifle", mag: 30 }, null], active: 0 } }); await until(() => b.ack && Math.hypot(b.ack.x - far[0], b.ack.z - far[2]) < 1);
  a.test({ at: [d.x + nx * 6, d.y, d.z + nz * 14] });
  for (let k = 0; k < 20 && !a.state.doors.has(String(i)); k++) { b.input(BTN.AIM, at); b.shootAt(d.x, d.y + 1.1, d.z); await sleep(95); }
  await until(() => a.state.doors.get(String(i)) === 2, 2000, "door shot to pieces");
  a.test({ at: [d.x + nx * 1.2, d.y, d.z + nz * 1.2] }); await sleep(150);
  await press(a, BTN.FWD, 700, at); expect(side()).toBeLessThan(-0.3);
  await leave(all);
}, 40000);

it.concurrent("never hands out an item through a floor or a wall", async () => {
  const all = await match(2, "blitz", undefined, "urban"), [a] = all, map = a.world.map;
  const pair = map.lootSpots.flatMap((s) => map.lootSpots.filter((q) => q.y - s.y > 2.5 && q.y - s.y < 3.6 && Math.hypot(q.x - s.x, q.z - s.z) < 0.4).map((q) => [s, q]))[0];
  expect(pair).toBeDefined();
  const [low, high] = pair, before = new Set(a.state.loot.keys());
  a.test({ at: [low.x, low.y, low.z], loot: ["fuelcan", 1, high.x, high.y, high.z] });
  let id = ""; await until(() => { for (const [k, l] of a.state.loot) if (!before.has(k) && l.kind === "fuelcan" && Math.abs(l.y - high.y) < 0.4) id = k; return id; });
  a.room.send("pickup", id); await until(() => a.picked.some((p) => p.why)); expect(a.picked.find((p) => p.why).why).toBe("Out of reach"); expect(a.state.loot.has(id)).toBe(true);
  a.test({ at: [high.x, high.y, high.z] }); await sleep(120);
  a.room.send("pickup", id); await until(() => a.picked.some((p) => p.kind === "fuelcan"));
  await leave(all);
}, 30000);

it.concurrent("shows worn armour to others, keeps its wear when dropped", async () => {
  const all = await match(2, "classic"), [a, b] = all, id = a.room.sessionId, at = yard(a);
  const mine = () => b.state.players.get(id);
  a.test({ at, loot: ["vest2", 90, at[0] + 0.5, at[1], at[2]] }); await sleep(150);
  const find = (kind: string, n?: number) => [...a.state.loot.entries()].find(([, l]: any) => l.kind === kind && Math.hypot(l.x - a.me.x, l.z - a.me.z) < 2.4 && (n === undefined || l.n === n))?.[0];
  await until(() => mine().vest === 2 && mine().armor === 90, 2000, "heavy vest seen by the other player");
  a.test({ loot: ["vest1", ARMOR_VALUE.vest1, at[0], at[1], at[2] + 0.6] }); await until(() => find("vest1"));
  a.room.send("pickup", find("vest1")); await until(() => a.picked.some((p) => p.why)); expect(mine().vest).toBe(2);
  a.room.send("drop", "vest"); await until(() => find("vest2", 90), 2000, "worn vest on the ground");
  // the lighter one is better than nothing, so it goes on by itself; what was thrown away stays there until asked for
  await until(() => mine().vest === 1, 2000, "light vest"); await sleep(400); expect(find("vest2", 90)).toBeTruthy(); expect(mine().vest).toBe(1);
  a.room.send("pickup", find("vest2", 90)); await until(() => mine().vest === 2, 2000, "heavy vest again");
  await leave(all);
}, 30000);

it.concurrent("drives with a passenger who can shoot, burns fuel, refuels and lets people out", async () => {
  const all = await match(3, "blitz"), [a, b, c] = all, w = a.world;
  const park = w.map.parks.filter((p) => w.clear(p.x, p.z, 2.1, p.y + 0.5, p.y + 1.8) && ![...a.state.vehicles.values()].some((v: any) => Math.hypot(v.x - p.x, v.z - p.z) < 9)).find((p) => { for (let i = 4; i < 45; i += 2) if (!w.clear(p.x - Math.sin(p.yaw) * i, p.z - Math.cos(p.yaw) * i, 1.4, w.map.height(p.x - Math.sin(p.yaw) * i, p.z - Math.cos(p.yaw) * i) + 0.6, p.y + 6)) return false; return true; })!;
  const seen = new Set(a.state.vehicles.keys());
  a.test({ at: [park.x + 2.2, park.y, park.z], car: ["jeep", park.x, park.y, park.z, park.yaw, 30] });
  let id = ""; await until(() => { for (const [k, v] of a.state.vehicles) if (!seen.has(k) && Math.hypot(v.x - park.x, v.z - park.z) < 1) id = k; return id; });
  const car = (p: Bot) => p.state.vehicles.get(id);
  b.use("ride", id); await sleep(150); expect(car(a).s0).toBe(""); // too far away
  a.use("ride", id); await until(() => car(b).s0 === a.room.sessionId, 2000, "driver seated");
  await leave([c]);
  await until(() => b.state.players.size === 2);
  expect(b.state.players.get(a.room.sessionId).flags & FLAG.RIDE).toBeTruthy();
  // opponents cannot climb in beside him
  b.test({ at: [park.x + 2.3, park.y, park.z] }); await sleep(150); b.use("ride", id); await sleep(200); expect(car(a).s1).toBe("");
  const x0 = car(b).x, z0 = car(b).z, fuel = car(b).fuel;
  await press(a, BTN.FWD, 2500, 0);
  expect(Math.hypot(car(b).x - x0, car(b).z - z0)).toBeGreaterThan(8);
  expect(Math.hypot(a.me.x - car(a).x, a.me.z - car(a).z)).toBeLessThan(1.5);
  expect(car(b).fuel).toBeLessThan(fuel);
  await press(a, BTN.JUMP, 2600, 0); expect(Math.abs(car(a).speed)).toBeLessThan(0.5);
  a.test({ fuel: 0 }); await sleep(100); const x1 = car(a).x, z1 = car(a).z;
  await press(a, BTN.FWD, 900, 0); expect(Math.hypot(car(a).x - x1, car(a).z - z1)).toBeLessThan(0.6);
  a.use("ride", id); await until(() => !a.me.ride && car(b).s0 === ""); expect(Math.hypot(a.me.x - car(a).x, a.me.z - car(a).z)).toBeLessThan(4);
  a.test({ inv: { cans: 1 } }); await until(() => a.inv?.cans === 1);
  a.use("refuel", id); await until(() => a.inv?.busy === "refuel"); await until(() => car(b).fuel > 40, 5000, "tank filled"); await until(() => a.inv!.cans === 0, 1000, "can used up");
  await leave([a, b]);
}, 60000);

it.concurrent("blows vehicles up with whoever is inside", async () => {
  const all = await match(2, "blitz"), [a, b] = all, at = yard(a), seen = new Set(a.state.vehicles.keys());
  a.test({ at: [at[0] + 2, at[1], at[2]], car: ["bike", ...at, 0, 60] });
  let id = ""; await until(() => { for (const [k, v] of a.state.vehicles) if (!seen.has(k) && Math.hypot(v.x - at[0], v.z - at[2]) < 1) id = k; return id; });
  a.use("ride", id); await until(() => a.me.ride === id);
  b.test({ at: yard(b, 10, -1), inv: { slots: [{ w: "lmg", mag: 100 }, null], active: 0 } }); await sleep(200);
  for (let k = 0; k < 60 && !b.booms.length; k++) { const v = b.state.vehicles.get(id); b.input(BTN.AIM, 0); b.shootAt(v.x, v.y + 0.5, v.z - 0.8); await sleep(75); }
  await until(() => a.booms.some((m) => m.k === "vehicle") && b.booms.length, 6000, "explosion"); await until(() => b.kills.length, 2000);
  await until(() => b.state.vehicles.get(id).wreck, 1000, "wreck"); expect(b.kills[0].killerId).toBe(b.room.sessionId);
  await leave(all);
}, 40000);

it.concurrent("throws grenades that everyone sees, and sets off fuel cans", async () => {
  const all = await match(2, "blitz"), [a, b] = all, at = yard(a);
  a.test({ at, inv: { frags: 1, smokes: 1 } }); await until(() => a.inv?.frags === 1);
  const t = yard(a, 0, -9); b.test({ at: [t[0] + 5, t[1], t[2]], loot: ["fuelcan", 1, t[0] + 1, t[1], t[2] - 0.5] }); await sleep(200);
  const cans = () => [...b.state.loot.values()].filter((l: any) => l.kind === "fuelcan" && Math.hypot(l.x - t[0], l.z - t[2]) < 3).length;
  expect(cans()).toBe(1);
  a.input(0, 0); a.room.send("throw", { k: "frag", yaw: 0, pitch: -0.1, p: 0.22 }); a.room.send("throw", { k: "frag", yaw: 0, pitch: 0, p: 1 });
  await until(() => a.nades.length && b.nades.length); expect(b.nades).toHaveLength(1); expect(a.nades[0]).toEqual(b.nades[0]);
  await until(() => b.booms.some((m) => m.k === "frag") && b.booms.some((m) => m.k === "fuelcan"), 6000, "both blasts"); expect(cans()).toBe(0);
  expect(b.booms[0].id).toBe(b.nades[0].id); expect(b.damage.some((d) => d.src === "boom") || !b.me.alive).toBe(true);
  await sleep(250);
  if (a.me.alive && b.me.alive) { await sleep(400); a.room.send("throw", { k: "smoke", yaw: 0, pitch: 0, p: 0.3 }); await until(() => b.state.smokes.size === 1, 5000, "smoke"); }
  await leave(all);
}, 40000);

it.concurrent("shields people from a blast behind a wall", async () => {
  const all = await match(2, "blitz"), [a, b] = all, d = a.world.map.doors.find((q) => q.w > 1.2)!, nx = Math.sin(d.yaw), nz = Math.cos(d.yaw);
  b.test({ at: [d.x - nx * 1.6 + nz * 2.1, d.y, d.z - nz * 1.6 - nx * 2.1] }); a.test({ at: [d.x + nx * 4, d.y, d.z + nz * 4], inv: { frags: 1 } }); await sleep(200);
  a.input(0, 0); a.room.send("throw", { k: "frag", yaw: Math.atan2(nx, nz), pitch: -1.2, p: 0 });
  await until(() => a.booms.length, 6000); await sleep(150);
  expect(a.me.hp).toBeLessThan(MAX_HP); expect(b.me.hp).toBe(MAX_HP);
  await leave(all);
}, 30000);

it.concurrent("knocks, bleeds, revives and finally eliminates in team modes", async () => {
  const all = await match(4, "classic", [0, 0, 1, 1]), [a, mate, foe, foe2] = all, at = yard(a), id = a.room.sessionId;
  a.test({ at }); mate.test({ at: yard(a, 1.4) }); foe2.test({ at: yard(a, -30, 0) });
  foe.test({ at: yard(a, 0, -12), inv: { slots: [{ w: "sniper", mag: 5 }, null], active: 0 } }); await sleep(250);
  const seen = () => foe2.state.players.get(id), shoot = async (h: number) => { await snipe(foe, at[0], at[1] + h, at[2]); await sleep(1650); };
  await shoot(1.2); await shoot(1.2);
  await until(() => seen().flags & FLAG.DOWN, 3000, "knocked"); expect(seen().alive).toBe(true); expect(foe.kills[0]).toMatchObject({ down: true, victimId: id, killerId: foe.room.sessionId });
  expect(foe.state.players.get(foe.room.sessionId).kills).toBe(0);
  const hp = seen().hp; expect(hp).toBeLessThanOrEqual(DOWN_HP); await sleep(2600); expect(seen().hp).toBeLessThan(hp);
  // crawls, but cannot shoot
  const x = a.ack!.x; await press(a, BTN.FWD, 900, -Math.PI / 2); expect(Math.abs(a.ack!.x - x)).toBeGreaterThan(0.2); expect(Math.abs(a.ack!.x - x)).toBeLessThan(1.5);
  // a call for help reaches team mates only, and not in a flood
  const calls: string[] = []; mate.room.onMessage("help", (who: string) => calls.push(who)); foe.room.onMessage("help", () => calls.push("foe"));
  a.use("help", ""); a.use("help", ""); await until(() => calls.length, 1500, "call for help"); await sleep(200); expect(calls).toEqual([id]);
  mate.test({ at: [a.ack!.x + 1, at[1], a.ack!.z] }); await sleep(150);
  mate.use("revive", id); await until(() => seen().help > 0 && mate.inv!.busy === "revive", 2000, "revive under way");
  await until(() => !(seen().flags & FLAG.DOWN), 7000, "back up"); expect(seen().hp).toBe(REVIVE_HP);
  // down again, and this time nobody comes
  a.test({ state: { hp: 5 }, at }); mate.test({ at: yard(a, 25, 0) }); await sleep(200); await shoot(1.1);
  await until(() => seen().flags & FLAG.DOWN, 3000, "knocked again"); await shoot(0.3); await shoot(0.3);
  await until(() => !seen().alive, 40000, "eliminated"); expect(foe.state.players.get(foe.room.sessionId).kills).toBe(1);
  // the last one standing has nobody to wait for
  foe.test({ inv: { slots: [{ w: "sniper", mag: 5 }, null], active: 0 } }); mate.test({ state: { hp: 3 }, at }); await sleep(200); await shoot(1.1);
  await until(() => foe.results.length, 5000, "team wiped out"); expect(foe.results[0]).toMatchObject({ team: 1, winner: "Blue" }); expect(foe.kills.at(-1)!.down).toBe(false);
  expect(foe.results[0].rows.slice(0, 2).every((r) => r.team === 1)).toBe(true);
  await leave(all);
}, 90000);

it.concurrent("keeps the old rules in modes without teams", async () => {
  const all = await match(2, "blitz"), [a, b] = all, at = yard(a);
  a.test({ at, state: { hp: 4 } }); b.test({ at: yard(a, 0, -8), inv: { slots: [{ w: "rifle", mag: 30 }, null], active: 0 } }); await sleep(200);
  await snipe(b, at[0], at[1] + 1.1, at[2]); await until(() => b.results.length, 4000);
  expect(b.kills[0].down).toBe(false); await until(() => !a.me.alive, 1000);
  await leave(all);
}, 30000);

it.concurrent("picks up what is useful, leaves the rest, and stops at the limits", async () => {
  const all = await match(2, "blitz"), [a] = all, at = yard(a), near = (kind: string) => [...a.state.loot.values()].filter((l: any) => l.kind === kind && Math.hypot(l.x - at[0], l.z - at[2]) < 2).length;
  const inv = () => a.inv!, put = async (kind: string, n = 1) => { a.test({ loot: [kind, n, at[0] + 0.6, at[1], at[2]] }); await sleep(350); };
  a.test({ at, inv: { slots: [{ w: "rifle", mag: 30 }, { w: "pistol", mag: 17 }], active: 0, ammo: { ammo556: 0, ammo762: 0, ammo9: 0, ammo50: 0, shells: 0 }, medkits: 0, frags: 0, smokes: 0, cans: 0 } }); await sleep(300);
  await put("ammo556", 30); expect(inv().ammo.ammo556).toBe(30); await put("ammo9", 35); expect(inv().ammo.ammo9).toBe(35);
  // nothing here fires shells, both hands are full, and fuel is for those who want it
  for (const k of ["shells", "ak", "fuelcan"]) { await put(k, 8); expect(near(k), k).toBe(1); } expect(inv().ammo.shells).toBe(0); expect(inv().slots[0]!.w).toBe("rifle");
  await put("helmet1", 40); expect(a.me.lid).toBe(1); await put("helmet2", 80); expect(a.me.lid).toBe(2); expect(near("helmet1")).toBe(1); await sleep(300); expect(a.me.lid).toBe(2);
  a.test({ inv: { ammo: { ...inv().ammo, ammo556: AMMO.ammo556.max - 10 }, medkits: MAX_MEDKITS - 1 } }); await sleep(200);
  await put("ammo556", 30); expect(inv().ammo.ammo556).toBe(AMMO.ammo556.max); expect(near("ammo556")).toBe(1);
  await put("medkit"); await put("medkit"); expect(inv().medkits).toBe(MAX_MEDKITS); expect(near("medkit")).toBe(1);
  // a gun goes into an empty hand, but not the one just put down
  a.room.send("drop", "slot1"); await sleep(500); expect(inv().slots[1]?.w).toBe("ak"); expect(near("pistol")).toBe(1);
  await leave(all);
}, 30000);

it.concurrent("pays a point a second for holding the zone alone, and moves it", async () => {
  const all = await match(4, "hold", [0, 0, 1, 1]), [a, , c] = all, s = a.state, h = () => s.hold, on = (b: Bot) => b.test({ at: [h().x, a.world.map.height(h().x, h().z), h().z] }), away = (b: Bot) => b.test({ at: yard(b, -30, 0) });
  expect(h().r).toBe(HOLD_RADIUS); expect(s.target).toBe(100);
  for (const b of all) away(b); await sleep(300); expect(h().team).toBe(-1);
  on(a); await until(() => h().team === 0, 2000, "orange holds"); const t0 = s.teamA; await sleep(3100); expect(s.teamA - t0).toBeGreaterThanOrEqual(2); expect(s.teamA - t0).toBeLessThanOrEqual(4); expect(s.teamB).toBe(0); expect(a.me.score).toBe(s.teamA);
  on(c); await until(() => h().fight && h().team === -1, 2000, "contested"); const t1 = s.teamA; await sleep(1500); expect(s.teamA).toBe(t1); expect(s.teamB).toBe(0);
  away(a); await until(() => h().team === 1 && s.teamB > 0, 4000, "blue scores");
  const was = [h().x, h().z]; c.test({ moveHold: 1 }); await until(() => h().x !== was[0] || h().z !== was[1], 2000, "moved"); expect(Math.hypot(h().x - s.zone.x, h().z - s.zone.z)).toBeLessThan(s.zone.r);
  // a kill is worth nothing here
  c.test({ points: [3, 98], at: [h().x, a.world.map.height(h().x, h().z), h().z] }); await until(() => c.results.length, 6000, "won on points");
  expect(c.results[0]).toMatchObject({ team: 1, why: "score", goal: 100, mode: "hold" });
  await leave(all);
}, 40000);

it("spreads items differently every match, always in a building where someone can stand", async () => {
  const layouts: string[][] = [], ends: [number, number][] = [];
  for (let k = 0; k < 2; k++) {
    const [a] = await match(1, "classic", undefined, k ? "island" : "island"), w = a.world;
    const items = [...a.state.loot.values()] as any[]; expect(items.length).toBeGreaterThan(200); expect(a.state.vehicles.size).toBeGreaterThan(8);
    layouts.push(items.map((l) => `${l.x.toFixed(1)},${l.z.toFixed(1)}`)); const z = a.state.zone;
    // At the start nobody is told where the zone goes: the next circle is still the present one.
    expect([z.nx, z.nz, z.nr]).toEqual([z.x, z.z, z.r]); expect(z.until).toBeGreaterThan(a.state.time + 5000);
    ends.push([z.nx, z.nz]);
    const buried = items.filter((l) => !w.clear(l.x, l.z, 0.12, l.y + 0.15, l.y + 0.5)); expect(buried.length).toBeLessThan(items.length * 0.02);
    // under a roof, every one of them
    expect(items.filter((l) => w.raycast(l.x, l.y + 1.3, l.z, 0, 1, 0, 14, false) >= 14)).toHaveLength(0);
    await leave([a]);
  }
  const same = new Set(layouts[0]); expect(layouts[1].filter((p) => same.has(p)).length).toBeLessThan(layouts[1].length * 0.15);
  expect(BOOMS.frag.r).toBeGreaterThan(5); expect(VEHICLES.bike.seats).toHaveLength(2);
}, 30000);

/** A spot in the middle of the river, well clear of the bridge. */
const river = (b: Bot, off = 30): [number, number, number] => { const q = b.world.map.bridges[0], l = Math.hypot(q.bx - q.ax, q.bz - q.az), dx = (q.bx - q.ax) / l, dz = (q.bz - q.az) / l; return [(q.ax + q.bx) / 2 - dz * off, 0, (q.az + q.bz) / 2 + dx * off]; };
it.concurrent("swims, dives and drowns, and everyone sees it", async () => {
  const all = await match(2, "blitz", undefined, "valley"), [a, b] = all, seen = () => b.state.players.get(a.room.sessionId), [x, , z] = river(a);
  a.test({ at: [x, -1.5, z], inv: { medkits: 2 } }); await press(a, 0, 900);
  expect(a.ack!.w).toBeTruthy(); expect(seen().flags & FLAG.SWIM).toBeTruthy(); expect(a.ack!.y).toBeGreaterThan(-1.9);
  // hands are busy: no shots, no grenades, no bandages
  a.shootAt(x + 9, 2, z); a.room.send("throw", { k: "frag", yaw: 0, pitch: 0, p: 1 }); a.room.send("heal"); await press(a, 0, 400);
  expect(b.shots).toHaveLength(0); expect(b.nades).toHaveLength(0);
  await press(a, BTN.CROUCH, 2500);
  expect(a.ack!.y).toBeLessThan(-4); expect(seen().y).toBeLessThan(-3.5); expect(a.me.hp).toBe(MAX_HP);
  // last breath
  a.test({ at: [x, -6, z], air: 0.4 });
  const end = Date.now() + 14000; while (a.me.alive && Date.now() < end) { a.input(BTN.CROUCH, 0); await sleep(33); }
  expect(a.me.alive).toBe(false); await until(() => b.kills.length, 2000, "the news"); expect(b.kills[0].weapon).toBe("water"); expect(b.kills[0].killerId).toBeFalsy();
  await leave(all);
}, 40000);

it.concurrent("shows the first safe zone only after a while", async () => {
  const [a] = await match(1, "blitz"), z = a.state.zone, first = [z.x, z.z, z.r], from = Date.now();
  expect([z.nx, z.nz, z.nr]).toEqual(first); expect(z.until).toBeGreaterThan(a.state.time);
  await until(() => z.nr < z.r, 60000, "the first circle");
  expect(Date.now() - from).toBeGreaterThan(8000); expect([z.x, z.z, z.r]).toEqual(first); expect(Math.hypot(z.nx - z.x, z.nz - z.z) + z.nr).toBeLessThanOrEqual(z.r + 0.01);
  await leave([a]);
}, 75000);
