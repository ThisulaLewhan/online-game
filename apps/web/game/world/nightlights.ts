import * as THREE from "three";
import { session } from "../systems/session";
import { daylight } from "./day";
import { WARM, type Lamp, type Lamps } from "./lamps";

// Light in a cone falls off gently and never blinds whoever carries it. No other lamp in the game uses this function.
THREE.ShaderChunk.lights_pars_begin = THREE.ShaderChunk.lights_pars_begin.replace("float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );", "float distanceFalloff = 1.0 / ( 1.0 + pow( lightDistance * 0.11, decayExponent ) );");

/** A light somebody carries or drives: where it is and where it points. */
export interface Beam { x: number; y: number; z: number; dx: number; dy: number; dz: number; own: boolean; car: boolean }

const MAX_GLOW = 48, COLD = new THREE.Color(0.86, 0.93, 1);
const v = new THREE.Vector3();

/** `size` in metres, never smaller than two pixels so a light is seen from as far on every screen. */
const glowMaterial = (fixed: boolean) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uH: { value: 800 }, uLamps: daylight.lamps, uFog: { value: 0.0021 } },
  vertexShader: `attribute vec4 aGlow; uniform float uH, uLamps, uFog; varying vec3 vC;
    void main(){ vec4 p = modelViewMatrix*vec4(position, 1.0); gl_Position = projectionMatrix*p; float d = max(-p.z, 0.3), px = aGlow.w*projectionMatrix[1][1]*uH*0.5/d;
      float on = ${fixed ? "smoothstep(aGlow.x*0.9, aGlow.x*0.9+0.1, uLamps)" : "1.0"};
      gl_PointSize = on > 0.0 ? clamp(px, ${fixed ? "2.5" : "uH*0.014"}, 260.0) : 0.0; if (on <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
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
  constructor(few: boolean) {
    for (let i = 0; i < (few ? 1 : 2); i++) { const l = new THREE.SpotLight(COLD, 0, 75, 0.5, 0.85, 2); this.spots.push(l); this.group.add(l, l.target); }
    for (let i = 0; i < (few ? 1 : 3); i++) { const light = new THREE.PointLight(WARM, 0, 11, 2); this.bulbs.push({ light, lamp: null, k: 0 }); this.group.add(light); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("aGlow", new THREE.BufferAttribute(this.col, 4)); g.setDrawRange(0, 0);
    this.glow = new THREE.Points(g, glowMaterial(false)); this.glow.frustumCulled = false; this.glow.renderOrder = 9;
    this.group.add(this.glow); this.group.visible = false;
  }

  /** The lamps of the map that is up now, or none for maps without a night. */
  use(lamps: Lamps | null, fog: number) {
    if (this.house) { this.group.remove(this.house); this.house.geometry.dispose(); (this.house.material as THREE.Material).dispose(); this.house = null; }
    this.lamps = lamps; this.group.visible = !!lamps;
    for (const b of this.bulbs) { b.lamp = null; b.k = b.light.intensity = 0; }
    if (!lamps) return;
    const n = lamps.list.length, p = new Float32Array(n * 3), c = new Float32Array(n * 4), g = new THREE.BufferGeometry();
    lamps.list.forEach((l, i) => { p.set([l.x, l.y - 0.04, l.z], i * 3); c.set([l.at, l.street ? 1.5 : 1.1, 0, l.street ? 1.9 : 1.1], i * 4); });
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("aGlow", new THREE.BufferAttribute(c, 4));
    this.house = new THREE.Points(g, glowMaterial(true)); this.house.frustumCulled = false; this.house.renderOrder = 9;
    (this.house.material as THREE.ShaderMaterial).uniforms.uFog.value = (this.glow.material as THREE.ShaderMaterial).uniforms.uFog.value = fog;
    this.group.add(this.house);
  }

  /** `people` are the visible ones, the own player first: lamps near them light them up. */
  update(dt: number, beams: Beam[], people: { x: number; y: number; z: number }[], cam: THREE.Vector3, height: number) {
    if (!this.lamps) return;
    const lamps = daylight.lamps.value;
    if (this.house) { this.house.visible = lamps > 0; (this.house.material as THREE.ShaderMaterial).uniforms.uH.value = height; }
    (this.glow.material as THREE.ShaderMaterial).uniforms.uH.value = height;
    const dark = THREE.MathUtils.smoothstep(1 - daylight.tint.value.g, 0.1, 0.8);
    let n = 0;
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
      if (n < MAX_GLOW) { this.pos.set([b.x + b.dx * 0.06 + v.x * pull, b.y + v.y * pull, b.z + b.dz * 0.06 + v.z * pull], n * 3); this.col.set([0.86 * k, 0.93 * k, k, (b.car ? 0.8 : 0.45) + facing ** 6 * 0.9], n * 4); n++; }
    }
    const g = this.glow.geometry; g.setDrawRange(0, n); if (n) g.attributes.position.needsUpdate = g.attributes.aGlow.needsUpdate = true;

    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.15;
      const want: Lamp[] = [];
      if (lamps > 0) for (const p of people) {
        if (want.length >= this.bulbs.length) break;
        let best: Lamp | null = null, near = 9.5;
        for (const l of this.lamps.near(p.x, p.z)) {
          const x = l.x - p.x, y = l.y - p.y - 1, z = l.z - p.z, d = Math.hypot(x, y, z);
          if (d < near && !want.includes(l) && session.world.raycast(p.x, p.y + 1, p.z, x / d, y / d, z / d, d, false) >= d - 0.1) { near = d; best = l; }
        }
        if (best) want.push(best);
      }
      for (const b of this.bulbs) if (b.lamp && !want.includes(b.lamp) && b.k < 0.02) b.lamp = null;
      for (const l of want) if (!this.bulbs.some((b) => b.lamp === l)) { const b = this.bulbs.find((x) => !x.lamp); if (b) { b.lamp = l; b.light.position.set(l.x, l.y, l.z); } }
      this.wanted = want;
    }
    for (const b of this.bulbs) {
      const to = b.lamp && this.wanted.includes(b.lamp) ? THREE.MathUtils.smoothstep(lamps, b.lamp.at * 0.9, b.lamp.at * 0.9 + 0.1) : 0;
      b.k += (to - b.k) * (1 - Math.exp(-9 * dt)); b.light.intensity = b.k * 3.2;
    }
  }
  private wanted: Lamp[] = [];
}
