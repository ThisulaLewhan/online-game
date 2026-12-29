import type { ChildProcess } from "node:child_process";
import { Client } from "@colyseus/sdk";
import { afterAll, beforeAll, expect, it } from "vitest";
import { canUseDoor, DOOR, LEAVE_MOVED, ROOM_NAME, SEAT_HEADER, shotOrigin } from "@dropzone/shared";
import { Bot, poll, sleep, startServer, until } from "./harness";

const URL_ = "http://localhost:2621";
let srv: ChildProcess;
// A royale takes people back for 12 seconds here, and a match without opponents waits 4.8.
beforeAll(async () => { srv = await startServer(2621, { DROPZONE_TEST: "1", DROPZONE_WAIT_SCALE: "0.04" }); }, 20000);
afterAll(() => void srv.kill());

const seat = (n: string) => `seat-of-player-${n}-`.padEnd(24, "x");
/** A player with a seat, as the page makes one. */
async function enter(n: string, code: string | null, o: object = {}) {
  const b = new Bot(URL_, n), who = { nickname: n, seat: seat(n), ...o }, c = new Client(URL_);
  (b as any).bind(await (code ? c.joinById(code, who) : c.create(ROOM_NAME, who)));
  await until(() => b.me); b.loaded();
  return b;
}
const info = async (code: string, n?: string): Promise<any> => (await fetch(`${URL_}/rooms/${code}`, { headers: n ? { [SEAT_HEADER]: seat(n) } : {} })).json();
async function match(names: string[], o: object) {
  const host = await enter(names[0], null, o), rest = await Promise.all(names.slice(1).map((n) => enter(n, host.state.code)));
  for (const b of rest) b.room.send("ready", true);
  await until(() => host.others.length === rest.length && host.others.every((p) => p.ready && p.loaded) && host.me.loaded);
  host.room.send("start"); await until(() => host.state.phase === "playing", 30000, "playing");
  return [host, ...rest];
}
it("lets a browser on another site ask about its seat", async () => {
  const r = await fetch(`${URL_}/rooms/ABCDE`, { method: "OPTIONS", headers: { Origin: "https://example.com", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": SEAT_HEADER } });
  expect(r.headers.get("access-control-allow-headers")!.toLowerCase().split(/, */)).toContain(SEAT_HEADER);
});
const leave = (all: Bot[]) => Promise.all(all.map((b) => b.room.leave().catch(() => {})));

it.concurrent("takes a player who left back into the match with their score, as often as they like", async () => {
  const [a, b] = await match(["A1", "B1"], { mode: "survival" }), code = a.state.code;
  b.test({ state: { kills: 4, score: 4 } }); await until(() => a.others[0].score === 4);
  await b.room.leave(); await until(() => a.others[0]?.connected === false && !a.others[0].alive, 3000, "gone, but still listed");
  expect(a.state.phase).toBe("playing"); expect(await info(code, "B1")).toMatchObject({ started: true, back: 0, mode: "survival" }); expect((await info(code)).back).toBeNull();
  // somebody new waits in the lobby of the running match
  const x1 = await enter("X1", code); expect(x1.me).toMatchObject({ inMatch: false, alive: false }); expect(a.state.phase).toBe("playing"); await x1.room.leave(); await until(() => a.state.players.size === 2, 3000);
  await until(() => a.notices.some((n) => /come back/.test(n)));
  const again = await enter("B1", code);
  await until(() => a.others.length === 1 && a.others[0].connected && a.others[0].alive, 3000, "back in the arena");
  expect(again.me).toMatchObject({ score: 4, kills: 4, name: "B1", deaths: 1, inMatch: true }); expect(again.me.id).toBe(again.room.sessionId);
  await until(() => again.ack && again.inv?.slots[0], 3000, "has weapons and moves"); const x = again.me.x, z = again.me.z;
  for (let i = 0; i < 25; i++) { again.input(1, 0); await sleep(33); } await until(() => Math.hypot(again.me.x - x, again.me.z - z) > 0.3, 2000, "walks");
  // Nobody comes back: after a while the match is over, with everyone in the result.
  await again.room.leave(); await until(() => a.results.length, 9000, "over"); expect(a.results[0]).toMatchObject({ why: "left", winner: "A1" }); expect(a.results[0].rows).toHaveLength(2);
  expect(a.results[0].rows.find((r) => r.name === "B1")!.score).toBe(4);
  await until(() => a.state.players.size === 1, 2000, "seat free"); const late = await enter("B1", code); expect(late.me.inMatch).toBe(false); await until(() => a.state.phase === "lobby", 8000, "lobby again"); await late.room.leave();
  await leave([a]);
}, 40000);

it.concurrent("lets a page that was closed or lost take over the same player at once, in their team", async () => {
  const [a, b, c] = await match(["A2", "B2", "C2"], { mode: "tdm" }), code = a.state.code, team = b.me.team, id = b.room.sessionId;
  // still connected as far as the server knows
  const again = await enter("B2", code); await until(() => b.left !== null, 3000); expect(b.left).toBe(LEAVE_MOVED);
  expect(again.me.team).toBe(team); await until(() => !a.state.players.has(id) && a.state.players.size === 3, 3000, "one of them"); expect(again.me.alive).toBe(true);
  // dropped, and back over a new connection while the old one is still waited for
  again.room.reconnection.enabled = false; (again.room.connection as any).transport.ws.close(); await until(() => a.others.some((p) => !p.connected), 4000, "drop seen");
  const third = await enter("B2", code); await until(() => a.others.every((p) => p.connected), 3000); await sleep(300); expect(a.state.players.size).toBe(3); expect(third.me).toMatchObject({ team, connected: true, alive: true });
  // the host leaves and returns
  await a.room.leave(); await until(() => c.state.hostId !== a.room.sessionId, 3000); const host = await enter("A2", code); await until(() => c.state.players.get(host.room.sessionId)?.alive, 3000); expect(c.state.players.size).toBe(3);
  await leave([host, third, c]);
  // everybody is gone: the match is kept for a moment and somebody can still return
  await sleep(1500); const last = await enter("C2", code); expect(last.state.phase).toBe("playing"); await last.room.leave();
  // The match ends without anybody in it, and the room is still there with its lobby.
  await poll(async () => (await info(code)).started === false, 9000, "match over"); const home = await enter("A2", code); expect(home.state.phase).toBe("lobby"); expect(home.state.hostId).toBe(home.room.sessionId); expect(home.state.players.size).toBe(1);
  await home.room.leave(); await poll(async () => (await fetch(`${URL_}/rooms/${code}`)).status === 404, 45000, "closed at last");
}, 90000);

it.concurrent("keeps the character of a royale player in place for the first minutes, then it is over for them", async () => {
  const [a, b, c] = await match(["A3", "B3", "C3"], { mode: "classic", size: "S", map: "desert", squad: 1 }), code = a.state.code;
  b.test({ at: [0, b.world.groundAt(0, 0, 99), 0], inv: { medkits: 3 } }); await until(() => b.ack?.m === 0);
  await b.room.leave(); await sleep(500); const body = a.others.find((p) => p.name === "B3"); expect(body).toMatchObject({ alive: true, connected: false }); expect(a.state.alive).toBe(3);
  const left = (await info(code, "B3")).back; expect(left).toBeGreaterThan(1000); expect(left).toBeLessThan(12000);
  const again = await enter("B3", code); await until(() => again.inv, 3000); expect(again.inv!.medkits).toBe(3); expect(Math.hypot(again.me.x, again.me.z)).toBeLessThan(3); expect(again.me.alive).toBe(true);
  await again.room.leave(); await until(() => a.state.alive === 2, 15000, "time is up"); expect(a.state.players.size).toBe(2); expect(a.state.phase).toBe("playing");
  expect((await info(code, "B3")).back).toBeNull(); const b3 = await enter("B3", code); expect(b3.me.inMatch).toBe(false); expect(a.state.alive).toBe(2);
  // from now on leaving counts at once
  await c.room.leave(); await until(() => a.results.length, 3000, "winner"); expect(a.results[0].winner).toBe("A3"); await leave([a, b3]);
}, 60000);

it.concurrent("breaks an open door with shots, a loose one too", async () => {
  // the small island has one door whose open leaf gives way to people
  const [a] = await match(["A4"], { mode: "classic", size: "S", map: "island", squad: 1 }), w = a.world;
  for (const solid of [true, false]) {
    let done = false;
    for (const [i, d] of w.map.doors.entries()) {
      if (w.leafSolid(i) !== solid || done) continue;
      const l = w.boxes.find((b) => b.leaf === i)!, nx = Math.sin(d.yaw), nz = Math.cos(d.yaw);
      w.setDoor(i, DOOR.OPEN);
      // somewhere near the doorway with a free line to the middle of the leaf
      const spots = [1, -1].flatMap((way) => [0.9, 1.4, 2].flatMap((r) => [0, 0.6, -0.6].map((s) => [d.x + nx * way * r + nz * s, d.y, d.z + nz * way * r - nx * s] as [number, number, number])));
      const at = spots.find(([x, y, z]) => {
        w.setDoor(i, DOOR.SHUT); const reach = canUseDoor(w, { x, y, z, stance: 0 }, i); w.setDoor(i, DOOR.OPEN);
        if (!reach || !w.clear(x, z, 0.35, y + 0.5, y + 1.6)) return false;
        const o = shotOrigin({ x, y, z, stance: 0 }, Math.atan2(-(l.x - x), -(l.z - z))), v = [l.x - o[0], l.y - o[1], l.z - o[2]], n = Math.hypot(...v);
        w.raycast(o[0], o[1], o[2], v[0] / n, v[1] / n, v[2] / n, n + 0.5); return w.hitDoor() === i && n > 0.3;
      });
      w.setDoor(i, DOOR.SHUT); if (!at) continue;
      a.test({ at, inv: { slots: [{ w: "sniper", mag: 5 }, null], active: 0 } }); await sleep(200);
      a.use("door", i); await sleep(300); if (a.state.doors.get(String(i)) !== DOOR.OPEN) continue;
      a.test({ at }); await sleep(200);
      for (let k = 0; k < 4 && a.state.doors.get(String(i)) !== DOOR.GONE; k++) { a.shootAt(l.x, l.y, l.z); await sleep(1700); }
      expect(a.state.doors.get(String(i)), `door ${i}, ${solid ? "solid" : "loose"}`).toBe(DOOR.GONE); done = true;
    }
    expect(done, solid ? "solid" : "loose").toBe(true);
  }
  await leave([a]);
}, 90000);

it.concurrent("lets players step out into the lobby and back into the match, and starts over when everybody is out", async () => {
  const [a, b] = await match(["A5", "B5"], { mode: "survival" }), code = a.state.code;
  b.room.send("out"); await until(() => b.me.out && !b.me.alive, 3000, "out"); expect(b.me).toMatchObject({ connected: true, inMatch: true }); expect(a.state.phase).toBe("playing");
  b.room.send("endMatch"); await sleep(200); expect(a.state.phase).toBe("playing");
  b.room.send("in"); await until(() => !b.me.out && b.me.alive, 3000, "in again");
  a.room.send("out"); await until(() => a.me.out, 3000); a.room.send("endMatch"); await sleep(200); expect(a.state.phase).toBe("playing");
  b.room.send("out"); await until(() => b.me.out, 3000); expect(a.state.hostId).toBe(a.room.sessionId);
  a.room.send("endMatch"); await until(() => a.state.phase === "lobby", 3000, "lobby"); expect(a.state.code).toBe(code); expect(a.results).toHaveLength(0);
  for (const p of a.state.players.values()) expect(p).toMatchObject({ inMatch: false, out: false, ready: false });
  // the same room plays again
  b.room.send("ready", true); await until(() => a.others[0].ready); a.room.send("start"); await until(() => a.state.phase === "playing", 20000, "second match"); expect(a.me.inMatch && b.me.inMatch).toBe(true);
  await leave([a, b]);
}, 60000);

it.concurrent("keeps zombie waves for somebody who left them alone", async () => {
  const [a] = await match(["A6"], { mode: "waves" });
  a.room.send("out"); await until(() => a.me.out && !a.me.alive, 3000); await sleep(800); expect(a.state.phase).toBe("playing");
  a.room.send("in"); await until(() => a.me.alive && !a.me.out, 3000); expect(a.state.alive).toBe(1);
  a.room.send("out"); await until(() => a.state.phase === "lobby", 9000, "nobody came back"); await leave([a]);
}, 60000);

it.concurrent("lets whoever went back to the lobby change their character while the match goes on, but nobody inside it", async () => {
  const [a, b] = await match(["A8", "B8"], { mode: "survival" }), seen = () => a.state.players.get(b.room.sessionId);
  b.room.send("woman", true); b.room.send("look", 7); await sleep(300); expect(seen()).toMatchObject({ woman: false }); expect(seen().look).not.toBe(7);
  b.room.send("out"); await until(() => seen().out, 3000, "in the lobby");
  b.room.send("woman", true); b.room.send("look", 7); await until(() => seen().woman && seen().look === 7, 2000, "changed"); expect(a.state.phase).toBe("playing");
  b.room.send("in"); await until(() => !seen().out && seen().alive, 3000, "back in the match"); expect(seen()).toMatchObject({ woman: true, look: 7 });
  await leave([a, b]);
}, 40000);
