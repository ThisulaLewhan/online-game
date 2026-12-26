export const ROOM_NAME = "dropzone";
export const MAX_PLAYERS = 6;
export const CODE_LENGTH = 5;
/** No 0/O/1/I/L: codes get read out loud. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Movement is simulated in fixed steps on both client and server. */
export const STEP_HZ = 60;
export const STEP_DT = 1 / STEP_HZ;
export const TICK_HZ = 30;
export const PATCH_MS = 50;
/** Remote players are drawn this far in the past so there are always two snapshots to blend. */
export const INTERP_DELAY_MS = 110;
export const MAX_REWIND_MS = 450;

export const LOBBY_RECONNECT_S = 20;
export const MATCH_RECONNECT_S = 45;

export const MAX_HP = 100;
export const ARMOR_ABSORB = 0.4;
export const HEAL_AMOUNT = 60;
export const HEAL_MS = 4000;
export const PICKUP_RANGE = 2.8;
export const MAX_MEDKITS = 5;

export const PLAYER_RADIUS = 0.35;
export const STAND_HEIGHT = 1.8;
export const CROUCH_HEIGHT = 1.28;
export const STEP_HEIGHT = 0.45;

export const MAP_SEED = 7741;
export const MAP_SIZE = 600;
export const MAP_HALF = MAP_SIZE / 2;
export const GRID_N = 241;
export const CELL = MAP_SIZE / (GRID_N - 1);
export const WATER_LEVEL = 0;
export const WORLD_RADIUS = 288;

export const DROP_HEIGHT = 170;
export const COUNTDOWN_MS = 4000;

export type GameModeId = "classic" | "blitz";
export interface GameMode {
  id: GameModeId;
  name: string;
  summary: string;
  zoneTime: number;
  lootFill: number;
  startPistol: boolean;
}
export const MODES: Record<GameModeId, GameMode> = {
  classic: {
    id: "classic",
    name: "Classic",
    summary: "Land with nothing. About 9 minutes.",
    zoneTime: 1,
    lootFill: 0.78,
    startPistol: false,
  },
  blitz: {
    id: "blitz",
    name: "Blitz",
    summary: "Land with a pistol, zone moves twice as fast. About 5 minutes.",
    zoneTime: 0.5,
    lootFill: 0.95,
    startPistol: true,
  },
};
