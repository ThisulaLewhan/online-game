import cors from "cors";
import { Server, matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { CODE_LENGTH, MAX_PLAYERS, ROOM_NAME, type RoomInfo } from "@dropzone/shared";
import { BattleRoom } from "./rooms/BattleRoom";

const port = Number(process.env.PORT) || 2567;

const server = new Server({
  greet: false,
  transport: new WebSocketTransport({ pingInterval: 5000, pingMaxRetries: 3, maxPayload: 8 * 1024 }),
  express: (app) => {
    app.use(cors());
    app.get("/health", (_req, res) => { res.json({ ok: true, uptime: Math.round(process.uptime()) }); });
    /** Lets the join screen explain a problem before opening a socket. */
    app.get("/rooms/:code", (req, res) => {
      const code = req.params.code.toUpperCase();
      const room = code.length === CODE_LENGTH ? (matchMaker.getLocalRoomById(code) as BattleRoom | undefined) : undefined;
      if (!room) { res.status(404).json({ error: "NOT_FOUND" }); return; }
      const info: RoomInfo = { code, players: room.state.players.size, max: MAX_PLAYERS, started: room.state.phase !== "lobby" };
      res.json(info);
    });
  },
});
server.define(ROOM_NAME, BattleRoom);
await server.listen(port, "0.0.0.0");
console.log(`DROPZONE server listening on :${port}`);
