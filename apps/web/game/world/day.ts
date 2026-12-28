import * as THREE from "three";
import { dayAt, SUNRISE, SUNSET, type Daytime } from "@dropzone/shared";
import { HAZE, SUN_DIR, type Theme } from "./themes";

/**
 * Read by every shader that works out its own light. In full daylight they change nothing.
 * `tint` dims what is not lit by the lamps of the scene, `sky` is where the sun really stands (it can be below the horizon,
 * SUN_DIR is whatever throws the shadows), `glow` the light around it.
 */
export const daylight = {
  tint: { value: new THREE.Color(1, 1, 1) }, sky: { value: new THREE.Vector3(...SUN_DIR) }, moon: { value: new THREE.Vector3(0, 1, 0) },
  glow: { value: new THREE.Color(1, 1, 1) }, spark: { value: new THREE.Color(1, 1, 1) }, stars: { value: 0 }, lamps: { value: 0 },
};

const c3 = (r: number, g: number, b: number) => new THREE.Color(r, g, b), mix = THREE.MathUtils.lerp, soft = THREE.MathUtils.smoothstep;
const NIGHT = { haze: c3(0.0026, 0.0042, 0.008), zen: [0.0012, 0.0024, 0.0062], mid: [0.0024, 0.0041, 0.0084], tint: c3(0.02, 0.026, 0.04), sky: c3(0.3, 0.43, 0.75), ground: c3(0.12, 0.15, 0.22), moon: c3(0.5, 0.68, 1) };
/** The night of the lobby: a full moon close to the camera's side, so that everybody can be seen well. */
const CLEAR = { ...NIGHT, haze: c3(0.03, 0.05, 0.085), zen: [0.008, 0.018, 0.045], mid: [0.026, 0.046, 0.085], tint: c3(0.26, 0.36, 0.56), sky: c3(0.42, 0.58, 1), ground: c3(0.16, 0.2, 0.28), moon: c3(0.62, 0.78, 1) };
/** Zombie waves: moonlight behind drifting mist, so that they can be seen coming and dark rooms stay dark. */
const MIST = { ...NIGHT, haze: c3(0.02, 0.034, 0.045), zen: [0.004, 0.01, 0.022], mid: [0.016, 0.03, 0.044], tint: c3(0.17, 0.23, 0.32), sky: c3(0.36, 0.52, 0.8), ground: c3(0.15, 0.18, 0.22), moon: c3(0.58, 0.76, 1) };
const DUSK = { haze: c3(0.62, 0.32, 0.19), mid: [0.42, 0.24, 0.2], sun: c3(1, 0.42, 0.14), tint: c3(0.75, 0.55, 0.45), glow: c3(1.3, 0.72, 0.42) };
const WHITE = c3(1, 1, 1), tmp = new THREE.Color();

export interface Lit {
  /** 1, or more where the picture is not graded afterwards, so night is as dark on a phone as on a computer */
  lift: number;
  /** 1, down to 0 in a room where no lamp burns: next to none of the light of the night gets in there */
  open?: number;
  sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; scene: THREE.Scene; sky: THREE.ShaderMaterial;
}
/** The colour of what lights the scene and how strong it is, for the shafts of light. */
/** What is further off than this, in metres, is lost in the dark at night unless it shines itself. */
const NIGHT_SIGHT = 170;
export const beam = { color: new THREE.Color(), k: 1 };

/** Colours and strengths for a moment of the day, or for plain daylight without one. Cheap enough for every frame. */
export function paintDay(d: Daytime | null, theme: Theme, on: Lit, under: boolean, clear: false | "lobby" | "mist" = false) {
  const dark = clear === "lobby" ? CLEAR : clear ? MIST : NIGHT, k3 = (none: number, mist: number, lobby: number) => (clear === "lobby" ? lobby : clear ? mist : none);
  const { sun, hemi, scene, sky } = on, u = sky.uniforms, night = d?.night ?? 0;
  // How much the low sun colours everything: most just above the horizon, gone well below it.
  const low = d ? soft(0.62 - d.sun, 0, 0.6) * soft(d.sun, -0.4, 0.02) * (d.sun > 0.62 ? 0 : 1) : 0, deep = Math.pow(night, 0.75);
  HAZE.set(theme.haze).lerp(DUSK.haze, low * 0.62).lerp(dark.haze, deep);
  for (const [i, k] of (["x", "y", "z"] as const).entries()) {
    u.uZen.value[k] = mix(mix(theme.zenith[i], theme.zenith[i] * 0.45, low), dark.zen[i], deep);
    u.uMid.value[k] = mix(mix(theme.middle[i], DUSK.mid[i], low * 0.75), dark.mid[i], deep);
  }
  daylight.tint.value.copy(WHITE).lerp(DUSK.tint, low).lerp(dark.tint, deep);
  daylight.glow.value.copy(WHITE).lerp(DUSK.glow, low).multiplyScalar(d ? soft(d.sun, -0.55, 0.05) : 1);
  daylight.stars.value = soft(night, 0.55, 1); daylight.lamps.value = d?.lamps ?? 0;
  const moonlit = !!d && d.moonlight > 0;
  if (moonlit) { sun.color.copy(dark.moon); sun.intensity = k3(0.2, 1.9, 4.2) * on.lift * d.moonlight; } else { sun.color.set(theme.sunColor).lerp(DUSK.sun, low * 0.8); sun.intensity = theme.sunPower * (d?.sunlight ?? 1); }
  beam.color.copy(sun.color); beam.k = moonlit ? 0.12 * d.moonlight : d?.sunlight ?? 1;
  daylight.spark.value.copy(moonlit ? dark.moon : tmp.copy(WHITE).lerp(DUSK.glow, low)).multiplyScalar(moonlit ? 0.16 * d.moonlight : d?.sunlight ?? 1);
  if (under) sun.intensity *= 0.45;
  hemi.color.set(theme.skyLight).lerp(dark.sky, deep); hemi.groundColor.set(theme.groundLight).lerp(dark.ground, deep);
  hemi.intensity = theme.fill * mix(1, k3(0.085, 0.85, 0.8) * on.lift, deep); scene.environmentIntensity = 0.8 * mix(1, k3(0.018, 0.2, 0.22), deep);
  if (deep && on.open !== undefined) { const k = mix(1, 0.22 + 0.78 * on.open, deep); hemi.intensity *= k; scene.environmentIntensity *= k; }
  if (!under) (scene.fog as THREE.FogExp2).density = mix(theme.fog, k3(1.7 / NIGHT_SIGHT, 0.014, 0.011), deep);
}

/** Turns the light. Called only when the shadows are drawn anew, so light and shadow always agree. */
export function aimDay(d: Daytime | null, theme: Theme) {
  const [x, y, z] = theme.sun, flat = Math.hypot(x, z), az = Math.atan2(z, x), up = Math.atan2(y, flat), { sky, moon } = daylight;
  const at = (v: THREE.Vector3, a: number, e: number) => v.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
  if (!d) { SUN_DIR.set(x, y, z).normalize(); sky.value.copy(SUN_DIR); return; }
  // It goes down on one side of the island and comes up on the other.
  const mid = (SUNSET + SUNRISE) / 2, way = d.t < mid ? az + d.t * 1.5 : az + Math.PI - 0.5 + (d.t - SUNRISE) * 1.5, high = d.sun * up;
  at(sky.value, way, high);
  at(moon.value, az + 2.1 + (d.t - SUNSET) * 2, 0.62 + 0.25 * Math.sin(((d.t - SUNSET) / (SUNRISE - SUNSET)) * Math.PI));
  // Shadows of a sun on the horizon would be endless. By then it gives hardly any light.
  if (d.moonlight > 0) SUN_DIR.copy(moon.value); else at(SUN_DIR, way, Math.max(high, 0.13));
}

/** The hour the lobby shows while zombies are switched on. */
export const HAUNTED: Daytime = { ...dayAt(0.47), lamps: 1 };
/** The light of that lobby falls on the faces, over the shoulder of the camera. The moon itself stands behind the players. `yaw` is where they look. */
export function aimHaunt(yaw: number) {
  const at = (v: THREE.Vector3, a: number, e: number) => v.set(-Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  at(SUN_DIR, yaw + 0.5, 0.55); at(daylight.moon.value, yaw + Math.PI + 0.3, 0.3); daylight.sky.value.set(0, -1, 0);
}
