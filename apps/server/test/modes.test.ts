import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ARENA_MIN, CHAMBER_MELEE, WEAPONS, gunLadder, type MatchSettings, type WeaponId } from "@dropzone/shared";
import { Bot, sleep, startServer, until } from "./harness";

const REAL = "http://localhost:2604", FAST = "http://localhost:2605";
let real: ChildProcess, fast: ChildProcess;
beforeAll(async () => { [real, fast] = await Promise.all([startServer(2604), startServer(2605, { DROPZONE_TIME_SCALE: "0.03" })]); }, 20000);
afterAll(() => { real.kill(); fast.kill(); });

const RADAR = 5, LIMIT = 110000;
async function start(n: number, o: Partial<MatchSettings>, url = REAL) {
  const host = await new Bot(url, "P0").create({ minPlayers: 2, area: RADAR, respawn: 1, ...o });
  const all = [host, ...(await Promise.all(Array.from({ length: n - 1 }, (_, i) => new Bot(url, `P${i + 1}`).join(host.state.code))))];
  all.slice(1).forEach((b) => b.room.send("ready", true));
  await until(() => host.others.length === n - 1 && host.others.every((p) => p.ready));
  host.room.send("start");
  await until(() => all.every((b) => b.state.phase === "playing" && b.inv && b.ack), 9000, "playing");
  return all;
}
async function fight(all: Bot[], watch: () => void = () => {}, ms = LIMIT) {
  const { x, z } = all[0].state.zone;
  const loop = setInterval(() => { all.forEach((b) => b.think([x, z])); watch(); }, 33);
  try { await until(() => all.every((b) => b.results.length), ms, "a result"); } finally { clearInterval(loop); }
  const r = all[0].results[0];
  for (const b of all) expect(b.results).toEqual([r]);
  // the scoreboard agrees with the kill messages everyone saw
  for (const row of r.rows) {
    expect(row.kills).toBe(all[0].kills.filter((k) => !k.down && k.killerId === row.id).length);
    expect(row.deaths).toBe(all[0].kills.filter((k) => !k.down && k.victimId === row.id).length);
  }
  return r;
}
const leave = (all: Bot[]) => Promise.all(all.map((b) => b.room.leave()));

it.concurrent("only the host changes settings, and only to valid values", async () => {
  const host = await new Bot(REAL, "Host").create({ mode: "ffa" }), guest = await new Bot(REAL, "Guest").join(host.state.code);
  const now = () => { const { map, mode, duration, target, respawn, area, weapons, shrink } = guest.state; return { map, mode, duration, target, respawn, area, weapons, shrink }; };
  expect(now()).toEqual({ map: "island", mode: "ffa", duration: 10, target: 20, respawn: 3, area: 0, weapons: 127, shrink: false });
  guest.room.send("settings", { duration: 30 });
  host.room.send("settings", { duration: 7, target: -1, respawn: 99, area: 50, weapons: 0, shrink: "yes", mode: "constructor" });
  await sleep(200);
  expect(now()).toMatchObject({ mode: "ffa", duration: 10, target: 20, area: 0, weapons: 127 });
  host.room.send("settings", { duration: 15, target: 30, respawn: 5, area: 2, weapons: 3 });
  await until(() => guest.state.duration === 15);
  expect(now()).toMatchObject({ target: 30, respawn: 5, area: 2, weapons: 3 });
  // free for all needs some way to end
  host.room.send("settings", { duration: 0 }); host.room.send("settings", { target: 0 });
  await until(() => guest.state.target === 0);
  expect(guest.state.duration).toBeGreaterThan(0);
  host.room.send("settings", { mode: "killrace" });
  await until(() => guest.state.mode === "killrace");
  expect(now()).toMatchObject({ target: 10, duration: 0, area: 2, weapons: 3 });
  host.room.send("settings", { target: 0 });
  await sleep(150);
  expect(guest.state.target).toBe(10);
  await leave([host, guest]);
}, 15000);

it.concurrent("kill race: respawns until someone reaches the target, then replays", async () => {
  const all = await start(3, { mode: "killrace", target: 5 });
  expect(all[0].state.zone.r).toBe(ARENA_MIN);
  const r = await fight(all);
  expect(r).toMatchObject({ mode: "killrace", why: "score", goal: 5 });
  expect(r.rows[0]).toMatchObject({ id: r.winnerId, score: 5, kills: 5, place: 1 });
  expect(all.reduce((a, b) => a + b.spawns.length, 0)).toBeGreaterThan(0);
  expect(all[0].kills.every((k) => k.back === 1000)).toBe(true);
  await until(() => all[0].state.phase === "lobby", 12000, "reset");
  all.slice(1).forEach((b) => b.room.send("ready", true));
  await until(() => all[0].others.every((p) => p.ready));
  all[0].room.send("start");
  await until(() => all.every((b) => b.state.phase === "countdown" && b.me.score === 0 && b.me.kills === 0 && b.me.alive));
  await leave(all);
}, 140000);

it.concurrent("gun game: each kill hands over the next weapon and the list decides the winner", async () => {
  const rules = { mode: "gungame", weapons: 0b11 } as const, ladder = gunLadder(rules);
  expect(ladder).toEqual(["rifle", "smg", "ak", "scar", "pdw"]);
  const all = await start(3, rules), wrong: string[] = [];
  const r = await fight(all, () => { for (const p of all[0].state.players.values()) if (p.alive && p.score < ladder.length && p.weapon !== "fists" && p.weapon !== ladder[p.score]) wrong.push(`${p.score}:${p.weapon}`); });
  expect(wrong).toEqual([]);
  expect(r).toMatchObject({ mode: "gungame", why: "score", goal: ladder.length });
  expect(r.rows[0]).toMatchObject({ id: r.winnerId, score: ladder.length });
  expect(all[0].kills.filter((k) => k.killerId === r.winnerId).map((k) => k.weapon)).toEqual(ladder);
  await leave(all);
}, 140000);

it.concurrent("team deathmatch: balanced teams, no friendly kills, team score wins", async () => {
  const all = await start(4, { mode: "tdm", target: 5 });
  const team = new Map([...all[0].state.players.values()].map((p: any) => [p.id, p.team]));
  expect([...team.values()].filter((t) => t === 0)).toHaveLength(2);
  const r = await fight(all);
  expect(Math.max(...r.teamScores)).toBe(5);
  expect(r.teamScores[r.team]).toBe(5);
  expect(r.rows.slice(0, 2).every((x) => x.team === r.team)).toBe(true);
  for (const k of all[0].kills) if (k.killerId) expect(team.get(k.killerId)).not.toBe(team.get(k.victimId));
  await leave(all);
}, 140000);

it.concurrent("snipers only: nobody ever holds anything else", async () => {
  const all = await start(3, { mode: "sniper", target: 5 }), seen = new Set<WeaponId>();
  const r = await fight(all, () => { for (const p of all[0].state.players.values()) seen.add(p.weapon); });
  expect([...seen].every((w) => WEAPONS[w].cls === "sniper")).toBe(true);
  expect([...all[0].state.loot.values()].every((l: any) => l.kind === "medkit" || l.kind === "smoke")).toBe(true);
  expect(r.rows[0].score).toBe(5);
  await leave(all);
}, 140000);

it.concurrent("one in the chamber: one bullet, one kill, one bullet back", async () => {
  const all = await start(3, { mode: "chamber", target: 5 });
  for (const b of all) expect(b.inv!.slots).toEqual([{ w: "pistol", mag: 1 }, null]);
  let most = 0;
  const r = await fight(all, () => { for (const b of all) most = Math.max(most, b.inv?.slots[0]?.mag ?? 0); });
  expect(r.rows[0].score).toBe(5);
  expect(most).toBeLessThanOrEqual(5);
  for (const b of all) for (const h of b.hits) expect(h.killed || h.dmg === CHAMBER_MELEE).toBe(true);
  expect(all.every((b) => Object.values(b.inv!.ammo).every((n) => n === 0))).toBe(true);
  await leave(all);
}, 140000);

it.concurrent("survival: one life, no closing zone, last one alive wins", async () => {
  const all = await start(3, { mode: "survival" }), radii = new Set<number>();
  const r = await fight(all, () => radii.add(all[0].state.zone.r));
  expect(radii.size).toBe(1);
  expect(r).toMatchObject({ mode: "survival", why: "last" });
  expect(r.rows.map((x) => x.place)).toEqual([1, 2, 3]);
  expect(all.every((b) => !b.spawns.length)).toBe(true);
  await leave(all);
}, 140000);

it.concurrent("the timer ends a match, and a kill-less one is a draw", async () => {
  const all = await start(3, { mode: "ffa", duration: 5, target: 0 }, FAST);
  const t = Date.now(), length = all[0].state.endAt - all[0].state.startAt;
  expect(length).toBeCloseTo(9000, -1);
  await until(() => all.every((b) => b.results.length), 12000, "timer");
  expect(Date.now() - t).toBeGreaterThan(7500);
  expect(all[2].results[0]).toMatchObject({ why: "time", winnerId: "", winner: "" });
  await leave(all);
}, 30000);

it.concurrent("a survival arena can close in when the host wants it", async () => {
  const all = await start(2, { mode: "survival", shrink: true, duration: 5 }, FAST), r0 = all[0].state.zone.r;
  await until(() => all[0].state.zone.r < r0 - 10, 9000, "closing in");
  await until(() => all[0].results.length, 12000, "an end");
  await leave(all);
}, 30000);

it.concurrent("the match ends when only one player is left", async () => {
  const all = await start(3, { mode: "ffa" });
  await all[1].room.leave();
  await sleep(300);
  expect(all[0].state.phase).toBe("playing");
  await all[2].room.leave();
  await until(() => all[0].results.length, 3000, "forfeit");
  expect(all[0].results[0]).toMatchObject({ why: "left", winner: "P0" });
  expect(all[0].results[0].rows).toHaveLength(3);
  await all[0].room.leave();
}, 30000);
