import cors from "cors";
import { Encoder } from "@colyseus/schema";
import { Server, matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { CODE_LENGTH, ARENA_IDS, WAVE_MAP, royaleMaps, MAX_PLAYERS, PROTOCOL, ROOM_NAME, SEAT_HEADER, getWorld, type GameModeId, type RoomInfo } from "@dropzone/shared";
import { BattleRoom } from "./rooms/BattleRoom";

// A city full of loot is bigger than the 8 KB the encoder starts with.
Encoder.BUFFER_SIZE = 256 * 1024;
const port = Number(process.env.PORT) || 2567;

const server = new Server({
  greet: false,
  transport: new WebSocketTransport({ pingInterval: 5000, pingMaxRetries: 3, maxPayload: 8 * 1024 }),
  express: (app) => {
    app.use(cors());
    app.get("/health", (_req, res) => { res.json({ ok: true, version: PROTOCOL, uptime: Math.round(process.uptime()) }); });
    /** Lets the join screen explain a problem before opening a socket. */
    app.get("/rooms/:code", (req, res) => {
      const code = req.params.code.toUpperCase();
      const room = code.length === CODE_LENGTH ? (matchMaker.getLocalRoomById(code) as BattleRoom | undefined) : undefined;
      if (!room) { res.status(404).json({ error: "NOT_FOUND" }); return; }
      const info: RoomInfo = { code, players: room.state.players.size, max: MAX_PLAYERS, started: room.state.phase !== "lobby", mode: room.state.mode as GameModeId, back: room.wayBack(req.get(SEAT_HEADER)) };
      res.json(info);
    });
  },
});
// Building a map holds up every room for a moment, so all of them are built before anyone connects.
for (const [id, size] of royaleMaps()) getWorld(id, size);
for (const id of [...ARENA_IDS, WAVE_MAP, WAVE_MAP]) getWorld(id, "A");
server.define(ROOM_NAME, BattleRoom);
await server.listen(port, "0.0.0.0");
console.log(`DROPZONE server listening on :${port}`);
