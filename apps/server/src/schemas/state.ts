import { schema, t, type SchemaType } from "@colyseus/schema";

/** Everything here is visible to every client in the room. Ammo and inventory are sent privately instead. */
export const PlayerState = schema({
  id: t.string(),
  name: t.string(),
  slot: t.uint8(),
  ready: t.boolean().default(false),
  connected: t.boolean().default(true),
  /** took part in the current match */
  inMatch: t.boolean().default(false),
  alive: t.boolean().default(false),
  x: t.float32().default(0),
  y: t.float32().default(0),
  z: t.float32().default(0),
  yaw: t.float32().default(0),
  pitch: t.float32().default(0),
  hp: t.uint8().default(100),
  armor: t.uint8().default(0),
  weapon: t.string().default("fists"),
  flags: t.uint8().default(0),
  kills: t.uint8().default(0),
}, "PlayerState");
export type PlayerState = SchemaType<typeof PlayerState>;

export const LootState = schema({
  kind: t.string(),
  n: t.uint16(),
  x: t.float32(),
  y: t.float32(),
  z: t.float32(),
}, "LootState");
export type LootState = SchemaType<typeof LootState>;

export const ZoneState = schema({
  x: t.float32().default(0),
  z: t.float32().default(0),
  r: t.float32().default(999),
  nx: t.float32().default(0),
  nz: t.float32().default(0),
  nr: t.float32().default(999),
  stage: t.uint8().default(0),
  shrinking: t.boolean().default(false),
  /** room time (ms) when the current wait or shrink ends */
  until: t.float64().default(0),
}, "ZoneState");

export const RoomState = schema({
  code: t.string(),
  phase: t.string().default("lobby"),
  mode: t.string().default("classic"),
  minPlayers: t.uint8().default(2),
  hostId: t.string().default(""),
  /** ms since the room opened; clients timestamp snapshots with it */
  time: t.float64().default(0),
  /** room time when the match starts or started */
  startAt: t.float64().default(0),
  alive: t.uint8().default(0),
  zone: ZoneState,
  players: t.map(PlayerState),
  loot: t.map(LootState),
}, "RoomState");
export type RoomState = SchemaType<typeof RoomState>;
