import type { Camera, Scene, WebGLRenderer } from "three";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { useSettings } from "@/stores/settings";
import type { Engine } from "../engine";
import { input } from "./input";
import { session } from "./session";

/** Test hooks: loaded in development or with ?debug in the address bar. The server still validates everything. */
export function expose(gl: WebGLRenderer, scene: Scene, camera: Camera, engine: Engine) {
  (window as unknown as { __dz: unknown }).__dz = { gl, scene, camera, engine, net, session, input, game: useGame, settings: useSettings };
}
