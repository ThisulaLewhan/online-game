import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { BTN, CODE_LENGTH, LEAVE_KICKED, SERVER_ERR } from "@dropzone/shared";
import { Bot, sleep, startServer, until } from "./harness";

const URL_ = "http://localhost:2601";
let srv: ChildProcess;
beforeAll(async () => { srv = await startServer(2601); }, 20000);
afterAll(() => void srv.kill());
const err = (p: Promise<unknown>) => p.then(() => null, (e) => e);

it("creates a coded room, fills to ten, and explains refusals", async () => {
  const host = await new Bot(URL_, "Host").create({ mode: "classic", duration: 15 });
  const code = host.state.code;
  expect(code).toHaveLength(CODE_LENGTH);
  expect(host.room.roomId).toBe(code);
  expect(host.state.mode).toBe("classic");
  const guests = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => new Bot(URL_, i < 3 ? "Same" : `G${i}`).join(code)));
  await until(() => host.state.players.size === 10);
  expect(new Set(host.others.map((p) => p.name)).size).toBe(9);
  expect(new Set([...host.state.players.values()].map((p: any) => p.slot)).size).toBe(10);
  expect((await err(new Bot(URL_, "Late").join(code)))?.code).toBe(SERVER_ERR.FULL);
  expect((await err(new Bot(URL_, "Lost").join("ZZZZZ")))?.code).toBeTruthy();
  expect(await (await fetch(`${URL_}/rooms/${code}`)).json()).toEqual({ code, players: 10, max: 10, started: false, mode: "classic", back: null });
  expect((await fetch(`${URL_}/rooms/ZZZZZ`)).status).toBe(404);

  // everybody chooses their own character and the others see it; nonsense is ignored
  const seen = (id: string) => host.state.players.get(id).woman;
  guests[0].room.send("woman", true); await until(() => seen(guests[0].room.sessionId) === true); expect(seen(host.room.sessionId)).toBe(false);
  const looks = () => [...host.state.players.values()].map((p: any) => p.look); expect(new Set(looks()).size).toBe(10);
  const mine = () => host.state.players.get(guests[0].room.sessionId).look; guests[0].room.send("look", 7); await until(() => mine() === 7);
  for (const v of [10, -1, 1.5, "3", null]) guests[0].room.send("look", v); await sleep(100); expect(mine()).toBe(7);
  guests[0].room.send("woman", "no"); await sleep(100); expect(seen(guests[0].room.sessionId)).toBe(true);

  // only the host can start, change settings or kick
  guests[0].room.send("start"); guests[0].room.send("settings", { duration: 25 }); guests[0].room.send("kick", host.room.sessionId);
  await sleep(200);
  expect(host.state.phase).toBe("lobby"); expect(host.state.duration).toBe(15); expect(host.left).toBeNull();
  host.room.send("start");
  await until(() => host.notices.length);
  expect(host.notices[0]).toMatch(/Waiting for/);

  for (const g of guests.splice(5)) await g.room.leave();
  await until(() => host.state.players.size === 6);
  host.room.send("kick", guests[4].room.sessionId);
  await until(() => guests[4].left !== null);
  expect(guests[4].left).toBe(LEAVE_KICKED);
  await until(() => host.state.players.size === 5);

  // host leaves: somebody else takes over
  const hostId = host.room.sessionId;
  await host.room.leave();
  await until(() => guests[0].state.players.size === 4);
  const next = guests.find((g) => g.room.sessionId === guests[0].state.hostId)!;
  expect(next).toBeTruthy(); expect(next.room.sessionId).not.toBe(hostId);
  for (const g of guests.slice(0, 4)) g.room.send("ready", true);
  await until(() => [...next.state.players.values()].every((p: any) => p.ready));
  next.room.send("start"); next.room.send("start"); next.room.send("start");
  await until(() => next.state.phase === "countdown");
  const startAt = next.state.startAt;
  const late = await new Bot(URL_, "Late").join(code); expect(late.me.inMatch).toBe(false); await late.room.leave();
  await sleep(300);
  expect(next.state.startAt).toBe(startAt);
  for (const g of guests.slice(0, 4)) await g.room.leave();
  await sleep(300);
  // the match is kept for a while in case somebody returns; rejoin.test.ts covers what happens then
  expect((await fetch(`${URL_}/rooms/${code}`)).status).toBe(200);
}, 20000);

it("recovers a dropped connection mid-match and frees the seat of someone who never returns", async () => {
  const a = await new Bot(URL_, "A").create({});
  const b = await new Bot(URL_, "B").join(a.state.code);
  b.room.send("ready", true);
  await until(() => a.others[0]?.ready);
  a.room.send("start");
  await until(() => b.state.phase === "playing", 7000, "playing");
  b.room.reconnection.minUptime = 0;
  b.input(BTN.FWD, 0);
  await until(() => b.ack && b.ack.q === 2);
  (b.room.connection as any).transport.ws.close();
  await until(() => a.others[0].connected === false, 4000, "drop seen");
  await until(() => a.others[0].connected === true, 8000, "reconnect seen");
  b.seq = 0;
  b.input(BTN.FWD, 0);
  await until(() => b.ack!.q === 2, 3000, "inputs accepted after reconnect");

  // host drop hands over control straight away
  a.room.reconnection.enabled = false;
  (a.room.connection as any).transport.ws.close();
  await until(() => b.state.hostId === b.room.sessionId, 4000, "host handover");
  await b.room.leave();
}, 30000);

it("limits a speed hacker to real time", async () => {
  const a = await new Bot(URL_, "Hack").create({});
  a.room.send("start");
  await until(() => a.state.phase === "playing", 7000);
  a.room.send("jump"); await until(() => a.ack?.m === 1, 2000, "out of the plane");
  // The plane flies any way it likes; its speed has to wear off before the glide can be measured. Towards the middle, so the edge of the map never stops it.
  const yaw = Math.atan2(a.me.x, a.me.z);
  for (const end = Date.now() + 5500; Date.now() < end; await sleep(33)) a.input(BTN.FWD, yaw);
  const t0 = Date.now(), x0 = a.me.x, z0 = a.me.z;
  while (Date.now() - t0 < 3500) { a.input(BTN.FWD, yaw, 0, 10); await sleep(20); }
  await sleep(150);
  const v = Math.hypot(a.me.x - x0, a.me.z - z0) / ((Date.now() - t0) / 1000);
  expect(v).toBeGreaterThan(10); expect(v).toBeLessThan(29); // free-fall glide is 24 m/s, and a busy computer measures a little more
  a.room.send("input", "junk"); a.room.send("fire", { d: [NaN, 0, 0] }); a.room.send("pickup", { $: 1 }); a.room.send("switch", 9); a.room.send("input", [[1, 2]]);
  await sleep(100);
  expect(a.left).toBeNull();
  await a.room.leave();
}, 25000);

it("gives a room made without rules a full set", async () => {
  const host = await new Bot(URL_, "Host").create({});
  expect([host.state.mode, host.state.duration]).toEqual(["classic", 25]);
  await host.room.leave();
});

it("makes room codes out of letters only", async () => {
  const all = await Promise.all(Array.from({ length: 6 }, (_, i) => new Bot(URL_, `C${i}`).create({})));
  for (const b of all) { expect(b.state.code).toMatch(/^[A-Z]{5}$/); await b.room.leave(); }
});

it("lets one of a team jump for the others, and any of them go alone", async () => {
  const lead = await new Bot(URL_, "Lead").create({ squad: 4 }), rest = await Promise.all(["Two", "Three", "Four"].map((n) => new Bot(URL_, n).join(lead.state.code))), all = [lead, ...rest], [two, three, four] = rest;
  await until(() => lead.state.players.size === 4); lead.room.send("settings", { squad: 10 }); await sleep(150);
  for (const b of rest) { b.room.send("team", 0); b.room.send("ready", true); } lead.room.send("team", 0); await sleep(300);
  expect(all.map((b) => b.me.team)).toEqual([0, 0, 0, 0]);
  await until(() => lead.others.every((p) => p.ready)); lead.room.send("start"); await until(() => lead.state.phase === "countdown", 5000, () => `countdown: ${lead.notices}`);
  two.room.send("lead", true); await until(() => lead.me.lead === two.room.sessionId, 3000, "follows");
  lead.room.send("lead", true); await until(() => all.every((b) => b.me.lead === lead.room.sessionId), 3000, "taken over");
  await until(() => lead.state.phase === "playing" && all.every((b) => b.ack?.m === 3), 15000, "in the air"); await sleep(1500);
  four.room.send("jump"); await until(() => four.ack?.m === 1, 3000, "alone"); await until(() => four.me.lead === "", 1000, "no leader"); expect(two.ack!.m).toBe(3);
  lead.room.send("jump"); await until(() => two.ack?.m === 1 && three.ack?.m === 1, 2000, "all out at once"); await until(() => two.me.tow && three.me.tow, 1000, "both towed"); expect(four.me.tow).toBe(false);
  const near = (b: Bot) => Math.hypot(b.me.x - lead.me.x, b.me.y - lead.me.y, b.me.z - lead.me.z);
  // The leader steers; what the others press does not matter.
  for (let i = 0; i < 25; i++) { lead.input(BTN.FWD, 1); two.input(BTN.FWD, -2); await sleep(33); }
  expect(near(two)).toBeLessThan(9); expect(near(three)).toBeLessThan(9); expect(near(two)).toBeGreaterThan(2);
  lead.input(BTN.JUMP, 1); await until(() => lead.ack?.m === 2 && two.ack?.m === 2 && three.ack?.m === 2, 2000, "parachutes together");
  three.room.send("jump"); await until(() => !three.me.tow, 2000, "lets go"); expect(three.ack!.m).toBe(2); expect(two.me.tow).toBe(true);
  await Promise.all(all.map((b) => b.room.leave()));
}, 45000);
