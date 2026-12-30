import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { AMMO, WEAPONS, CRATE, DARK, DROP_FALL_MS, DROP_LEAD_MS, crateBox, ARMOR_VALUE, BOOMS, BTN, DOWN_HP, FLAG, HOLD_RADIUS, MAX_HP, MAX_MEDKITS, REVIVE_HP, VEHICLES, GUNS, royaleMaps, RARE, getWorld, makeRng, planDrops, lampsOf, sampleGrid, sees, unpackZombies, Z, type ZombieSnap } from "@dropzone/shared";
import { Bot, sleep, startServer, until } from "./harness";
import { RoomState } from "../src/schemas/state";
import { Garage } from "../src/systems/vehicles";
import { dropSpot, fillDrop, hideaways, scatterLoot } from "../src/systems/loot";

const URL_ = "http://localhost:2611";
let srv: ChildProcess;
beforeAll(async () => { srv = await startServer(2611, { DROPZONE_TEST: "1", DROPZONE_WAIT_SCALE: "0.001" }); }, 20000);
afterAll(() => void srv.kill());

async function match(n: number, mode: string, teams?: number[], map = "island") {
  const squad = ({ solo: 1, duo: 2 } as Record<string, number>)[mode], host = await new Bot(URL_, "P0").create({ ...(squad ? { mode: "classic", squad } : { mode, duration: 5, target: 0 }), map });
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
  const all = await match(2, "solo"), [a, b] = all, i = a.world.map.doors.findIndex((d) => d.w > 1.2 && a.world.clear(d.x + Math.sin(d.yaw) * 9, d.z + Math.cos(d.yaw) * 9, 0.6, d.y + 0.4, d.y + 1.8) && a.world.raycast(d.x + Math.sin(d.yaw) * 9, d.y + 1.4, d.z + Math.cos(d.yaw) * 9, -Math.sin(d.yaw), 0, -Math.cos(d.yaw), 9) > 8.5), d = a.world.map.doors[i], nx = Math.sin(d.yaw), nz = Math.cos(d.yaw), far: [number, number, number] = [d.x + nx * 9, d.y, d.z + nz * 9];
  a.use("door", i); await sleep(200);
  expect(b.state.doors.size).toBe(0); // out of reach
  a.test({ at: [d.x + nx * 1.2, d.y, d.z + nz * 1.2] }); await until(() => a.ack && Math.hypot(a.ack.x - d.x, a.ack.z - d.z) < 2);
  a.use("door", i); await until(() => b.state.doors.get(String(i)) === 1, 2000, "open for the other player");
  a.test({ at: [d.x, d.y, d.z] }); await sleep(120);
  a.use("door", i); await sleep(200); expect(b.state.doors.get(String(i))).toBe(1); // somebody stands in it
  a.test({ at: [d.x + nx * 1.2, d.y, d.z + nz * 1.2] }); await sleep(120);
  a.use("door", i); await until(() => !b.state.doors.has(String(i)), 2000, "shut again");
  // walking into a shut door opens it for everyone, standing beside it does not, and it stays open
  const side = () => (a.ack!.x - d.x) * nx + (a.ack!.z - d.z) * nz, at = Math.atan2(nx, nz);
  await sleep(500); expect(b.state.doors.has(String(i))).toBe(false);
  await press(a, BTN.FWD, 700, at); expect(side()).toBeLessThan(0.2); await until(() => b.state.doors.get(String(i)) === 1, 2000, "pushed open");
  a.test({ at: [d.x + nx * 6, d.y, d.z + nz * 14] }); await sleep(1500); expect(b.state.doors.get(String(i))).toBe(1);
  a.test({ at: [d.x + nx * 1.2, d.y, d.z + nz * 1.2] }); await sleep(150); a.use("door", i); await until(() => !b.state.doors.has(String(i)), 2000, "shut by hand");
  b.test({ at: far, inv: { slots: [{ w: "rifle", mag: 30 }, null], active: 0 } }); await until(() => b.ack && Math.hypot(b.ack.x - far[0], b.ack.z - far[2]) < 1);
  a.test({ at: [d.x + nx * 6, d.y, d.z + nz * 14] });
  for (let k = 0; k < 20 && !a.state.doors.has(String(i)); k++) { b.input(BTN.AIM, at); b.shootAt(d.x, d.y + 1.1, d.z); await sleep(95); }
  await until(() => a.state.doors.get(String(i)) === 2, 2000, "door shot to pieces");
  a.test({ at: [d.x + nx * 1.2, d.y, d.z + nz * 1.2] }); await sleep(150);
  await press(a, BTN.FWD, 700, at); expect(side()).toBeLessThan(-0.3);
  await leave(all);
}, 40000);

it.concurrent("never hands out an item through a floor or a wall", async () => {
  const all = await match(2, "solo", undefined, "urban"), [a] = all, map = a.world.map;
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

it.concurrent("a car breaks through a wooden fence for everyone", async () => {
  const all = await match(2, "solo"), [a, b] = all, w = a.world;
  // a straight, level run of 24 m at some light thing, with nothing else in the way
  const run = w.map.boxes.filter((q) => q.weak && q.solid !== false && Math.max(q.hx, q.hz) > 0.9 && Math.abs(q.y - w.map.height(q.x, q.z)) < 1.2).flatMap((q) => [0, Math.PI].map((t) => { const yaw = q.yaw + t + (q.hx < q.hz ? Math.PI / 2 : 0); return { q, yaw, x: q.x + Math.sin(yaw) * 24, z: q.z + Math.cos(yaw) * 24 }; }))
    .find(({ yaw, x, z }) => { const y0 = w.map.height(x, z); for (let i = 0; i < 21; i += 1.5) { const px = x - Math.sin(yaw) * i, pz = z - Math.cos(yaw) * i, y = w.map.height(px, pz); if (Math.abs(y - y0) > 1.5 || y < 1 || !w.clear(px, pz, 1.5, y + 0.4, y + 2)) return false; } return ![...a.state.vehicles.values()].some((v: any) => Math.hypot(v.x - x, v.z - z) < 30); })!;
  expect(run).toBeTruthy(); const y = w.map.height(run.x, run.z), seen = new Set(a.state.vehicles.keys());
  a.test({ at: [run.x + 2.2, w.map.height(run.x + 2.2, run.z), run.z], car: ["jeep", run.x, y, run.z, run.yaw, 40] });
  let id = ""; await until(() => { for (const k of a.state.vehicles.keys()) if (!seen.has(k)) id = k; return id; });
  a.use("ride", id); await until(() => b.state.vehicles.get(id).s0 === a.room.sessionId, 2000, "driver seated"); expect(b.state.broken.size).toBe(0);
  for (let k = 0; k < 12 && !b.state.broken.size; k++) await press(a, BTN.FWD, 400, 0);
  expect(b.state.broken.has(String(run.q.weak))).toBe(true);
  await leave(all);
}, 30000);

it.concurrent("drives with a passenger who can shoot, burns fuel, refuels and lets people out", async () => {
  const all = await match(3, "solo"), [a, b, c] = all, w = a.world;
  const park = w.map.parks.filter((p) => w.clear(p.x, p.z, 2.1, p.y + 0.5, p.y + 1.8) && ![...a.state.vehicles.values()].some((v: any) => Math.hypot(v.x - p.x, v.z - p.z) < 9)).find((p) => { for (let i = 4; i < 45; i += 2) if (Math.abs(w.map.height(p.x - Math.sin(p.yaw) * i, p.z - Math.cos(p.yaw) * i) - p.y) > 2 || !w.clear(p.x - Math.sin(p.yaw) * i, p.z - Math.cos(p.yaw) * i, 1.4, w.map.height(p.x - Math.sin(p.yaw) * i, p.z - Math.cos(p.yaw) * i) + 0.6, p.y + 6)) return false; return true; })!;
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
  const all = await match(2, "solo"), [a, b] = all, at = yard(a), seen = new Set(a.state.vehicles.keys());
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
  const all = await match(2, "solo"), [a, b] = all, at = yard(a);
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
  const all = await match(2, "solo"), [a, b] = all, d = a.world.map.doors.find((q) => q.w > 1.2)!, nx = Math.sin(d.yaw), nz = Math.cos(d.yaw);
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
  await shoot(1.2); await shoot(1.2); await shoot(1.2);
  await until(() => seen().flags & FLAG.DOWN, 3000, "knocked"); expect(seen().alive).toBe(true); expect(foe.kills[0]).toMatchObject({ down: true, victimId: id, killerId: foe.room.sessionId });
  expect(foe.state.players.get(foe.room.sessionId).kills).toBe(0);
  const hp = seen().hp; expect(hp).toBeLessThanOrEqual(DOWN_HP); await sleep(2600); expect(seen().hp).toBeLessThan(hp);
  // crawls, but cannot shoot
  const x = a.ack!.x; await press(a, BTN.FWD, 900, -Math.PI / 2); expect(Math.abs(a.ack!.x - x)).toBeGreaterThan(0.2); expect(Math.abs(a.ack!.x - x)).toBeLessThan(1.5);
  // a call for help reaches team mates only, and not in a flood
  const calls: string[] = []; mate.room.onMessage("help", (who: string) => calls.push(who)); foe.room.onMessage("help", () => calls.push("foe"));
  a.use("help", ""); a.use("help", ""); await until(() => calls.length, 1500, "call for help"); await sleep(200); expect(calls).toEqual([id]);
  // so does a mark on the map; nonsense and places off the map are ignored
  const marks: unknown[] = []; mate.room.onMessage("mark", (m: unknown) => marks.push(m)); foe.room.onMessage("mark", () => marks.push("foe"));
  for (const m of [[12.34, -40], [9e9, 0], ["x", 1], [NaN, 0], {}, null]) { a.room.send("mark", m); await sleep(200); }
  expect(marks).toEqual([[id, 12.3, -40], [id]]);
  mate.test({ at: [a.ack!.x + 1, at[1], a.ack!.z] }); await sleep(150);
  mate.use("revive", id); await until(() => seen().help > 0 && mate.inv!.busy === "revive", 2000, "revive under way");
  await until(() => !(seen().flags & FLAG.DOWN), 7000, "back up"); expect(seen().hp).toBe(REVIVE_HP);
  // down again, and this time nobody comes
  a.test({ state: { hp: 5 }, at }); mate.test({ at: yard(a, 25, 0) }); await sleep(200); await shoot(1.1);
  await until(() => seen().flags & FLAG.DOWN, 3000, "knocked again"); await shoot(0.3); await shoot(0.3);
  await until(() => !seen().alive, 40000, "eliminated"); expect(foe.state.players.get(foe.room.sessionId).kills).toBe(1);
  // the last one standing has nobody to wait for
  foe.test({ inv: { slots: [{ w: "sniper", mag: 5 }, null], active: 0 } }); mate.test({ state: { hp: 3 }, at }); await sleep(200); await shoot(1.1);
  await until(() => foe.results.length, 5000, "team wiped out"); expect(foe.results[0]).toMatchObject({ team: 1, winner: "Blue team" }); expect(foe.kills.at(-1)!.down).toBe(false);
  expect(foe.results[0].rows.slice(0, 2).every((r) => r.team === 1)).toBe(true);
  await leave(all);
}, 90000);

it.concurrent("keeps the old rules in modes without teams", async () => {
  const all = await match(2, "solo"), [a, b] = all, at = yard(a);
  a.test({ at, state: { hp: 4 } }); b.test({ at: yard(a, 0, -8), inv: { slots: [{ w: "rifle", mag: 30 }, null], active: 0 } }); await sleep(200);
  await snipe(b, at[0], at[1] + 1.1, at[2]); await until(() => b.results.length, 4000);
  expect(b.kills[0].down).toBe(false); await until(() => !a.me.alive, 1000);
  await leave(all);
}, 30000);

it.concurrent("picks up what is useful, leaves the rest, and stops at the limits", async () => {
  const all = await match(2, "solo"), [a] = all, at = yard(a), near = (kind: string) => [...a.state.loot.values()].filter((l: any) => l.kind === kind && Math.hypot(l.x - at[0], l.z - at[2]) < 2).length;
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

it.concurrent("hands bullets to a teammate through the bag", async () => {
  const all = await match(4, "classic", [0, 0, 1, 1]), [a, mate] = all, at = yard(a), none = { ammo556: 0, ammo762: 0, ammo9: 0, ammo50: 0, shells: 0 };
  a.test({ at, inv: { slots: [{ w: "rifle", mag: 30 }, null], active: 0, ammo: { ...none, ammo556: 70 } } }); mate.test({ at: yard(a, 0, 12), inv: { slots: [{ w: "rifle", mag: 0 }, null], active: 0, ammo: none } }); await sleep(400);
  const lying = () => ([...a.state.loot.values()] as any[]).filter((l) => l.kind === "ammo556" && Math.hypot(l.x - at[0], l.z - at[2]) < 2.5);
  // a box at a time, then what is left, and nothing out of an empty pocket
  for (const left of [40, 10, 0, 0]) { a.room.send("drop", "ammo556"); await sleep(350); expect(a.inv!.ammo.ammo556).toBe(left); }
  expect(lying().map((l) => l.n).sort((x, y) => x - y)).toEqual([10, 30, 30]);
  mate.test({ at }); await until(() => mate.inv!.ammo.ammo556 === 70, 4000, "teammate has the bullets"); await until(() => !lying().length, 2000, "nothing left on the ground"); expect(a.inv!.ammo.ammo556).toBe(0);
  await leave(all);
}, 30000);

it.concurrent("pays a point a second for holding the zone alone, takes one from the other team, and moves on points instead of time", async () => {
  const all = await match(4, "hold", [0, 0, 1, 1]), [a, , c] = all, s = a.state, h = () => s.hold, on = (b: Bot) => b.test({ at: [h().x, a.world.map.height(h().x, h().z), h().z] }), away = (b: Bot) => b.test({ at: yard(b, -30, 0) });
  expect(h().r).toBe(HOLD_RADIUS); expect(s.target).toBe(100);
  for (const b of all) away(b); await sleep(300); expect(h().team).toBe(-1);
  on(a); await until(() => h().team === 0, 2000, "orange holds"); const t0 = s.scores[0]; await sleep(3100); expect(s.scores[0] - t0).toBeGreaterThanOrEqual(2); expect(s.scores[0] - t0).toBeLessThanOrEqual(4); expect(s.scores[1]).toBe(0); expect(a.me.score).toBe(s.scores[0]);
  on(c); await until(() => h().fight && h().team === -1, 2000, "contested"); const t1 = s.scores[0]; await sleep(1500); expect(s.scores[0]).toBe(t1); expect(s.scores[1]).toBe(0);
  away(a); await until(() => h().team === 1 && s.scores[1] > 0, 4000, "blue scores");
  // blue holding costs orange what it earned
  const [a1, b1] = [s.scores[0], s.scores[1]]; await until(() => s.scores[1] >= b1 + 2, 5000, "blue goes on"); expect(a1 - s.scores[0]).toBe(Math.min(a1, s.scores[1] - b1)); expect(s.duration).toBe(0);
  // every point brings the next spot closer, and an empty zone stays where it is
  away(c); await until(() => h().team === -1, 2000, "empty"); const left = h().left; expect(left).toBeGreaterThan(0); await sleep(1500); expect(h().left).toBe(left); on(c); await until(() => h().left < left, 4000, "counts down");
  const was = [h().x, h().z]; c.test({ moveHold: 1 }); await until(() => h().x !== was[0] || h().z !== was[1], 2000, "moved"); expect(Math.hypot(h().x - s.zone.x, h().z - s.zone.z)).toBeLessThan(s.zone.r);
  // a kill is worth nothing here
  c.test({ points: [3, 98], at: [h().x, a.world.map.height(h().x, h().z), h().z] }); await until(() => c.results.length, 6000, "won on points");
  expect(c.results[0]).toMatchObject({ team: 1, why: "score", goal: 100, mode: "hold" });
  await leave(all);
}, 40000);

it("spreads items differently every match, in buildings and hidden spots where someone can stand", async () => {
  const layouts: string[][] = [], ends: [number, number][] = [];
  for (let k = 0; k < 2; k++) {
    const [a] = await match(1, "classic", undefined, k ? "island" : "island"), w = a.world;
    const items = [...a.state.loot.values()] as any[]; expect(items.length).toBeGreaterThan(200); expect(a.state.vehicles.size).toBeGreaterThan(8);
    layouts.push(items.map((l) => `${l.x.toFixed(1)},${l.z.toFixed(1)}`)); const z = a.state.zone;
    // At the start nobody is told where the zone goes: the next circle is still the present one.
    expect([z.nx, z.nz, z.nr]).toEqual([z.x, z.z, z.r]); expect(z.until).toBeGreaterThan(a.state.time + 5000);
    ends.push([z.nx, z.nz]);
    const buried = items.filter((l) => !w.clear(l.x, l.z, 0.12, l.y + 0.15, l.y + 0.5)); expect(buried.length).toBeLessThan(items.length * 0.02);
    // under a roof, except for the prizes hidden in grass and on roofs, and what comes with them
    const prizes = items.filter((l) => RARE.includes(l.kind));
    expect(items.filter((l) => !prizes.some((p) => Math.hypot(p.x - l.x, p.z - l.z) < 0.1)).filter((l) => w.raycast(l.x, l.y + 1.3, l.z, 0, 1, 0, 14, false) >= 14)).toHaveLength(0);
    await leave([a]);
  }
  const same = new Set(layouts[0]); expect(layouts[1].filter((p) => same.has(p)).length).toBeLessThan(layouts[1].length * 0.15);
  expect(BOOMS.frag.r).toBeGreaterThan(5); expect(VEHICLES.bike.seats).toHaveLength(2);
}, 30000);

/** A spot in the middle of the river, well clear of the bridge. */
const river = (b: Bot, off = 30): [number, number, number] => { const q = b.world.map.bridges[0], l = Math.hypot(q.bx - q.ax, q.bz - q.az), dx = (q.bx - q.ax) / l, dz = (q.bz - q.az) / l; return [(q.ax + q.bx) / 2 - dz * off, 0, (q.az + q.bz) / 2 + dx * off]; };
it.concurrent("swims, dives and drowns, and everyone sees it", async () => {
  const all = await match(2, "solo", undefined, "valley"), [a, b] = all, seen = () => b.state.players.get(a.room.sessionId), [x, , z] = river(a);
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

it.concurrent("flies everyone over the map, lets them jump where they like and puts out whoever stays", async () => {
  const host = await new Bot(URL_, "P0").create({ mode: "classic", squad: 1, size: "S" }), b = await new Bot(URL_, "P1").join(host.state.code), all = [host, b];
  b.room.send("ready", true); await until(() => host.others[0]?.ready); host.room.send("start");
  await until(() => all.every((p) => p.state.phase === "playing"), 8000, "playing");
  const f = host.state.flight; expect(f.ms).toBeGreaterThan(10000);
  await until(() => all.every((p) => p.ack?.m === 3)); expect(b.state.players.get(host.room.sessionId).flags & FLAG.PLANE).toBeTruthy();
  const from = [host.me.x, host.me.z]; host.input(BTN.FWD, 0); await sleep(1500);
  expect(Math.hypot(host.me.x - from[0], host.me.z - from[1])).toBeGreaterThan(20); expect(host.me.y).toBeCloseTo(f.y, 0);
  // nobody shoots from inside, and the zone waits for the plane
  host.shootAt(host.ack!.x + 5, host.ack!.y, host.ack!.z); await sleep(150); expect(b.shots.length).toBe(0);
  host.room.send("jump"); await until(() => host.ack!.m === 1, 2000, "falling"); expect(b.ack!.m).toBe(3);
  await until(() => !(b.state.players.get(host.room.sessionId).flags & FLAG.PLANE)); expect(b.state.players.get(host.room.sessionId).flags & FLAG.FREEFALL).toBeTruthy();
  // a fresh press opens the parachute long before it would open by itself
  await press(host, 0, 600); await press(host, BTN.JUMP, 150); await until(() => host.ack!.m === 2, 2000, "parachute"); expect(host.ack!.y).toBeGreaterThan(120);
  await until(() => b.ack!.m === 1, f.ms + 3000, "put out at the end of the line"); expect(b.state.time).toBeGreaterThan(f.from + f.ms - 100);
  await leave(all);
}, 60000);

it.concurrent("duos: full teams stay full, partners revive each other and the last pair wins", async () => {
  const all = await match(5, "duo"), at = yard(all[0]), of = (t: number) => all.filter((b) => b.me.team === t), [a, mate] = of(0), [foe, foe2] = of(1), [third] = of(2);
  all.forEach((b, i) => b.test({ at: yard(a, i * 1.6, 0) })); await until(() => all.every((b) => b.ack?.m === 0));
  expect(a.state.alive).toBe(5);
  mate.test({ state: { hp: 3 }, at }); a.test({ at: yard(a, 0, 6) }); await sleep(150);
  third.test({ at: [at[0], a.world.map.height(at[0], at[2] - 9), at[2] - 9], inv: { slots: [{ w: "sniper", mag: 5 }, null], active: 0 } }); await sleep(250);
  await snipe(third, at[0], at[1] + 1.1, at[2]);
  await until(() => mate.me.flags & FLAG.DOWN, 3000, "partner knocked"); expect(mate.me.alive).toBe(true);
  foe.room.leave(); foe2.room.leave(); await until(() => a.state.alive === 3, 5000, "one team gone"); expect(a.state.phase).toBe("playing");
  third.room.leave(); await until(() => a.results.length, 5000, "a winner");
  const r = a.results[0]; expect([r.mode, r.squad]).toEqual(["classic", 2]); expect(r.team).toBe(0); expect(r.winner).toBe("Orange team"); expect(r.rows.slice(0, 2).every((x) => x.team === 0)).toBe(true);
  await leave([a, mate]);
}, 40000);

it.concurrent("keeps duo teams to two players and moves people who no longer fit", async () => {
  const host = await new Bot(URL_, "H").create({ mode: "classic", squad: 2 }), rest = await Promise.all([1, 2, 3].map((i) => new Bot(URL_, `G${i}`).join(host.state.code))), all = [host, ...rest], count = () => [0, 1, 2, 3].map((t) => [...host.state.players.values()].filter((p: any) => p.team === t).length);
  await until(() => host.state.players.size === 4); expect(Math.max(...count())).toBe(2);
  const full = count().indexOf(2), out = all.find((b) => b.me.team !== full)!; out.room.send("team", full); await until(() => out.notices.includes("That team is full"));
  out.room.send("team", 7); host.room.send("settings", { mode: "tdm" }); await until(() => host.state.mode === "tdm" && all.every((b) => host.state.players.get(b.room.sessionId).team < 2));
  all.forEach((b) => b.room.send("team", 0)); await until(() => count()[0] === 4); host.room.send("settings", { mode: "classic", squad: 2 }); await until(() => host.state.mode === "classic" && Math.max(...count()) === 2);
  await leave(all);
}, 20000);

it("hides rare things away from the usual finds, where people can get to them", async () => {
  for (const [id, size] of royaleMaps()) {
    const w = getWorld(id, size), spots = hideaways(w, makeRng(7), size === "S" ? 8 : 16);
    expect(spots.length, `${id} ${size}`).toBeGreaterThanOrEqual(size === "S" ? 5 : 12);
    for (const s of spots) expect(w.clear(s.x, s.z, 0.25, s.y + 0.15, s.y + 1.2), `${id} ${size}`).toBe(true);
    const st = new RoomState(); scatterLoot(st, w, makeRng(3), 1, [...GUNS]);
    const n = (k: string) => [...st.loot.values()].filter((l) => l.kind === k).length;
    expect(n("ghillie")).toBe(0); // by air only
    for (const k of RARE.filter((k) => k !== "ghillie")) { expect(n(k), `${k} on ${id} ${size}`).toBeGreaterThan(0); expect(n(k)).toBeLessThan(size === "S" ? 8 : 18); }
  }
}, 60000);

it.concurrent("an air drop comes down by parachute with rare things around a solid crate, and a ghillie suit can be worn, dropped and lost", async () => {
  const all = await match(2, "classic"), [a, b] = all, at = yard(a);
  all.forEach((p, i) => p.test({ at: yard(a, i * 6, 0) })); await until(() => all.every((p) => p.ack?.m === 0));
  a.test({ crate: true }); await until(() => a.state.drops.size === 1);
  const d = [...a.state.drops.values()][0] as any, z = a.state.zone, had = new Set(a.state.loot.keys());
  expect(d.land).toBeGreaterThan(d.at); expect(d.at).toBeGreaterThan(a.state.time); expect(d.top - d.y).toBeGreaterThan(100);
  expect(Math.hypot(d.x - z.nx, d.z - z.nz)).toBeLessThanOrEqual(Math.max(30, z.nr)); expect(Math.abs(d.y - a.world.map.height(d.x, d.z))).toBeLessThan(1.2);
  const near = () => ([...a.state.loot.entries()] as [string, any][]).filter(([id, l]) => !had.has(id) && Math.hypot(l.x - d.x, l.z - d.z) < 3).map(([, l]) => l);
  expect(near().length).toBe(0); await until(() => near().length >= 3, d.land - a.state.time + 4000, "unpacked"); expect(a.state.time).toBeGreaterThanOrEqual(d.land - 100);
  const kinds = near().map((l) => l.kind); expect(new Set(kinds.filter((k) => RARE.includes(k))).size).toBeGreaterThanOrEqual(2);
  expect(kinds).not.toContain("dmr"); expect(kinds.every((k) => RARE.includes(k) || k in AMMO)).toBe(true);
  // walking over what the crate brought takes nothing, asking for it does
  const all3 = near().length, [id, first] = ([...a.state.loot.entries()] as [string, any][]).find(([id, l]) => !had.has(id) && RARE.includes(l.kind) && l.kind !== "ghillie" && Math.hypot(l.x - d.x, l.z - d.z) < 3)!;
  a.test({ at: [first.x, first.y + 0.1, first.z] }); await sleep(900); expect(near().length).toBe(all3);
  a.room.send("pickup", id); await until(() => !a.state.loot.has(id), 2000, "taken by hand");
  // nobody walks through the crate
  a.test({ at: [d.x, d.y + 0.05, d.z + 3] }); await until(() => Math.hypot(a.ack!.x - d.x, a.ack!.z - d.z - 3) < 0.6); const crate = crateBox(d);
  for (let i = 0; i < 6; i++) {
    await press(a, BTN.FWD, 250); const x = a.ack!.x - d.x, z = a.ack!.z - d.z;
    expect(Math.max(Math.abs(x * crate.c - z * crate.s), Math.abs(x * crate.s + z * crate.c))).toBeGreaterThan(CRATE.half);
  }
  // the suit
  a.test({ at }); await until(() => Math.hypot(a.ack!.x - at[0], a.ack!.z - at[2]) < 0.6); expect(a.me.suit).toBe(false);
  a.test({ loot: ["ghillie", 1, ...at] }); await until(() => a.me.suit, 3000, "put on"); await until(() => b.state.players.get(a.room.sessionId).suit);
  a.room.send("drop", "ghillie"); await until(() => !a.me.suit, 2000, "taken off"); await until(() => ([...a.state.loot.values()] as any[]).some((l) => l.kind === "ghillie" && Math.hypot(l.x - a.ack!.x, l.z - a.ack!.z) < 3));
  await leave(all);
}, 60000);

it.concurrent("everybody sees emotes after a match, and only then", async () => {
  const all = await match(2, "solo"), [a, b] = all, at = yard(a);
  a.room.send("emote", 0); await sleep(200); expect(b.emotes).toEqual([]);
  b.test({ at, state: { hp: 3 } }); await until(() => b.ack?.m === 0);
  a.test({ at: [at[0], a.world.map.height(at[0], at[2] - 9), at[2] - 9], inv: { slots: [{ w: "sniper", mag: 5 }, null], active: 0 } }); await until(() => a.ack?.m === 0); await sleep(250);
  await snipe(a, at[0], at[1] + 1.1, at[2]); await until(() => b.results.length, 5000, "a winner");
  a.room.send("emote", 2); a.room.send("emote", 1); a.room.send("emote", 99); a.room.send("emote", "x"); await until(() => b.emotes.length); await sleep(300);
  // too quick after the first, and things that are no emotes, are not passed on
  expect(b.emotes).toEqual([[a.room.sessionId, 2]]); expect(a.emotes).toEqual([]);
  await until(() => a.state.phase === "lobby", 6000); a.emotes = []; b.room.send("emote", 5); await until(() => a.emotes.length); expect(a.emotes[0]).toEqual([b.room.sessionId, 5]);
  await leave(all);
}, 30000);

it("air drops land on open ground of every map and never hold the same twice", () => {
  const sets = new Set<string>();
  for (const [id, size] of royaleMaps()) {
    const w = getWorld(id, size), rng = makeRng(id.length * 31 + size.charCodeAt(0));
    for (let i = 0; i < 12; i++) {
      const s = dropSpot(w, rng, { x: 0, z: 0, r: w.map.radius * 0.7 })!; expect(s, `${id} ${size}`).toBeTruthy();
      expect(w.clear(s.x, s.z, 2, s.y + 0.6, s.y + 2)).toBe(true); expect(w.raycast(s.x, s.y + 1.5, s.z, 0, 1, 0, 50)).toBe(50);
    }
  }
  const rng = makeRng(5);
  for (let i = 0; i < 200; i++) {
    const list = fillDrop(rng, [...GUNS], i % 2 === 0), kinds = list.map(([k]) => k);
    expect(new Set(kinds.filter((k) => RARE.includes(k))).size).toBe(3); expect(kinds.every((k) => RARE.includes(k) || k in AMMO)).toBe(true); expect(kinds).not.toContain("dmr"); expect(list.every(([, n]) => n > 0)).toBe(true);
    if (i % 2 === 0) expect(kinds).toContain("ghillie");
    sets.add(kinds.join());
  }
  expect(sets.size).toBeGreaterThan(20);
  for (let i = 0; i < 300; i++) for (const size of ["L", "S", "XL"] as const) { const n = planDrops(rng, size).length; expect(n).toBeGreaterThan(0); expect(n).toBeLessThanOrEqual(2); }
  // With zombies one comes, and it lies on the ground before dark even in the shortest match.
  for (let i = 0; i < 300; i++) for (const size of ["L", "S", "XL"] as const) { const l = planDrops(rng, size, true); expect(l.length).toBe(1); expect(l[0] + (DROP_LEAD_MS + DROP_FALL_MS) / (15 * 60000)).toBeLessThan(DARK); }
});

it.concurrent("arenas: health comes back out of a fight, and a dropped thing lies there for others", async () => {
  const all = await match(2, "survival", undefined, "depot"), [a, b] = all;
  a.test({ state: { hp: 60, safe: false }, at: [-32.5, a.world.map.height(-32.5, -17), -17] }); b.test({ at: [32.5, b.world.map.height(32.5, 17), 17] });
  await until(() => a.me.hp >= 60 && a.me.hp < 78); const smokes = a.inv!.smokes, had = new Set(a.state.loot.keys());
  a.room.send("drop", "smoke"); await until(() => a.inv!.smokes === smokes - 1, 2000, "one less");
  await until(() => [...b.state.loot.entries()].some(([k, l]: any) => !had.has(k) && l.kind === "smoke"), 2000, "the other player seeing it");
  // Loot is scattered at random: with another gun lying right there, that one is taken up at once.
  const gun = a.inv!.slots[0]!.w, lay = new Set(a.state.loot.keys());
  a.room.send("drop", "slot0"); await until(() => [...b.state.loot.entries()].some(([k, l]: any) => !lay.has(k) && l.kind === gun), 2000, "gun on the ground");
  await until(() => a.me.hp > 80, 12000, "health coming back");
  await leave(all);
}, 30000);

it.concurrent("gun game keeps its gun in the hand", async () => {
  const all = await match(2, "gungame", undefined, "library"), [a] = all; await until(() => a.inv?.slots[0]);
  a.room.send("drop", "slot0"); await sleep(400); expect(a.inv!.slots[0]?.w).toBe("rifle"); a.room.send("drop", "medkit"); await sleep(200);
  await leave(all);
}, 20000);

it("puts fuel cans on every map, and lets a player carry one at a time", async () => {
  for (const [id, size] of royaleMaps()) {
    let n = 0; const w = getWorld(id, size), of = { S: 4, L: 7, XL: 14, A: 0 }[size];
    for (let i = 0; i < 6; i++) { const st = new RoomState(); scatterLoot(st, w, makeRng(i + 1), 0.9, [...GUNS]); n += [...st.loot.values()].filter((l) => l.kind === "fuelcan").length / 6; }
    console.error("cans", id, size, n.toFixed(1)); expect(n, `${id} ${size}`).toBeGreaterThan(of);
  }
  const all = await match(2, "solo"), [a] = all, at = yard(a); a.test({ at, inv: { cans: 0 } }); await sleep(200);
  const cans = () => [...a.state.loot.entries()].filter(([, l]: any) => l.kind === "fuelcan" && Math.hypot(l.x - at[0], l.z - at[2]) < 2).map(([k]) => k);
  for (let i = 0; i < 2; i++) a.test({ loot: ["fuelcan", 1, at[0] + 0.5, at[1], at[2] + i * 0.4] });
  await until(() => cans().length === 2); a.room.send("pickup", cans()[0]); await until(() => a.inv?.cans === 1);
  a.room.send("pickup", cans()[0]); await sleep(400); expect(a.inv!.cans).toBe(1); expect(cans().length).toBe(1);
  await leave(all);
}, 40000);

it.concurrent("shows a head lamp to everyone, only where it gets dark", async () => {
  for (const size of ["XL", "S"]) {
    const a = await new Bot(URL_, "A").create({ mode: "classic", map: "island", size }), b = await new Bot(URL_, "B").join(a.state.code), seen = () => b.state.players.get(a.room.sessionId).lamp;
    b.room.send("ready", true); await until(() => a.others.length === 1 && a.others[0].ready); a.room.send("start"); await until(() => b.state.phase === "playing", 9000);
    expect(seen()).toBe(false); a.room.send("lamp", "yes"); a.room.send("lamp", true); await sleep(300); expect(seen()).toBe(size === "XL");
    a.room.send("lamp", false); await sleep(300); expect(seen()).toBe(false); await leave([a, b]);
  }
}, 40000);

/** Bots on Military Island, which has nights. */
async function grand(n: number, zombies: boolean, size = "XL") {
  const host = await new Bot(URL_, "N0").create({ mode: "classic", squad: 1, map: "island", size, zombies }), all = [host];
  for (let i = 1; i < n; i++) all.push(await new Bot(URL_, `N${i}`).join(host.state.code));
  all.slice(1).forEach((b) => b.room.send("ready", true)); await until(() => host.others.length === n - 1 && host.others.every((p) => p.ready)); host.room.send("start");
  await until(() => all.every((b) => b.state.phase === "playing"), 9000, "playing"); return all;
}
it.concurrent("lets everyone shoot out lamps in houses and on streets, for the rest of the match", async () => {
  const all = await grand(2, false), [a, b] = all, base = getWorld("island", "XL"), lamps = lampsOf(base.map, base);
  expect(lamps.filter((l) => l.street).length).toBeGreaterThan(3);
  // About four houses in ten are dark from the start, always all of their rooms. Streets never are.
  const rooms = lamps.map((l, i) => ({ l, off: a.state.dark.has(String(i)) })).filter(({ l }) => !l.street), off = rooms.filter((r) => r.off); expect(off.length / rooms.length).toBeGreaterThan(0.25); expect(off.length / rooms.length).toBeLessThan(0.55); expect(a.state.dark.size).toBe(off.length);
  for (const r of off) expect(rooms.every((o) => o.l.at !== r.l.at || o.off)).toBe(true);
  for (const street of [false, true]) {
    const i = lamps.findIndex((l, n) => l.street === street && !b.state.dark.has(String(n)) && base.clear(l.x + 1.5, l.z, 0.4, base.groundAt(l.x + 1.5, l.z, l.y - 0.5) + 0.3, l.y - 0.4) && sees(base, l.x + 1.5, base.groundAt(l.x + 1.5, l.z, l.y - 0.5) + 1.5, l.z, l.x, l.y, l.z)), l = lamps[i], y = base.groundAt(l.x + 1.5, l.z, l.y - 0.5);
    a.test({ at: [l.x + 1.5, y, l.z], inv: { slots: [{ w: "rifle", mag: 30 }, null], active: 0 } }); await until(() => a.ack?.m === 0 && Math.hypot(a.ack.x - l.x - 1.5, a.ack.z - l.z) < 0.5); await press(a, BTN.AIM, 300);
    expect(b.state.dark.has(String(i))).toBe(false);
    for (let k = 0; k < 4 && !b.state.dark.has(String(i)); k++) { a.shootAt(l.x, l.y, l.z); await press(a, BTN.AIM, 250); }
    expect(b.state.dark.has(String(i)), street ? "street" : "room").toBe(true);
  }
  await leave(all);
}, 40000);
it.concurrent("raises the dead at night only when the host wants them, and they can be shot", async () => {
  const all = await grand(2, true), [a, b] = all; let last: ZombieSnap[] = [], bytes = 0;
  for (const p of all) p.room.onMessage("dead", (m: Uint8Array) => { if (p === a) { last = unpackZombies(m).list; bytes += m.byteLength; } });
  const w = getWorld("island", "XL"), t = w.map.trees[Math.floor(w.map.trees.length / 2)], at: [number, number, number] = [t.x + 2, t.y, t.z];
  a.test({ at }); await until(() => a.ack?.m === 0); await sleep(600); expect(last.length).toBe(0);
  a.test({ share: 0.3 }); await until(() => last.length > 4, 8000, "a pack"); expect(last.some((z) => z.s === Z.RISE)).toBe(true); expect(a.notices.join()).toMatch(/dead are rising/);
  const rounds = [...a.state.loot.values()].filter((l: any) => l.kind.startsWith("ammo") || l.kind === "shells").reduce((n: number, l: any) => n + l.n, 0);
  // One set down close by comes and bites; four shots to the body stop it.
  a.test({ calm: 1 }); const y = yard(a); a.test({ at: y, inv: { slots: [{ w: "sniper", mag: 5 }, null], active: 0 } }); await sleep(300);
  a.test({ zombies: [y[0], y[2] - 9, 1] }); await sleep(500); await press(a, BTN.FWD, 700); await until(() => a.damage.some((d) => d.src === "zombie"), 9000, "bitten");
  await until(() => { const z = last.find((q) => q.s !== Z.DEAD); if (z) { a.input(BTN.AIM, 0); a.shootAt(z.x, z.y + 1, z.z); } return a.hits.some((h) => h.zombie && h.killed); }, 15000, "shot it");
  await until(() => b.state.bodies.size === 1, 2000, "a body for everyone"); await until(() => !last.some((q) => q.s === Z.DEAD), 9000, "only the body left"); expect(b.state.bodies.size).toBe(1);
  a.test({ zombies: [y[0] + 20, y[2], 5] }); await sleep(300); expect(last.filter((z) => z.s !== Z.DEAD).length).toBeGreaterThan(3);
  a.test({ share: 0.9 }); await until(() => last.length > 0 && last.every((z) => z.s === Z.DEAD), 9000, "sunrise"); await until(() => last.length === 0, 8000, "gone"); expect(b.state.bodies.size).toBeGreaterThan(5); expect(b.me.hp).toBeGreaterThan(0);
  await leave(all);
  const c = await grand(1, false); let any = 0; c[0].room.onMessage("dead", () => any++); c[0].test({ at }); await until(() => c[0].ack?.m === 0); c[0].test({ share: 0.4 }); await sleep(3500); expect(any).toBe(0); await leave(c);
  // With zombies there is far more ammunition about.
  const boxes = (s: any) => [...s.loot.values()].filter((l: any) => l.kind.startsWith("ammo") || l.kind === "shells").reduce((n: number, l: any) => n + l.n, 0); expect(rounds).toBeGreaterThan(boxes(c[0].state) * 1.8);
}, 70000);
it.concurrent("sends one shining crate at midnight when there are zombies, and its siren gathers them", async () => {
  const all = await grand(1, true), [a] = all, w = getWorld("island", "XL"); let last: ZombieSnap[] = [];
  a.room.onMessage("dead", (m: Uint8Array) => { last = unpackZombies(m).list; });
  const alive = setInterval(() => a.test({ state: { hp: MAX_HP } }), 200);
  a.test({ at: yard(a), share: 0.4 }); await sleep(1500); expect([...a.state.drops.values()].some((d: any) => d.lit)).toBe(false);
  a.test({ share: 0.48 }); await until(() => a.state.drops.size > 0, 3000, "the crate"); expect(a.notices.join()).toMatch(/Midnight supply drop/);
  const d = [...a.state.drops.values()].find((q: any) => q.lit) as any; expect(d.lit).toBeGreaterThan(d.land + 60000);
  a.test({ calm: 1 }); const had = new Set(a.state.loot.keys());
  await until(() => a.state.time > d.land + 300, 40000, "landed");
  const kinds = ([...a.state.loot.entries()] as [string, any][]).filter(([id, l]) => !had.has(id) && Math.hypot(l.x - d.x, l.z - d.z) < 3).map(([, l]) => l.kind); expect(kinds).toContain("flare"); expect(kinds.filter((k) => RARE.includes(k)).length).toBeGreaterThanOrEqual(3);
  // Some that stand a good way off, with nobody near them, come to it.
  const dry = (k: number, r: number) => w.map.height(d.x + Math.cos(k) * r, d.z + Math.sin(k) * r) > 3, k = Array.from({ length: 24 }, (_, i) => i * 0.262).find((q) => [15, 30, 45, 60, 130].every((r) => dry(q, r)))!; expect(k).toBeDefined();
  const spot = (r: number) => [d.x + Math.cos(k) * r, d.z + Math.sin(k) * r], [px, pz] = spot(130); a.test({ at: [px, w.map.height(px, pz), pz] }); await sleep(300);
  a.test({ zombies: [...spot(60), 6] }); await until(() => last.length === 6, 4000, "zombies");
  await until(() => last.filter((q) => Math.hypot(q.x - d.x, q.z - d.z) < 20).length >= 3, 45000, "gathered");
  a.test({ share: 0.5 }); await sleep(600); expect([...a.state.drops.values()].filter((q: any) => q.lit).length).toBe(1);
  // At four in the morning it burns with everything in it.
  a.test({ share: 0.67 }); await until(() => a.notices.some((n) => /burning/.test(n)), 3000, "burnt"); await sleep(200);
  expect(([...a.state.loot.entries()] as [string, any][]).filter(([id, l]) => !had.has(id) && Math.hypot(l.x - d.x, l.z - d.z) < 3).length).toBe(0); expect((a.state.drops.values().next().value as any).lit).toBeLessThanOrEqual(a.state.time);
  clearInterval(alive); await leave(all);
}, 120000);
it.concurrent("a flare gun fires once, into open sky, for everyone to see, only at night, and calls a small drop", async () => {
  const all = await grand(2, false), [a, b] = all, at = yard(a), w = getWorld("island", "XL");
  a.test({ at, share: 0.4 }); await until(() => a.ack?.m === 0); a.room.send("flare"); await sleep(300); expect(b.state.flares.size).toBe(0);
  // rare, but there are some, and nobody carries two
  const lying = [...a.state.loot.values()].filter((l: any) => l.kind === "flare").length; expect(lying).toBeGreaterThan(1); expect(lying).toBeLessThan(13);
  a.test({ loot: ["flare", 1, ...at] }); await until(() => a.inv?.flares === 1, 3000, "picked up"); a.test({ loot: ["flare", 1, ...at] }); await sleep(500); expect(a.inv!.flares).toBe(1);
  const room = w.map.lootSpots.find((s) => w.raycast(s.x, s.y + 1.6, s.z, 0, 1, 0, 60) < 6 && w.clear(s.x, s.z, 0.4, s.y + 0.1, s.y + 1.8))!;
  a.test({ at: [room.x, room.y, room.z] }); await until(() => Math.hypot(a.ack!.x - room.x, a.ack!.z - room.z) < 0.5); a.room.send("flare"); await until(() => a.notices.some((n) => /open sky/.test(n)), 2000, "told why"); expect(a.inv!.flares).toBe(1);
  // the second one still lies at the first place
  at[0] += 8; at[1] = w.map.height(at[0], at[2]); a.test({ at }); await until(() => Math.hypot(a.ack!.x - at[0], a.ack!.z - at[2]) < 0.5); await sleep(500);
  a.test({ share: 0.1 }); await sleep(200); a.room.send("flare"); await until(() => a.notices.some((n) => /only works in the dark/.test(n)), 2000, "not by day"); expect(a.inv!.flares).toBe(1); a.test({ share: 0.4 }); await sleep(500); const before = a.state.drops.size; a.room.send("flare");
  await until(() => b.state.flares.size === 1, 2000, "seen by the other"); const f = [...b.state.flares.values()][0] as any; expect(Math.hypot(f.x - at[0], f.z - at[2])).toBeLessThan(1); await until(() => a.inv!.flares === 0, 2000, "used up");
  expect(a.state.drops.size).toBe(before + 1); const d = [...a.state.drops.values()].at(-1) as any; expect(d.lit).toBe(0); expect(Math.hypot(d.x - at[0], d.z - at[2])).toBeLessThan(135);
  await sleep(18000); expect(b.state.flares.size).toBe(1); await until(() => !b.state.flares.size, 6000, "burnt out");
  const had = new Set(a.state.loot.keys()); await until(() => a.state.time > d.land + 300, 30000, "landed");
  const kinds = ([...a.state.loot.entries()] as [string, any][]).filter(([id, l]) => !had.has(id) && Math.hypot(l.x - d.x, l.z - d.z) < 3).map(([, l]) => l.kind); expect(kinds.filter((k) => RARE.includes(k)).length).toBe(1); expect(kinds).toContain("medkit");
  // The sunrise spoils what is left.
  a.test({ inv: { flares: 1 } }); await until(() => a.inv!.flares === 1); a.test({ share: 0.76 }); await until(() => a.inv!.flares === 0, 3000, "spent"); await until(() => ![...a.state.loot.values()].some((l: any) => l.kind === "flare"), 2000, "none left lying");
  await leave(all);
  const day = await match(2, "solo"); day[0].test({ at: yard(day[0]), inv: { flares: 1 } }); await until(() => day[0].ack?.m === 0); day[0].room.send("flare"); await sleep(400); expect(day[1].state.flares.size).toBe(0);
  expect([...day[0].state.loot.values()].some((l: any) => l.kind === "flare")).toBe(false); await leave(day);
}, 90000);
it.concurrent.each(["S", "L"])("with zombies the %s island has a night too: they rise, lamps work and stones lie about", async (size) => {
  const all = await grand(1, true, size), [a] = all, at = yard(a); let last: ZombieSnap[] = [];
  a.room.onMessage("dead", (m: Uint8Array) => { last = unpackZombies(m).list; });
  expect(a.state).toMatchObject({ size, zombies: true }); expect(a.state.dark.size).toBeGreaterThan(3);
  expect([...a.state.loot.values()].filter((l: any) => l.kind === "stone").length).toBeGreaterThan(5);
  a.test({ at, share: 0.1 }); await sleep(1500); expect(last.length).toBe(0);
  a.test({ share: 0.35 }); await until(() => last.filter((q) => q.s !== Z.DEAD).length > 5, 12000, "risen");
  a.room.send("lamp", true); await until(() => a.me.lamp, 2000, "lamp");
  a.test({ share: 0.9 }); await until(() => last.every((q) => q.s === Z.DEAD), 12000, "fallen at sunrise");
  await leave(all);
}, 60000);
it.concurrent("one is killed from behind without a sound, and a thrown stone lures the others", async () => {
  const all = await grand(1, true), [a] = all, at = yard(a), w = a.world; let last: ZombieSnap[] = [];
  a.room.onMessage("dead", (m: Uint8Array) => { last = unpackZombies(m).list; });
  a.test({ at, share: 0.2 }); await until(() => a.ack?.m === 0); await press(a, BTN.CROUCH, 700);
  let done = false;
  for (let i = 0; i < 12 && !done; i++) {
    a.test({ calm: 1 }); await sleep(250); a.test({ zombies: [at[0] + 6, at[2], 1], state: { hp: MAX_HP } }); await until(() => last.length === 1 && last[0].s === Z.WALK, 3000, "one");
    const q = last[0], x = q.x + Math.sin(q.yaw) * 1.1, z = q.z + Math.cos(q.yaw) * 1.1; a.test({ at: [x, w.groundAt(x, z, q.y + 1), z] }); await sleep(250); a.room.send("use", { k: "stab", id: String(q.id) }); await sleep(150);
    if (a.inv?.busy !== "stab") continue;
    await until(() => a.hits.some((h: any) => h.zombie && h.killed), 2000, "killed"); done = true;
  }
  expect(done).toBe(true);
  // Without a stone in the pocket nothing flies.
  a.test({ at, calm: 1 }); await sleep(400); a.room.send("throw", { k: "stone", yaw: 0, pitch: 0.4, p: 0.8 }); await sleep(400); expect(a.nades.some((n: any) => n.k === "stone")).toBe(false);
  a.test({ inv: { stones: 2 }, zombies: [at[0] + 26, at[2], 4] }); await until(() => last.filter((q) => q.s !== Z.DEAD).length === 4, 3000, "four");
  a.room.send("throw", { k: "stone", yaw: -Math.PI / 2 + 0.9, pitch: 0.4, p: 0.8 }); await until(() => a.nades.some((n: any) => n.k === "stone"), 2000, "in the air"); await until(() => a.inv!.stones === 1, 2000, "one stone less");
  const alive = () => last.filter((q) => q.s !== Z.DEAD), was = alive().map((q) => [q.x, q.z]); await sleep(5500);
  expect(alive().filter((q) => was.every(([x, z]) => Math.hypot(q.x - x, q.z - z) > 2.5)).length).toBeGreaterThan(1);
  await leave(all);
}, 60000);
it.concurrent("the knife kills any zombie that attacks with two strikes, for everybody to see, and only within reach", async () => {
  const all = await grand(2, true), [a, b] = all, at = yard(a); let last: ZombieSnap[] = [], cuts: [string, string][] = [];
  a.room.onMessage("dead", (m: Uint8Array) => { last = unpackZombies(m).list; }); b.room.onMessage("knife", (m: [string, string]) => { cuts.push(m); });
  a.test({ at, share: 0.2 }); await until(() => a.ack?.m === 0);
  const slash = () => a.room.send("use", { k: "slash", id: String(last.find((q) => q.s !== Z.DEAD)?.id) }), hits = () => a.hits.filter((h: any) => h.zombie);
  for (const kind of [0, 2]) {
    a.test({ calm: 1, at }); await sleep(400); a.hits.length = 0; cuts = [];
    a.test({ zombies: [at[0] + 6, at[2], 1, kind], state: { hp: MAX_HP } }); await until(() => last.length === 1 && last[0].s !== Z.DEAD && last[0].k === kind, 3000, "one");
    slash(); await sleep(250); expect(hits().length).toBe(0);
    a.test({ at: [last[0].x + 1.2, at[1], last[0].z] }); await sleep(250);
    // Hammering on the key does not make it faster.
    slash(); slash(); slash(); await until(() => hits().length > 0, 1500, "first strike"); await sleep(200); expect(hits().length).toBe(1); expect(hits()[0].killed).toBe(false);
    await sleep(350); slash(); await until(() => hits().length === 2, 1500, "second strike"); expect(hits()[1].killed).toBe(true);
    await until(() => cuts.length === 2, 1500, "seen"); expect(cuts[0]).toEqual([a.room.sessionId, "slash"]);
  }
  await leave(all);
}, 40000);
it.concurrent("a shot at a parked car sets off its alarm, until somebody gets in or it runs out", async () => {
  const all = await match(2, "solo"), [a, b] = all, at = yard(a), y = (x: number, z: number) => a.world.map.height(x, z);
  const cars = () => [...a.state.vehicles.entries()] as [string, any][], had = new Set(cars().map(([k]) => k));
  a.test({ car: ["jeep", at[0], y(at[0], at[2] - 9), at[2] - 9, 0] }); await until(() => cars().some(([k]) => !had.has(k))); const [id, car] = cars().find(([k]) => !had.has(k))!;
  a.test({ at, inv: { slots: [{ w: "rifle", mag: 30 }, null], active: 0 } }); b.test({ at: [at[0] + 2.2, y(at[0] + 2.2, at[2] - 9), at[2] - 9] }); await until(() => all.every((p) => p.ack?.m === 0)); await press(a, BTN.AIM, 300); expect(car.alarm).toBe(0);
  const hit = async () => { a.shootAt(car.x, car.y + 0.8, car.z); await press(a, BTN.AIM, 250); };
  await hit(); await until(() => b.state.vehicles.get(id).alarm > b.state.time, 2000, "alarm");
  b.room.send("use", { k: "ride", id }); await until(() => car.s0 === b.room.sessionId, 3000, "in"); await until(() => car.alarm === 0, 2000, "quiet"); await hit(); await sleep(300); expect(car.alarm).toBe(0);
  b.room.send("use", { k: "ride", id }); await until(() => !car.s0); await hit(); await until(() => car.alarm > 0, 2000, "again"); await until(() => car.alarm === 0, 17000, "ran out");
  await leave(all);
}, 60000);
it.concurrent("counts the zombies everybody killed on the results", async () => {
  const all = await grand(2, true), [a, b] = all, at = yard(a); let last: ZombieSnap[] = [];
  a.room.onMessage("dead", (m: Uint8Array) => { last = unpackZombies(m).list; });
  a.test({ calm: 1 }); a.test({ share: 0.3, at, inv: { slots: [{ w: "sniper", mag: 5 }, null], active: 0 } }); b.test({ at: [at[0], b.world.map.height(at[0], at[2] - 40), at[2] - 40] }); await until(() => all.every((p) => p.ack?.m === 0));
  const alive = setInterval(() => a.test({ state: { hp: MAX_HP } }), 200);
  for (let n = 1; n <= 2; n++) {
    a.test({ zombies: [at[0], at[2] + 9, 1], inv: { slots: [{ w: "sniper", mag: 5 }, null], active: 0 } });
    await until(() => { const z = last.find((q) => q.s !== Z.DEAD); if (z) { a.input(BTN.AIM, 0); a.shootAt(z.x, z.y + 1, z.z); } return a.hits.filter((h) => h.zombie && h.killed).length === n; }, 15000, `kill ${n}`);
  }
  clearInterval(alive); const x = at[0], z = at[2] - 9, y = b.world.map.height(x, z);
  a.test({ calm: 1, inv: { slots: [{ w: "sniper", mag: 5 }, null], active: 0 } }); b.test({ at: [x, y, z], state: { hp: 3 } }); await until(() => Math.hypot(b.ack!.x - x, b.ack!.z - z) < 0.5); await sleep(1500);
  await snipe(a, x, y + 1.1, z); await until(() => a.results.length, 8000, "results");
  const row = (n: string) => a.results[0].rows.find((r) => r.name === n)!; expect(row("N0").zombies).toBe(2); expect(row("N0").kills).toBe(1); expect(row("N1").zombies).toBe(0);
  await leave(all);
}, 60000);

it.concurrent("vehicles wait somewhere else every match, always beside a road and well apart", async () => {
  for (const [id, size] of royaleMaps()) {
    const w = getWorld(id, size), n = { S: 8, L: 18, XL: 44 }[size as "S" | "L" | "XL"], runs = [1, 2, 3].map((seed) => { const st = new RoomState(), g = new Garage(st, w.fork()); g.scatter(makeRng(seed), n); return [...g.all.values()].map((v) => [v.drive.x, v.drive.z]); });
    const near = (x: number, z: number) => { for (let a = 0; a < 6.28; a += 0.4) for (const d of [0, 4, 8, 10]) if (sampleGrid(w.map.grid, w.map.road, x + Math.cos(a) * d, z + Math.sin(a) * d) > 0.03) return true; return false; };
    for (const r of runs) { expect(r.length, `${id} ${size}`).toBe(n); expect(r.every(([x, z]) => near(x, z)), `${id} ${size}`).toBe(true); }
    const same = runs[0].filter(([x, z]) => runs[1].some(([a, c]) => Math.hypot(a - x, c - z) < 5)).length; expect(same / n, `${id} ${size}`).toBeLessThan(size === "S" ? 0.8 : 0.5);
  }
});
it.concurrent("others see what somebody holds and that a throw is coming, and stones lie outside in zombie matches", async () => {
  const all = await grand(2, true), [a, b] = all, w = a.world, seen = () => b.state.players.get(a.room.sessionId) as any, stones = [...a.state.loot.values()].filter((l: any) => l.kind === "stone") as any[];
  expect(stones.length).toBeGreaterThan(120); expect(stones.filter((s) => s.n === 1 || s.count === 1 || s.amount === 1).length).toBeGreaterThan(stones.length * 0.5);
  for (const s of stones) expect(w.raycast(s.x, s.y + 1.3, s.z, 0, 1, 0, 12, false)).toBe(12);
  a.test({ at: yard(a), calm: 1, inv: { frags: 1 } }); await until(() => a.inv?.frags === 1);
  a.room.send("hand", ["frag", false]); await until(() => seen().held === "frag" && !seen().cook, 2000, "in hand");
  a.room.send("hand", ["frag", true]); await until(() => !!seen().cook, 2000, "about to throw");
  a.room.send("throw", { k: "frag", yaw: 0, pitch: 0.4, p: 1 }); await until(() => !seen().cook && seen().held === "", 2000, "empty hand");
  a.room.send("hand", ["smoke", false]); await sleep(300); expect(seen().held).toBe("");
  await leave(all);
}, 30000);

it.concurrent("does not reload a gun with bullets in it when a page has lost count, and counts shots that arrive together", async () => {
  const all = await match(2, "solo"), [a] = all, [x, y, z] = yard(a);
  await until(() => a.inv, 3000, "its things"); a.test({ at: [x, y, z], inv: { slots: [{ w: "pdw", mag: 20 }, null], active: 0, ammo: { ...a.inv!.ammo, [WEAPONS.pdw.ammo!]: 60 } } }); await until(() => a.inv?.slots[0]?.w === "pdw" && a.ack && Math.hypot(a.ack.x - x, a.ack.z - z) < 2, 3000, "the gun");
  await sleep(400); const full = a.inv!.slots[0]!.mag;
  // Three shots, 50 ms apart, that were held up on their way.
  for (let i = 0; i < 3; i++) a.shootAt(x + 20, y + 1, z); await until(() => a.inv!.slots[0]!.mag === full - 3, 1500, () => `three shots, ${full - a.inv!.slots[0]!.mag} counted`);
  a.room.send("reload", { empty: true }); await sleep(250); expect(a.inv!.reload).toBe(0); expect(a.inv!.slots[0]!.mag).toBe(full - 3);
  a.room.send("reload"); await until(() => a.inv!.reload > 0, 1500, "a reload that was asked for");
  await leave(all);
}, 30000);
