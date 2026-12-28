import * as THREE from "three";
import { daylight } from "../world/day";
import { CRATE, cargoFlight, crateY, type AirDrop } from "@dropzone/shared";
import { parachute } from "../characters/soldier";
import { Geo } from "../world/geo";
import { PlaneView } from "./plane";

/** The smoke stands taller than any building, so the crate can be found from across the map. It starts once the crate is down and burns for a minute. */
const PUFFS = 150, RISE = 200, BURN_MS = 60000;

function crateGeo() {
  const g = new Geo(), w = CRATE.half * 2, h = CRATE.h, r = CRATE.half;
  g.soft(w - 0.06, h - 0.1, w - 0.06, "#a8231a", 0, h / 2, 0, 0, 0, 0, 0.04);
  for (const y of [0.07, h - 0.07]) for (const s of [-1, 1]) { g.box(w, 0.14, 0.1, "#6d150f", 0, y, s * (r - 0.05)); g.box(0.1, 0.14, w, "#6d150f", s * (r - 0.05), y, 0); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(0.12, h, 0.12, "#6d150f", x * (r - 0.06), h / 2, z * (r - 0.06));
  // webbing over the lid and a painted band on every side
  for (const o of [-0.34, 0.34]) { g.box(0.09, 0.03, w + 0.02, "#e6dfcd", o, h + 0.005, 0); for (const s of [-1, 1]) g.box(0.09, h, 0.025, "#e6dfcd", o, h / 2, s * (r + 0.003)); }
  for (const s of [-1, 1]) g.box(0.03, 0.26, w - 0.3, "#f1eee2", s * (r - 0.022), h * 0.52, 0);
  return g.build();
}

/** A shaft of light that stands on the crate of the night, seen above every roof and tree. */
const SHAFT = 170;
function shaft() {
  const g = new THREE.CylinderGeometry(3.6, 0.35, SHAFT, 20, 1, true); g.translate(0, SHAFT / 2, 0);
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uOn: { value: 0 }, uTint: daylight.tint },
    vertexShader: `varying float vK, vE; void main(){ vK = position.y/${SHAFT.toFixed(1)}; vec4 m = modelViewMatrix*vec4(position, 1.0); vec3 n = normalize(normalMatrix*normal), e = normalize(-m.xyz); vE = abs(dot(normalize(n.xz), normalize(e.xz)));
      gl_Position = projectionMatrix*m; gl_Position.z = min(gl_Position.z, gl_Position.w*0.99999); }`,
    fragmentShader: `varying float vK, vE; uniform float uOn; uniform vec3 uTint;
      void main(){ float a = vE*vE*pow(max(0.0, 1.0-vK), 1.3)*uOn*mix(0.5, 0.06, uTint.g); gl_FragColor = vec4(vec3(0.78,0.9,1.0)*a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

/** One crate: its plane, its fall and the smoke that marks where it lies. */
class One {
  readonly group = new THREE.Group();
  readonly plane = new PlaneView();
  readonly smoke: THREE.Points;
  readonly beam: THREE.Mesh | null = null;
  private canopy = parachute(3);
  private gone = 1;
  constructor(readonly d: AirDrop, private crate: THREE.Mesh, private burnt: THREE.Material, smoke: THREE.ShaderMaterial) {
    ((this.canopy.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.set("#b3261c");
    this.canopy.scale.setScalar(1.35); this.canopy.position.y = CRATE.h + 0.9;
    const g = new THREE.BufferGeometry(), p = new Float32Array(PUFFS * 3);
    for (let i = 0; i < PUFFS; i++) p[i * 3] = i / PUFFS;
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    this.smoke = new THREE.Points(g, smoke); this.smoke.frustumCulled = false; this.smoke.renderOrder = 8; this.smoke.visible = false;
    if (d.lit) { this.beam = shaft(); this.beam.frustumCulled = false; this.beam.renderOrder = 7; this.beam.visible = false; }
    this.group.add(crate, this.canopy); this.group.visible = false; this.group.rotation.y = d.yaw;
  }
  update(dt: number, now: number, ear: THREE.Vector3, id: string) {
    const { d } = this, y = crateY(d, now), down = now >= d.land, burning = !!d.lit && down && now >= d.lit;
    this.plane.update(dt, cargoFlight(d), now, ear, false, `cargo${id}`);
    (this.smoke.material as THREE.ShaderMaterial).uniforms.uAge.value = (now - (burning ? d.lit : d.land)) / 1000;
    this.group.visible = y !== null; this.smoke.visible = down && now < (burning ? d.lit : d.land) + BURN_MS;
    if (burning && this.crate.material !== this.burnt) this.crate.material = this.burnt;
    if (this.beam) {
      const on = down ? Math.min(1, (now - d.land) / 1500, Math.max(0, d.lit - now) / 4000) : 0;
      this.beam.visible = on > 0; this.beam.position.set(d.x, d.y + CRATE.h, d.z);
      (this.beam.material as THREE.ShaderMaterial).uniforms.uOn.value = on * (0.85 + 0.15 * Math.sin(now / 500));
    }
    if (y === null) return;
    const s = now / 1000, k = Math.min(1, (now - d.at) / 1500);
    this.group.position.set(d.x, y, d.z);
    this.group.rotation.set(down ? 0 : Math.sin(s * 1.3) * 0.05, d.yaw, down ? 0 : Math.cos(s * 1.1) * 0.05);
    this.gone = down ? Math.max(0, this.gone - dt / 1.6) : 1;
    this.canopy.visible = this.gone > 0;
    this.canopy.scale.set(1.35 * (0.3 + 0.7 * k), 1.35 * k * (0.15 + 0.85 * this.gone), 1.35 * (0.3 + 0.7 * k));
    this.canopy.rotation.x = (1 - this.gone) * 1.2;
    // apart from the crate, which sways on its lines: the smoke always stands upright
    this.smoke.position.set(d.x, y + CRATE.h, d.z);
  }
  dispose() { this.group.removeFromParent(); this.plane.group.removeFromParent(); this.smoke.removeFromParent(); this.smoke.geometry.dispose(); (this.smoke.material as THREE.Material).dispose(); if (this.beam) { this.beam.removeFromParent(); this.beam.geometry.dispose(); (this.beam.material as THREE.Material).dispose(); } }
}

export class DropView {
  readonly group = new THREE.Group();
  private list = new Map<string, One>();
  private geo = crateGeo();
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  private burnt = new THREE.MeshStandardMaterial({ vertexColors: true, color: "#1d1917", roughness: 1 });
  private smoke = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uH: { value: 800 }, uAge: { value: 0 }, uTint: daylight.tint },
    // A thin foot that opens into a broad head and leans with the wind. Never smaller than a few pixels, never fogged, and kept in front of the
    // far plane, so it is seen as far as the map goes on every graphics setting.
    vertexShader: `uniform float uT, uH, uAge; varying float vK, vA;
      void main(){ float k = fract(position.x + uT*0.02), a = position.x*40.0, w = 0.15 + k*7.0; vK = k;
        // It climbs in the first seconds and thins out in the last ones.
        vA = smoothstep(k*14.0, k*14.0+2.0, uAge)*(1.0-smoothstep(50.0, 60.0, uAge));
        vec3 p = vec3(sin(a+k*5.0)*w + k*k*34.0, pow(k, 1.25)*${RISE.toFixed(1)}, cos(a*1.7+k*4.0)*w + k*k*12.0);
        vec4 m = modelViewMatrix*vec4(p, 1.0); gl_Position = projectionMatrix*m; gl_Position.z = min(gl_Position.z, gl_Position.w*0.99999);
        gl_PointSize = clamp(uH*projectionMatrix[1][1]*0.5*(1.3+k*30.0)/max(0.5, -m.z), 5.0, 300.0); }`,
    fragmentShader: `varying float vK, vA; uniform vec3 uTint;
      void main(){ float r = length(gl_PointCoord-0.5)*2.0; float a = smoothstep(1.0, 0.15, r)*0.42*vA*smoothstep(0.0, 0.01, vK)*(1.0-smoothstep(0.75, 1.0, vK));
        gl_FragColor = vec4(mix(vec3(0.42,0.13,0.11), vec3(0.4,0.27,0.25), min(1.0, vK*2.2))*max(uTint, vec3(0.16)), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  constructor(private shadows: boolean) {}
  /** Call before the vehicles, like the plane: they close the list of running engines. */
  update(dt: number, drops: Map<string, AirDrop> | undefined, now: number, ear: THREE.Vector3, height: number) {
    this.smoke.uniforms.uT.value += dt; this.smoke.uniforms.uH.value = height;
    for (const [id, o] of this.list) if (!drops?.has(id) || drops.get(id)!.at !== o.d.at) { o.dispose(); this.list.delete(id); }
    drops?.forEach((d, id) => {
      let o = this.list.get(id);
      if (!o) {
        const m = new THREE.Mesh(this.geo, this.mat); m.castShadow = this.shadows; m.receiveShadow = true;
        const own = this.smoke.clone(); own.uniforms.uT = this.smoke.uniforms.uT; own.uniforms.uH = this.smoke.uniforms.uH;
        o = new One({ x: d.x, y: d.y, z: d.z, top: d.top, yaw: d.yaw, at: d.at, land: d.land, lit: d.lit }, m, this.burnt, own);
        this.list.set(id, o); this.group.add(o.group, o.plane.group, o.smoke); if (o.beam) this.group.add(o.beam);
      }
      // The server can end the light early.
      o.d.lit = d.lit;
      o.update(dt, now, ear, id);
    });
  }
}
