import * as THREE from "three";
import { session } from "../systems/session";
import { daylight } from "./day";
import type { Lamp } from "@dropzone/shared";
import { Geo } from "./geo";
import { WARM, beacon, type Lamps } from "./lamps";

// Light in a cone falls off gently and never blinds whoever carries it. No other lamp in the game uses this function.
THREE.ShaderChunk.lights_pars_begin = THREE.ShaderChunk.lights_pars_begin.replace("float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );", "float distanceFalloff = 1.0 / ( 1.0 + pow( lightDistance * 0.11, decayExponent ) );");

/** A light somebody carries or drives: where it is and where it points. */
export interface Beam { x: number; y: number; z: number; dx: number; dy: number; dz: number; own: boolean; car: boolean }
/** A light that is meant to be found: a flare in the sky, or the crate of the night. `power` and `reach` are for the ground around it, `size` for how large it looks. */
export interface Beacon { x: number; y: number; z: number; tone: THREE.Color; size: number; power: number; reach: number }

const MAX_GLOW = 48, COLD = new THREE.Color(0.86, 0.93, 1);
const v = new THREE.Vector3();
/** Lamps in rooms that are drawn as things, the closest ones to the camera. */
const place = new THREE.Matrix4();
const SHADES = 28, SHADE_FAR = 42;
/** A shade on a cord. The bulb is the part that glows: its colour is far beyond white. */
function shade() {
  const g = new Geo(), b = new THREE.BufferGeometry(), take = (f: { a: Float32Array; n: number }) => f.a.slice(0, f.n);
  g.cyl(0.008, 0.008, 0.2, "#1b1b19", 0, 0.18, 0, 0, 0, 0, 5); g.cyl(0.035, 0.17, 0.09, "#39443b", 0, 0.05, 0, 0, 0, 0, 12); g.cyl(0.03, 0.045, 0.07, "#ffffff", 0, -0.01, 0, 0, 0, 0, 8);
  b.setAttribute("position", new THREE.BufferAttribute(take(g.pos), 3)); b.setAttribute("normal", new THREE.BufferAttribute(take(g.nor), 3)); b.setAttribute("color", new THREE.BufferAttribute(take(g.col), 3));
  return b;
}

/** `size` in metres, never smaller than two pixels so a light is seen from as far on every screen. */
export const glowMaterial = (fixed: boolean, least = fixed ? "2.5" : "uH*0.014") => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uH: { value: 800 }, uLamps: daylight.lamps, uFog: { value: 0.0021 } },
  vertexShader: `attribute vec4 aGlow; uniform float uH, uLamps, uFog; varying vec3 vC;
    void main(){ vec4 p = modelViewMatrix*vec4(position, 1.0); gl_Position = projectionMatrix*p; float d = max(-p.z, 0.3), px = aGlow.w*projectionMatrix[1][1]*uH*0.5/d;
      float on = ${fixed ? "smoothstep(aGlow.x*0.9, aGlow.x*0.9+0.1, uLamps)" : "1.0"};
      gl_PointSize = on > 0.0 ? clamp(px, ${least}, 260.0) : 0.0; if (on <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vC = ${fixed ? `vec3(${WARM.toArray().map((n) => n.toFixed(3)).join()})*aGlow.y` : "aGlow.xyz"}*on*exp(-pow(d*uFog*${fixed ? "0.7" : "0.3"}, 2.0))${fixed ? "*min(1.0, 0.35+px/2.5)" : ""}; }`,
  fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord-0.5)*2.0; float a = pow(max(0.0, 1.0-r), 2.8)*0.6 + smoothstep(0.2, 0.05, r)*1.6; gl_FragColor = vec4(vC*a, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
});

/**
 * The lights of the night. Their number never changes while a map is up, because every material is compiled for it:
 * unused ones shine with no strength.
 */
export class NightLights {
  readonly group = new THREE.Group();
  private spots: THREE.SpotLight[] = []; private bulbs: { light: THREE.PointLight; lamp: Lamp | null; k: number }[] = [];
  private lamps: Lamps | null = null; private house: THREE.Points | null = null;
  private pos = new Float32Array(MAX_GLOW * 3); private col = new Float32Array(MAX_GLOW * 4); private glow: THREE.Points;
  private look = 0;
  private shades: THREE.InstancedMesh; private bright = new THREE.InstancedBufferAttribute(new Float32Array(SHADES), 1); private hung = 0;
  constructor(few: boolean) {
    for (let i = 0; i < (few ? 1 : 2); i++) { const l = new THREE.SpotLight(COLD, 0, 75, 0.5, 0.85, 2); this.spots.push(l); this.group.add(l, l.target); }
    for (let i = 0; i < (few ? 1 : 3); i++) { const light = new THREE.PointLight(WARM, 0, 11, 2); this.bulbs.push({ light, lamp: null, k: 0 }); this.group.add(light); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("aGlow", new THREE.BufferAttribute(this.col, 4)); g.setDrawRange(0, 0);
    this.glow = new THREE.Points(g, glowMaterial(false)); this.glow.frustumCulled = false; this.glow.renderOrder = 9;
    const sg = shade(), sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
    sg.setAttribute("aOn", this.bright);
    sm.onBeforeCompile = (s) => {
      s.uniforms.uWarm = { value: WARM };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aOn; varying float vOn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOn = aOn*step(0.98, color.g);");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uWarm; varying float vOn;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uWarm*vOn*3.0; if (vOn < 0.0) diffuseColor.rgb *= 0.12;");
    };
    sm.customProgramCacheKey = () => "shade";
    this.shades = new THREE.InstancedMesh(sg, sm, SHADES); this.shades.count = 0; this.shades.frustumCulled = false;
    this.group.add(this.glow, this.shades); this.group.visible = false;
  }

  /** Puts out the light of a lamp for good, or back on. */
  set(i: number, broken: boolean) {
    const a = this.house?.geometry.attributes.aGlow as THREE.BufferAttribute | undefined, l = this.lamps?.list[i];
    if (!a || !l) return;
    a.setY(i, broken ? 0 : l.street ? 2.4 : 1.1); a.needsUpdate = true; this.look = this.hung = 0;
  }
  /** The lamps of the map that is up now, or none for maps without a night. */
  use(lamps: Lamps | null, fog: number) {
    if (this.house) { this.group.remove(this.house); this.house.geometry.dispose(); (this.house.material as THREE.Material).dispose(); this.house = null; }
    this.lamps = lamps; this.group.visible = !!lamps; beacon.at.value.w = 0;
    for (const b of this.bulbs) { b.lamp = null; b.k = b.light.intensity = 0; }
    if (!lamps) return;
    const n = lamps.list.length, p = new Float32Array(n * 3), c = new Float32Array(n * 4), g = new THREE.BufferGeometry();
    lamps.list.forEach((l, i) => { p.set([l.x, l.y - 0.04, l.z], i * 3); c.set([l.at, l.street ? 2.4 : 1.1, 0, l.street ? 2.9 : 1.1], i * 4); });
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("aGlow", new THREE.BufferAttribute(c, 4));
    this.house = new THREE.Points(g, glowMaterial(true)); this.house.frustumCulled = false; this.house.renderOrder = 9;
    (this.house.material as THREE.ShaderMaterial).uniforms.uFog.value = (this.glow.material as THREE.ShaderMaterial).uniforms.uFog.value = fog;
    this.group.add(this.house);
  }

  private bursts: { x: number; y: number; z: number; size: number; left: number; ms: number }[] = [];
  /** Fire that is seen across the whole map at night: a shot, or something blowing up. By day it does nothing. */
  flash(x: number, y: number, z: number, size: number, ms: number) { if (!this.lamps || daylight.lamps.value <= 0) return; if (this.bursts.length >= 24) this.bursts.shift(); this.bursts.push({ x, y, z, size, left: ms, ms }); }

  /** `people` are the visible ones, the own player first: lamps near them light them up. */
  update(dt: number, beams: Beam[], people: { x: number; y: number; z: number }[], cam: THREE.Vector3, height: number, beacons: Beacon[] = []) {
    if (!this.lamps) return;
    const lamps = daylight.lamps.value;
    if (this.house) { this.house.visible = lamps > 0; (this.house.material as THREE.ShaderMaterial).uniforms.uH.value = height; }
    (this.glow.material as THREE.ShaderMaterial).uniforms.uH.value = height;
    const dark = THREE.MathUtils.smoothstep(1 - daylight.tint.value.g, 0.1, 0.8);
    let n = 0, guide: Beacon | null = null, most = 0;
    for (const b of beacons) {
      const d = v.set(cam.x - b.x, cam.y - b.y, cam.z - b.z).length() || 1, near = b.power / (b.reach + d), k = 0.35 + 0.65 * dark;
      if (d < b.reach + 260 && near > most) { most = near; guide = b; }
      if (n < MAX_GLOW) { this.pos.set([b.x, b.y, b.z], n * 3); this.col.set([b.tone.r * k * 2.4, b.tone.g * k * 2.4, b.tone.b * k * 2.4, Math.max(b.size, Math.min(d, 900) * 0.075)], n * 4); n++; }
    }
    // The strongest of them borrows one of the bulbs, so the number of lights stays the same. It gives it back dark.
    const guest = this.bulbs[this.bulbs.length - 1], free = guide ? this.bulbs.slice(0, -1) : this.bulbs;
    if (guide) {
      const l = guest.light; guest.lamp = null; guest.k = 0;
      l.position.set(guide.x, guide.y, guide.z); l.color.copy(guide.tone); l.distance = guide.reach; l.decay = 1; l.intensity = guide.power * dark;
      beacon.at.value.set(guide.x, guide.y, guide.z, guide.power * dark * 0.32); beacon.tone.value.copy(guide.tone); beacon.reach.value = guide.reach;
    } else if (this.lent) { guest.light.color.copy(WARM); guest.light.distance = 11; guest.light.decay = 2; }
    if (!guide) beacon.at.value.w = 0;
    this.lent = !!guide;
    const far = (b: Beam) => (b.own ? -1 : Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z));
    // The own light first, then the closest others. The two lights of a car share one.
    beams.sort((a, b) => far(a) - far(b));
    const real: Beam[] = [];
    for (const b of beams) if (real.length < this.spots.length && far(b) < 90 && !real.some((r) => r.car && b.car && Math.hypot(r.x - b.x, r.z - b.z) < 1.6)) real.push(b);
    this.spots.forEach((l, i) => {
      const b = real[i];
      if (!b) { l.intensity = 0; return; }
      l.position.set(b.x, b.y, b.z); l.target.position.set(b.x + b.dx * 10, b.y + b.dy * 10, b.z + b.dz * 10); l.target.updateMatrixWorld();
      l.angle = b.car ? 0.62 : 0.5; l.distance = b.car ? 110 : 75; l.intensity = (b.car ? 13 : 8) * (0.12 + 0.88 * dark) * (b.own ? 1 : THREE.MathUtils.smoothstep(90 - far(b), 0, 25));
    });
    for (const b of beams) {
      if (b.own && !b.car) continue;
      const d = v.set(cam.x - b.x, cam.y - b.y, cam.z - b.z).length() || 1, facing = Math.max(0, (v.x * b.dx + v.y * b.dy + v.z * b.dz) / d), away = THREE.MathUtils.smoothstep(d, 12, 40), k = 0.3 + 0.5 * away + 1.1 * facing ** 6;
      // From further off a lamp is seen from every side, not only by those it points at.
      const pull = b.car ? 0 : (0.4 * away) / d;
      if (n < MAX_GLOW) { this.pos.set([b.x + b.dx * 0.06 + v.x * pull, b.y + v.y * pull, b.z + b.dz * 0.06 + v.z * pull], n * 3); this.col.set([0.86 * k, 0.93 * k, k, Math.max((b.car ? 0.8 : 0.45) + facing ** 6 * 0.9, Math.min(d, 600) * (0.022 + 0.014 * facing))], n * 4); n++; }
    }
    this.bursts = this.bursts.filter((b) => {
      const k = (b.left / b.ms) * dark, d = v.set(cam.x - b.x, cam.y - b.y, cam.z - b.z).length() || 1, pull = 0.3 / d;
      if (n < MAX_GLOW) { this.pos.set([b.x + v.x * pull, b.y + v.y * pull, b.z + v.z * pull], n * 3); this.col.set([2.6 * k, 1.7 * k, 0.75 * k, Math.max(b.size, Math.min(d, 700) * 0.055)], n * 4); n++; }
      return (b.left -= dt * 1000) > 0;
    });
    const g = this.glow.geometry; g.setDrawRange(0, n); if (n) g.attributes.position.needsUpdate = g.attributes.aGlow.needsUpdate = true;

    if ((this.hung -= dt) <= 0) {
      this.hung = 0.25;
      const { list, out } = this.lamps, by: [number, number][] = [];
      for (let i = 0; i < list.length; i++) { const l = list[i]; if (l.street) continue; const d = Math.abs(l.x - cam.x) + Math.abs(l.z - cam.z) + Math.abs(l.y - cam.y); if (d < SHADE_FAR) by.push([d, i]); }
      if (by.length > SHADES) by.sort((a, b) => a[0] - b[0]).length = SHADES;
      by.forEach(([, i], k) => { const l = list[i]; this.shades.setMatrixAt(k, place.makeTranslation(l.x, l.y, l.z)); this.bright.setX(k, out.has(i) ? -1 : THREE.MathUtils.smoothstep(lamps, l.at * 0.9, l.at * 0.9 + 0.1)); });
      this.shades.count = by.length; this.shades.instanceMatrix.needsUpdate = this.bright.needsUpdate = true;
    }

    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.15;
      const want: Lamp[] = [];
      if (lamps > 0) for (const p of people) {
        if (want.length >= free.length) break;
        let best: Lamp | null = null, near = 13;
        for (const l of this.lamps.near(p.x, p.z)) {
          const x = l.x - p.x, y = l.y - p.y - 1, z = l.z - p.z, d = Math.hypot(x, y, z);
          if (d < (l.street ? near : Math.min(near, 9.5)) && !want.includes(l) && session.world.raycast(p.x, p.y + 1, p.z, x / d, y / d, z / d, d, false) >= d - 0.1) { near = d; best = l; }
        }
        if (best) want.push(best);
      }
      for (const b of this.bulbs) if (b.lamp && !want.includes(b.lamp) && b.k < 0.02) b.lamp = null;
      for (const l of want) if (!this.bulbs.some((b) => b.lamp === l)) { const b = free.find((x) => !x.lamp); if (b) { b.lamp = l; b.light.position.set(l.x, l.y, l.z); b.light.distance = l.street ? 15 : 11; } }
      this.wanted = want;
    }
    for (const b of free) {
      const to = b.lamp && this.wanted.includes(b.lamp) ? THREE.MathUtils.smoothstep(lamps, b.lamp.at * 0.9, b.lamp.at * 0.9 + 0.1) : 0;
      b.k += (to - b.k) * (1 - Math.exp(-9 * dt)); b.light.intensity = b.k * (b.lamp?.street ? 8 : 3.2);
    }
  }
  private wanted: Lamp[] = []; private lent = false;
}
