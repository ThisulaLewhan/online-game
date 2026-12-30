export const ROOM_NAME = "dropzone";
/** People in one room. Bots come on top of that in a royale; see `maxBots`. */
export const MAX_PLAYERS = 10;
export const CODE_LENGTH = 5;
/** No 0/O/1/I/L: codes get read out loud. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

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
/** Whoever leaves a running match can come back until it ends. In a royale only during its first minutes; until then their character stays where it is. */
export const REJOIN_MS = 5 * 60000;
/** A match without opponents, or without anybody, waits this long for somebody to return. */
export const ALONE_MS = 2 * 60000;
/** An empty room stays open this long, so that whoever left finds the same lobby again. */
export const ROOM_KEEP_MS = 15 * 60000;

/** Bumped whenever client and server must be deployed together. */
export const PROTOCOL = 25;

export const MAX_HP = 250;
/**
 * Falls, crashes, the zone, water and explosions were weighed against 150 health. They grow with it and cost the same share as
 * ever; only guns and fists need more hits.
 */
export const HARM = MAX_HP / 150;
/** Health and damage as players read them: full health is shown as 100, and anyone alive has at least 1. */
export const shown = (hp: number) => (hp > 0 ? Math.max(1, Math.round((hp / MAX_HP) * 100)) : 0);
/** Share of a body hit a vest takes, and of a head hit a helmet takes, until it is used up. */
export const ARMOR_ABSORB = 0.4;
export const HELMET_ABSORB = 0.45;
export const HEAL_AMOUNT = 150;
export const HEAL_MS = 4000;
export const PICKUP_RANGE = 2.8;
/** Useful things this close are picked up without asking. */
export const AUTO_RANGE = 1.9;
export const MAX_MEDKITS = 4;

export const PLAYER_RADIUS = 0.35;
export const STAND_HEIGHT = 1.8;
export const CROUCH_HEIGHT = 1.28;
export const PRONE_HEIGHT = 0.7;
export const STEP_HEIGHT = 0.45;

/** Ground of each map size: metres from edge to edge, and height samples along it. */
export const GRID = { S: { span: 600, n: 241 }, L: { span: 1600, n: 501 }, XL: { span: 3200, n: 1001 }, A: { span: 320, n: 161 } } as const;
export const WATER_LEVEL = 0;
/** A swimmer's feet hang this far below the surface. Shallower water is waded through. */
export const SWIM_FLOAT = 1.45;
export const SWIM_DEPTH = 1.25;
/** Seconds without air before drowning starts, and what it then costs per second. */
export const BREATH_S = 20;
export const DROWN_DPS = 14 * HARM;
/** Royale modes: share of the first wait that passes before the next safe zone is shown. */
export const ZONE_REVEAL = 0.5;

export const COUNTDOWN_MS = 4000;
/** Time to choose weapons before a match that lets players do so. Once everybody is ready, only the last seconds are left. */
export const LOADOUT_MS = 20000;
export const READY_MS = 3000;

export const SPAWN_SAFE_MS = 2500;
/** Characters to choose from, each as a man and as a woman. They differ in clothes, skin and hair and in nothing else. */
export const LOOKS = 10;
export const goodLook = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < LOOKS;

/** Hold the zone: size of the spot, and how many points it gives before the next spot opens. */
export const HOLD_RADIUS = 8;
export const HOLD_WORTH = 25;
/** How often an arena's loot spots are filled again, and how long dropped guns lie around. */
export const RESTOCK_MS = 30000;
export const DROPPED_MS = 25000;
/** Snipers only: bullets somebody has for the Kar98k at most, loaded ones included, and what the one AWM of the match comes with. */
export const SNIPER_ROUNDS = 30;
export const AWM_ROUNDS = 20;
/** The bullets of the fallen lie around longer there, since the one who earned them is far away. */
export const SNIPER_DROPPED_MS = 60000;
/** How long a player may keep the host from starting while their browser builds the map. */
export const LOAD_GRACE_MS = 20000;
/** Backstop for matches without a timer. */
export const LONGEST_MATCH_MS = 60 * 60000;

/** A royale with teams: a knocked player crawls with this much left, losing it by the second, until a team mate helps. */
export const DOWN_HP = 100;
export const BLEED_PER_S = 3.5;
export const REVIVE_MS = 5000;
export const REVIVE_HP = 75;
export const REVIVE_RANGE = 2.2;

export const DOOR_HP = 110;
export const DOOR_RANGE = 2.6;

export const MAX_FRAGS = 3;
export const MAX_STONES = 5;
export const MAX_SMOKES = 3;
export const MAX_CANS = 1;
export const CAN_HP = 45;
/** Share of a tank that one fuel can fills, and how long pouring takes. */
export const CAN_FUEL = 45;
export const REFUEL_MS = 3000;
export const RIDE_RANGE = 3.4;
