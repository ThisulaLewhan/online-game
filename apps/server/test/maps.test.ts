import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ARMOR_ABSORB, edgeOf, insideOf, mapsOf, type ArenaId, BTN, FLAG, MAP_IDS, royaleMaps, layoutOf, type MapSize, MAX_HP, WEAPONS, heightOf, stanceOf, getWorld, type GameModeId, type MapId, type MatchSettings } from "@dropzone/shared";
import { Combatant, soak } from "../src/systems/player";
import { Bot, sleep, startServer, until } from "./harness";

const URL_ = "http://localhost:2606";
let server: ChildProcess;
beforeAll(async () => { server = await startServer(2606); }, 20000);
afterAll(() => { server.kill(); });

async function start(n: number, o: Partial<MatchSettings>) {
  const host = await new Bot(URL_, "P0").create({ ...o });
  const all = [host, ...(await Promise.all(Array.from({ length: n - 1 }, (_, i) => new Bot(URL_, `P${i + 1}`).join(host.state.code))))];
  all.slice(1).forEach((b) => b.room.send("ready", true));
  await until(() => host.others.length === n - 1 && [...host.state.players.values()].every((p: any) => p.loaded) && host.others.every((p) => p.ready));
  host.room.send("start");
  await until(() => all.every((b) => b.state.phase === "playing" && b.inv && b.ack), 9000, "playing");
  return all;
}
const leave = (all: Bot[]) => Promise.all(all.map((b) => b.room.leave()));

it.concurrent("a new map has to be loaded by everyone before the host can start", async () => {
  const host = await new Bot(URL_, "Host").create({ mode: "classic" }), guest = await new Bot(URL_, "Guest").join(host.state.code);
  guest.room.send("ready", true);
  await until(() => host.others[0]?.ready && host.others[0].loaded);
  guest.room.send("settings", { map: "urban" });
  host.room.send("settings", { map: "urban" });
  await until(() => guest.state.map === "urban" && !guest.me.loaded);
  host.loaded();
  guest.room.send("loaded", "island-L"); guest.room.send("loaded", "urban-S");
  host.room.send("start");
  await until(() => host.notices.length);
  expect(host.notices[0]).toBe("Guest is still loading the map");
  guest.loaded();
  await until(() => guest.me.loaded);
  // The other size of the same map is another map.
  host.room.send("settings", { size: "S" });
  await until(() => guest.state.size === "S" && !guest.me.loaded && !host.me.loaded);
  expect(guest.world.map.radius).toBeLessThan(300);
  host.loaded(); guest.loaded();
  await until(() => guest.me.loaded && host.me.loaded);
  host.room.send("start");
  await until(() => guest.state.phase === "countdown");
  await leave([host, guest]);
}, 20000);

const PLAN = (["tdm", "gungame", "sniper", "survival"] as GameModeId[]).flatMap((mode) => mapsOf(mode).map((map) => [map, mode] as const));
it.concurrent.each(PLAN)("%s plays %s", async (map, mode) => {
  const all = await start(mode === "tdm" ? 4 : 3, { map, mode, target: 5 }), out: string[] = [], edge = edgeOf(map as ArenaId);
  expect(all[0].state.vehicles.size).toBe(0);
  // A gun game is long; a few kills show that it runs.
  const over = () => (mode === "gungame" ? all.some((b) => b.me.score >= 3) : all.every((b) => b.results.length));
  const loop = setInterval(() => all.forEach((b) => { b.think([0, 0]); if (b.ack && insideOf(edge, b.ack.x, b.ack.z) < -0.5) out.push(`${b.ack.x},${b.ack.z}`); }), 33);
  try { await until(over, 230000, () => `an end on ${map}, scores ${all.map((b) => b.me?.score)}`); } finally { clearInterval(loop); }
  expect(out).toEqual([]);
  expect(all[0].kills.some((k) => k.killerId)).toBe(true); expect(all.some((b) => b.spawns.length)).toBe(true);
  await leave(all);
}, 250000);

it.concurrent.each(royaleMaps())("battle royale lands everyone and lays out loot on %s %s", async (map, size) => {
  const all = await start(3, { map, size, mode: "classic", squad: 1 });
  expect(all[0].state.loot.size).toBeGreaterThan(100);
  expect(all[0].state.zone.r).toBe(layoutOf(map, size).radius);
  // how far above the ground everyone first touched something: whoever comes down on a tall roof may slide off it and get hurt
  const perch = all.map(() => -1);
  const t0 = Date.now(), loop = setInterval(() => all.forEach((b, i) => { if (perch[i] < 0 && b.ack?.m === 0) perch[i] = Math.max(0, b.ack.y - b.world.map.height(b.ack.x, b.ack.z)); b.input(b.ack?.m === 0 ? 0 : BTN.FWD, i * 2); if (b.ack?.m === 3 && Date.now() - t0 > 4000 + i * 4000) b.room.send("jump"); }), 33);
  try { await until(() => all.every((b) => b.ack!.m === 0 && (b.ack!.g || b.ack!.w)), 50000, "landing"); } finally { clearInterval(loop); }
  all.forEach((b, i) => { expect(b.ack!.y).toBeGreaterThanOrEqual(b.world.map.height(b.ack!.x, b.ack!.z) - 0.01); if (perch[i] < 4) expect(b.me.hp).toBeGreaterThan(MAX_HP - 30); });
  await leave(all);
}, 70000);

it.concurrent("everyone sees crouching, lying down and jumping, and the body really gets lower", async () => {
  const [a, b] = await start(2, { mode: "survival", map: "depot" });
  const seen = () => b.state.players.get(a.room.sessionId);
  const hold = async (buttons: number, ms: number) => { const end = Date.now() + ms; while (Date.now() < end) { a.input(buttons, 0); b.input(0, 0); await sleep(33); } };
  await hold(0, 300);
  expect(stanceOf(seen().flags)).toBe(0);
  await hold(BTN.CROUCH, 700);
  expect(stanceOf(seen().flags)).toBe(1); expect(a.ack!.c).toBe(1);
  await hold(BTN.PRONE, 1200);
  expect(stanceOf(seen().flags)).toBe(2); expect(a.ack!.c).toBe(2); expect(heightOf(a.ack!.c)).toBeLessThan(0.75);
  // lying down it is possible to shoot, but not to jump
  const y = a.ack!.y;
  a.shootAt(a.ack!.x + 9, a.ack!.y + 4, a.ack!.z);
  await until(() => b.shots.length, 1500, "a shot from the ground");
  expect(b.shots[0].o[1] - y).toBeLessThan(0.75);
  await hold(BTN.PRONE | BTN.JUMP, 400);
  expect(a.ack!.y).toBeLessThan(y + 0.2);
  await hold(0, 1200);
  expect(stanceOf(seen().flags)).toBe(0);
  let top = 0;
  for (let i = 0; i < 25; i++) { a.input(i < 6 ? BTN.JUMP : 0, 0); b.input(0, 0); top = Math.max(top, seen().y - y); if (i > 4 && i < 10) expect(seen().flags & FLAG.GROUND).toBe(0); await sleep(33); }
  expect(top).toBeGreaterThan(0.7);
  await leave([a, b]);
}, 30000);

it.concurrent("shots do the damage the weapon table says, and heads hurt more", async () => {
  // One walks up to the other, who stands still, and shoots with full aim.
  const [a, b] = await start(2, { mode: "sniper", map: "range" });
  const seen = () => a.state.players.get(b.room.sessionId);
  // Nothing between the gun, which is held to the right, and the body or the head. Walking goes on until that is so, and off a ladder, where nobody can shoot.
  const free = (up: number, side: number) => { const f = seen(), k = a.ack!, yaw = Math.atan2(-(f.x - k.x), -(f.z - k.z)), x = k.x + Math.cos(yaw) * side, z = k.z - Math.sin(yaw) * side, dx = f.x - x, dy = f.y + up - k.y - 1.45, dz = f.z - z, l = Math.hypot(dx, dy, dz); return l < 14 && a.world.raycast(x, k.y + 1.45, z, dx / l, dy / l, dz / l, l) >= l - 0.3; };
  const clear = () => !(a.me.flags & FLAG.CLIMB) && free(1, 0) && free(1, 0.3) && free(1.62, 0.3);
  let there = false;
  const loop = setInterval(() => { b.input(0, 0); const f = seen(), k = a.ack!; if (!f.alive) return; const yaw = Math.atan2(-(f.x - k.x), -(f.z - k.z)); if (there && clear()) a.input(BTN.AIM, yaw); else a.walk(yaw); }, 33);
  try {
    await until(clear, 45000, "a clear line"); there = true; await sleep(2600);
    const w = WEAPONS[a.inv!.slots[a.inv!.active]!.w];
    const shoot = async (h: number) => { const n = a.hits.length; for (let i = 0; i < 12 && a.hits.length === n; i++) { a.shootAt(seen().x, seen().y + h, seen().z); await sleep(w.interval + 60); } return a.hits[n]; };
    const body = await shoot(1.0), hp = b.me.hp;
    expect(body).toMatchObject({ head: false, dmg: Math.round(w.damage * (1 - ARMOR_ABSORB)) });
    expect(hp).toBeLessThan(MAX_HP);
    const head = await shoot(1.62);
    expect(head).toMatchObject({ head: true, dmg: Math.min(hp, Math.round(w.damage * w.headMult)) });
  } finally { clearInterval(loop); }
  await leave([a, b]);
}, 70000);

it("vests help the body, helmets help the head, and both wear out", () => {
  const p = { armor: 60, helmet: 40 };
  expect(soak(p, 50, 0)).toBeCloseTo(30); expect(p).toEqual({ armor: 40, helmet: 40 });
  expect(soak(p, 0, 60)).toBeCloseTo(33); expect(p).toEqual({ armor: 40, helmet: 13 });
  expect(soak(p, 300, 300)).toBeCloseTo(547); expect(p).toEqual({ armor: 0, helmet: 0 });
  expect(soak(p, 20, 20)).toBe(40);
});

it("keeps up with a 60 Hz player although server ticks come late, and works off a backlog", () => {
  const world = getWorld("island", "S"), spot = world.map.pois[0];
  const c = new Combatant(null as any, {} as any);
  c.spawn(spot.x, world.map.height(spot.x, spot.z) + 1, spot.z, 0, 0);
  let sent = 0;
  const run = (seconds: number, tick: number) => { for (let t = 0; t < seconds * 1000; t += tick) { const due = sent + (tick * 60) / 1000; const list = []; for (let n = Math.floor(sent) + 1; n <= Math.floor(due); n++) list.push([n, 0, 0, 0]); sent = due; c.enqueue(list); c.simulate(world, tick); } };
  run(120, 34.2);
  expect(Math.floor(sent) - c.lastSeq).toBeLessThan(5);
  // the server stops for half a second while the player keeps sending
  for (let i = 0; i < 3; i++) { const list = []; for (let k = 0; k < 10; k++) list.push([Math.floor(++sent), 0, 0, 0]); c.enqueue(list); }
  c.simulate(world, 33);
  expect(Math.floor(sent) - c.lastSeq).toBeGreaterThan(12);
  run(12, 34.2);
  expect(Math.floor(sent) - c.lastSeq).toBeLessThan(10);
});
