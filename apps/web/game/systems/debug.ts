import * as THREE from "three";
import { GUNS, isWeapon, layoutOf, type MapId, type MapSize } from "@dropzone/shared";
import { mapImage } from "@/components/hud/mapImage";
import type { Camera, Scene, WebGLRenderer } from "three";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { useSettings } from "@/stores/settings";
import type { Engine } from "../engine";
import { Soldier } from "../characters/soldier";
import { ZombieView } from "../characters/zombies";
import { guns, itemGeo } from "../weapons/models";
import { input } from "./input";
import { clearStage, themeOf } from "../world/themes";
import { session } from "./session";

/** Test hooks: loaded in development or with ?debug in the address bar. The server still validates everything. */
export function expose(gl: WebGLRenderer, scene: Scene, camera: Camera, engine: Engine) {
  (window as unknown as { __dz: unknown }).__dz = { mapImage, reach: (id: MapId, size: MapSize) => layoutOf(id, size).radius, gl, scene, camera, engine, net, session, input, item: (k: string) => (isWeapon(k) ? guns()[k].geo : itemGeo(k)), three: THREE, Soldier, ZombieView, get theme() { const t = themeOf(session.world.map); return { ...t, stage: clearStage(session.world, t.stage) }; }, guns: GUNS, game: useGame, settings: useSettings };
}
