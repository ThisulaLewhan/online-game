import * as THREE from "three";
import {
  BTN, FLAG, GRID_N, MAP_SIZE, MODE, MODES, PICKUP_RANGE, WEAPONS, byRank, clamp, goalOf, gunLadder, heightOf, lerp, loadWorld, pelletDirs, shotOrigin, smoothstep, spreadFor, stanceOf, stepSight, wrapAngle, zoomFov, MAX_HP, SIGHTS,
  type FireMsg, type MapId, type Phase, type SightId, type WeaponId,
} from "@dropzone/shared";
import { net, type NetPlayer, type NetState } from "@/lib/net";
import { EMPTY_HUD, useGame, type Hud } from "@/stores/game";
import { isTouch } from "@/lib/device";
import { qualitySpec, useSettings, type Quality } from "@/stores/settings";
import { sfx } from "./audio";
import { Soldier, type Pose, type View } from "./characters/soldier";
import { Effects, makeZoneWall } from "./effects/effects";
import { glass as rim } from "./systems/glass";
import { input } from "./systems/input";
import { session } from "./systems/session";
import { Post } from "./effects/post";
import { makeEnvironment, makeSky, makeWater, paintSky, time } from "./world/env";
import { LootView } from "./world/loot";
import { makeStructures, surfacesOf } from "./world/structures";
import { makeBeyond, makeGrass, makeTerrain } from "./world/terrain";
import { groundMask, heightTexture, loadTextures } from "./world/textures";
import { HAZE, SUN_DIR, THEMES, applyTheme } from "./world/themes";
import { makeVegetation } from "./world/vegetation";

const V = THREE.Vector3;
const FOV = 62;
/** Everything that belongs to one map and goes away with it. */
interface Built {
  id: MapId; group: THREE.Group; env: THREE.WebGLRenderTarget; own: { dispose(): void }[];
  veg: ReturnType<typeof makeVegetation>; grass: ReturnType<typeof makeGrass> | null; structures: { update(x: number, z: number, zoom?: number): void };
}

export class Engine {
  private q;
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private sky!: THREE.Mesh;
  private built: Built | null = null;
  private building: MapId | null = null;
  private post: Post | null = null;
  private loot!: LootView;
  private fx = new Effects();
  private wall = makeZoneWall();
  private actors = new Map<string, Soldier>();
  private touch = isTouch();
  private tick = 0;
  /** Frames per second the host should aim for; 0 follows the display. */
  target = 0;
  private steady = false;
  private ready = false;
  private dead = false;

  private camDist = 2.7; private camSide = 0.55; private stepY = 0; private punch = 0; private recoil = 0; private fov = FOV;
  private nextFire = 0; private shotSeq = 0; private dryAt = 0; private lastWeapon: WeaponId = "fists"; private reloadAsked = 0;
  private hudAt = 0; private watch = ""; private frames = 0; private fpsAt = 0; private fps = 60; private slow = 0; private scale = 1; private lastCount = 9; private lastStage = "";
  private aimHit = new V(); private blocked = false;
  /** 0 over the shoulder, 1 with the eye at the sight */
  private sightT = 0; private through = false; private sighted = false;
  /** breath left to hold, 0..1, and whether it ran out and has to come back first */
  private breath = 1; private winded = false; private calm = 1; private swayX = 0; private swayY = 0; private shake = 0;
  private lagX = 0; private lagY = 0; private yaw0 = 0; private pitch0 = 0;

  constructor(private gl: THREE.WebGLRenderer, private scene: THREE.Scene, private cam: THREE.PerspectiveCamera, quality: Quality, private onFail: (e: unknown) => void) {
    this.q = qualitySpec(quality);
  }

  async load() {
    const { gl, scene, q } = this;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.shadowMap.enabled = q.shadow > 0; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = q.shadowEvery === 1;
    // Without this extension there is no high dynamic range target to draw to.
    if (q.post && gl.extensions.has("EXT_color_buffer_float")) this.post = new Post(gl, q.post === 2, q.antialias ? 4 : 0);
    scene.fog = new THREE.FogExp2(HAZE, 0.0021); scene.environmentIntensity = 0.8;
    this.sun = new THREE.DirectionalLight();
    if (q.shadow) {
      const s = this.sun.shadow, r = q.shadowRange;
      this.sun.castShadow = true; s.mapSize.setScalar(q.shadow);
      Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 260 });
      s.bias = -0.0004; s.normalBias = 0.05; s.camera.updateProjectionMatrix();
    }
    this.hemi = new THREE.HemisphereLight();
    this.sky = makeSky();
    this.loot = new LootView();
    scene.add(this.sun, this.sun.target, this.hemi, this.sky, this.loot.group, this.fx.group, this.wall.mesh);
    await this.loadMap(this.wanted);
    if (this.dead) return;
    this.ready = true;
    input.onAction = (a) => this.action(a);
    // Two frames so the first visible one is already complete.
    requestAnimationFrame(() => requestAnimationFrame(() => !this.dead && useGame.getState().set({ worldReady: true })));
  }

  /** The map the room is set to, or whichever one is already up. */
  private get wanted(): MapId { return net.state?.map || this.built?.id || session.mapId; }

  /**
   * Builds a map next to the one on screen and swaps them when it is complete, pausing between steps so the page
   * keeps responding. If the host picks yet another map meanwhile, the half-built one is thrown away.
   */
  private async loadMap(id: MapId) {
    const g = useGame.getState(), { gl, scene, q } = this, theme = THEMES[id];
    const breathe = () => new Promise((r) => setTimeout(r, 0));
    const step = async (loaded: number) => { g.set({ loaded }); await breathe(); return this.dead || (this.ready && this.wanted !== id); };
    this.building = id;
    g.set({ mapLoading: id, loaded: 0 });
    const group = new THREE.Group(), own: Built["own"] = [];
    const drop = () => { this.building = null; this.junk(group, own); if (!this.dead) g.set({ mapLoading: null }); };
    try {
      const world = await loadWorld(id, (p) => g.set({ loaded: p * 0.3 })), map = world.map;
      if (await step(0.3)) return drop();
      const tex = await loadTextures((f) => g.set({ loaded: 0.3 + f * 0.3 }), q.tex, q.normals, q.terrainNormals, surfacesOf(map));
      if (await step(0.6)) return drop();
      const hTex = heightTexture(map, GRID_N), mask = groundMask(map, MAP_SIZE, this.touch ? 1024 : 2048);
      own.push(hTex, mask);
      group.add(makeTerrain(map, tex, mask, q, theme));
      if (theme.water) group.add(makeWater(hTex, theme.beyond ? MAP_SIZE : 4000));
      if (await step(0.68)) return drop();
      const parts = makeStructures(map, tex, q.detail);
      let made = parts.next();
      for (let i = 1; !made.done; made = parts.next(), i++) if (await step(Math.min(0.84, 0.68 + i * 0.015))) return drop();
      const structures = made.value;
      group.add(structures.group);
      const veg = makeVegetation(map, tex, q, theme); group.add(veg.group);
      if (await step(0.9)) return drop();
      const grass = q.grass ? makeGrass(hTex, mask, Math.round(q.grass * Math.min(1, theme.blades.density)), q.grassRange, theme) : null;
      if (grass) group.add(grass.mesh);
      const env = makeEnvironment(gl, theme); own.push(env);

      // Look of the light first: the hills beyond the map are tinted with the new haze.
      applyTheme(theme);
      const beyond = makeBeyond(map, theme); if (beyond) group.add(beyond);
      if (await step(0.92)) { if (this.built) applyTheme(THEMES[this.built.id]); return drop(); }
      paintSky(this.sky.material as THREE.ShaderMaterial, theme);
      gl.toneMappingExposure = theme.exposure;
      const fog = scene.fog as THREE.FogExp2; fog.color.copy(HAZE); fog.density = theme.fog;
      this.sun.color.set(theme.sunColor); this.sun.intensity = theme.sunPower;
      this.hemi.color.set(theme.skyLight); this.hemi.groundColor.set(theme.groundLight); this.hemi.intensity = theme.fill;
      scene.environment = env.texture;
      this.post?.theme(theme);
      const old = this.built;
      if (old) { scene.remove(old.group); this.junk(old.group, old.own); }
      this.built = { id, group, env, own, veg, grass, structures };
      scene.add(group);
      session.mapId = id;
      this.clearActors(); this.lastStage = "";
      this.menuCamera(0);
      veg.update(this.cam, true); structures.update(this.cam.position.x, this.cam.position.z);
      // Warm up every shader now rather than on first sight in a match.
      const warm = new Soldier(0); scene.add(warm.group);
      gl.setRenderTarget(this.post?.target ?? null);
      const compiled = gl.compileAsync(scene, this.cam).catch(() => {});
      gl.setRenderTarget(null);
      await compiled;
      warm.dispose();
      if (this.dead) return;
      this.building = null;
      g.set({ loaded: 1, mapReady: id, mapLoading: null });
    } catch (e) {
      this.building = null;
      if (!this.dead) this.onFail(e);
    }
  }

  /** Frees what one map put on the graphics card. Textures shared between maps stay cached. */
  private junk(group: THREE.Object3D, own: Built["own"]) {
    const mats = new Set<THREE.Material>();
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose(); mats.add(m.material as THREE.Material);
      if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
    });
    for (const m of mats) { const t = (m as THREE.MeshStandardMaterial).map; if (t && (t as THREE.DataTexture).isDataTexture) t.dispose(); m.dispose(); }
    for (const x of own) x.dispose();
  }

  /** Tells the server which map this browser can play, and starts the next one when the room moves on. */
  private follow(s: NetState | null, dt: number) {
    const want = this.wanted;
    this.settled = want === this.lastWanted ? this.settled + dt : 0; this.lastWanted = want;
    // Someone flicking through the list should not start a build for every map on the way.
    if (want !== this.built?.id && !this.building && (this.settled > 0.35 || s?.phase !== "lobby")) void this.loadMap(want);
    const me = s?.players?.get(net.id);
    this.told -= dt;
    if (me && !me.loaded && want === this.built?.id && !this.building && this.told <= 0) { this.told = 1; net.send("loaded", want); }
  }
  private lastWanted = ""; private settled = 0; private told = 0;

  dispose() {
    this.dead = true; this.ready = false;
    input.onAction = null;
    for (const a of this.actors.values()) a.dispose();
    if (this.built) { this.scene.remove(this.built.group); this.junk(this.built.group, this.built.own); }
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh) m.geometry.dispose(); });
    this.scene.clear(); this.post?.dispose();
    useGame.getState().set({ worldReady: false, loaded: 0, mapReady: null, mapLoading: null });
  }

  update(rawDt: number, setDpr: (v: number) => void) {
    if (!this.ready || !this.built) return;
    const dt = Math.min(rawDt, 0.1);
    time.value += dt;
    this.perf(rawDt, setDpr);
    const s = net.state, me = s?.players?.get(net.id), phase = (s?.phase ?? "lobby") as Phase;
    this.follow(s, dt);
    // Someone who joined back on another map waits behind the loading screen.
    const inMatch = !!s && !!me && phase !== "lobby" && s.map === this.built.id;
    if (this.touch) this.target = inMatch && phase !== "ended" && !useGame.getState().paused && !this.steady ? useSettings.getState().mobileFps : 30;
    if (inMatch) this.match(dt, s, me, phase); else if (s?.players && useGame.getState().screen !== "menu" && !useGame.getState().result) this.lobby(dt, s); else { this.clearActors(); this.menuCamera(dt); }
    const c = session.cur;
    this.loot.sync(inMatch ? s.loot : undefined, inMatch && me.alive ? hand.set(c.x, c.y + heightOf(c.stance) * 0.6, c.z) : null, `${s?.map}${s?.startAt}`);
    this.loot.update(dt, hand);
    this.wall.update(inMatch ? s.zone : null);
    this.fx.update(dt);
    // shared follow-ups
    this.sky.position.copy(this.cam.position);
    // The box and its contents must move together, so both wait for the same frame.
    if (this.tick++ % this.q.shadowEvery === 0) { this.sunFollow(); if (this.q.shadowEvery > 1) this.gl.shadowMap.needsUpdate = true; }
    const { veg, grass, structures } = this.built;
    const zoom = this.through ? Math.tan((FOV * Math.PI) / 360) / Math.tan((this.fov * Math.PI) / 360) : 1;
    veg.update(this.cam, false, zoom); structures.update(this.cam.position.x, this.cam.position.z, zoom);
    if (grass) { grass.cam.value.copy(this.cam.position); grass.mesh.visible = this.cam.position.y - session.world.map.height(this.cam.position.x, this.cam.position.z) < 45; }
    this.cam.getWorldDirection(tmp);
    const air = session.cur.mode === MODE.FREEFALL ? 1 : session.cur.mode === MODE.CHUTE ? 0.45 : 0;
    sfx.listener(this.cam.position.x, this.cam.position.y, this.cam.position.z, tmp.x, tmp.y, tmp.z, inMatch && phase === "playing" && me.alive ? air : 0);
    if (this.post) this.post.render(this.scene, this.cam); else this.gl.render(this.scene, this.cam);
  }

  /** Shadow box follows the view and snaps to texels so edges do not crawl. */
  private sunFollow() {
    if (!this.q.shadow) { this.sun.position.copy(SUN_DIR).multiplyScalar(120); return; }
    const r = this.q.shadowRange, texel = (r * 2) / this.q.shadow;
    this.cam.getWorldDirection(tmp); tmp.y = 0; tmp.normalize();
    const c = new V().copy(this.cam.position).addScaledVector(tmp, r * 0.62);
    c.y = session.world.map.height(clamp(c.x, -290, 290), clamp(c.z, -290, 290));
    const zA = SUN_DIR, xA = new V(0, 1, 0).cross(zA).normalize(), yA = new V().crossVectors(zA, xA);
    const px = Math.round(c.dot(xA) / texel) * texel, py = Math.round(c.dot(yA) / texel) * texel, pz = c.dot(zA);
    this.sun.target.position.set(0, 0, 0).addScaledVector(xA, px).addScaledVector(yA, py).addScaledVector(zA, pz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, 130);
  }

  private perf(dt: number, setDpr: (v: number) => void) {
    this.frames++; this.fpsAt += dt;
    if (this.fpsAt < 1) return;
    this.fps = Math.round(this.frames / this.fpsAt); this.frames = 0; this.fpsAt = 0;
    const cfg = useSettings.getState(), goal = this.target || 60;
    if (document.hidden || !useGame.getState().worldReady) return;
    const max = Math.min(this.q.dpr, window.devicePixelRatio);
    if (this.fps > goal * 1.25) return; // the limit just changed
    if (!cfg.adaptive) { if (this.scale !== 1) { this.scale = 1; setDpr(max); } return; }
    this.slow = this.fps < goal * 0.75 ? this.slow + 1 : this.fps > goal * 0.94 ? this.slow - 0.25 : this.slow * 0.5;
    if (this.slow >= 2 && this.post?.rich) { this.post.rich = false; this.slow = 0; }
    else if (this.slow >= 2 && this.scale > 0.56) { this.scale -= 0.15; this.slow = 0; setDpr(max * this.scale); }
    // A phone that is still behind, or has heated up, does better at an even 30 than an uneven 40.
    else if (this.slow >= 3 && isTouch()) { this.steady = true; this.slow = 0; }
    else if (this.slow <= -4 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.15); this.slow = 0; setDpr(max * this.scale); }
  }

  // ---------------------------------------------------------------- menu and lobby

  private menuT = 0.9;
  private menuCamera(dt: number) {
    this.menuT += dt * 0.018;
    const a = this.menuT, { x, z, r, y, look } = THEMES[session.mapId].view, off = r * 0.22;
    this.cam.position.set(x + Math.cos(a) * r, y + Math.sin(a * 2.3) * 4, z + Math.sin(a) * r);
    this.setFov(48);
    // look past the subject so it sits right of the menu
    this.cam.lookAt(x + Math.sin(a) * off, look, z - Math.cos(a) * off);
  }

  private lobby(dt: number, s: NetState) {
    const list = [...s.players.values()].sort((a, b) => a.slot - b.slot), n = list.length, { x, z, yaw } = THEMES[session.mapId].stage;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    this.syncActors(list.map((p) => p.id), s);
    const kit: WeaponId[] = ["rifle", "shotgun", "smg", "rifle", "pistol", "smg"];
    list.forEach((p, i) => {
      const a = this.actors.get(p.id)!, o = (i - (n - 1) / 2) * 1.02, back = Math.abs(o) * 0.22;
      const px = x + rx * o - fx * back, pz = z + rz * o - fz * back;
      a.group.position.set(px, session.world.groundAt(px, pz, 50), pz);
      a.group.visible = p.connected;
      a.update(dt, { ...STILL, yaw: yaw - o * 0.07, weapon: kit[p.slot], flags: FLAG.GROUND });
    });
    const y = session.world.map.height(x, z), sway = Math.sin(time.value * 0.23) * 0.12, dist = 4.6 + n * 0.32;
    this.cam.position.set(x + fx * dist + rx * (0.6 + sway), y + 1.35, z + fz * dist + rz * (0.6 + sway));
    this.setFov(42);
    // Upright phones show the squad above the lobby sheet, so stand back and aim low.
    if (this.cam.aspect < 1) {
      const far = Math.max(7.5, 2 + n * 2.4);
      this.cam.position.set(x + fx * far, y + 1.5, z + fz * far);
      this.cam.lookAt(x, y + 1.0 - far * 0.235, z);
      return;
    }
    // panels cover the left and the lower right, so the squad stands between them
    const shift = this.cam.aspect > 1.2 ? (this.touch ? 0.9 : 0.35) : 0;
    this.cam.lookAt(x + rx * shift, y + 1.08, z + rz * shift);
  }

  private syncActors(ids: string[], s: NetState) {
    // Everyone keeps their own outfit; team matches give both sides one colour of armband and helmet stripe.
    const band = (p: NetPlayer) => (MODES[s.mode].teams ? p.team : p.slot);
    for (const [id, a] of this.actors) { const p = s.players.get(id); if (!ids.includes(id) || !p || a.look !== p.slot || a.band !== band(p)) { a.dispose(); this.actors.delete(id); } }
    for (const id of ids) if (!this.actors.has(id)) {
      const p = s.players.get(id)!, a = new Soldier(p.slot, band(p), this.q.shadow > 0, this.touch && !this.q.shadow);
      a.onStep = () => this.footstep(id, a);
      this.actors.set(id, a); this.scene.add(a.group);
    }
  }
  private clearActors() { for (const a of this.actors.values()) a.dispose(); this.actors.clear(); }
  private footstep(id: string, a: Soldier) {
    const s = net.state; if (!s || s.phase !== "playing") return;
    const p = a.group.position, self = id === net.id, d = p.distanceTo(this.cam.position);
    if (d > 45) return;
    const hard = p.y - session.world.map.height(p.x, p.z) > 0.05, fl = self ? this.selfFlags() : session.sample(id)?.flags ?? 0;
    if (fl & (FLAG.CROUCH | FLAG.PRONE)) return;
    sfx.step(self ? null : [p.x, p.y, p.z], hard, !!(fl & FLAG.SPRINT));
    if (!hard && fl & FLAG.SPRINT && d < 25) this.fx.dust(p.x, p.y, p.z, 2);
  }

  // ---------------------------------------------------------------- match

  private selfFlags() {
    const c = session.cur, b = this.buttons, now = performance.now();
    return (c.stance > 1.5 ? FLAG.PRONE : c.stance > 0.5 ? FLAG.CROUCH : 0) | (c.vault > 0 ? FLAG.VAULT : 0) | (b & BTN.AIM ? FLAG.AIM : 0) | (b & BTN.SPRINT && b & BTN.FWD && !(b & (BTN.AIM | BTN.CROUCH | BTN.PRONE)) ? FLAG.SPRINT : 0) | (c.grounded ? FLAG.GROUND : 0)
      | (session.reloadEnd > now ? FLAG.RELOAD : 0) | (session.healEnd > now ? FLAG.HEAL : 0) | (c.mode === MODE.FREEFALL ? FLAG.FREEFALL : 0) | (c.mode === MODE.CHUTE ? FLAG.CHUTE : 0);
  }
  private buttons = 0;
  private get weapon(): WeaponId { const i = useGame.getState().inv; return i?.slots[i.active]?.w ?? "fists"; }

  private match(dt: number, s: NetState, me: NetPlayer, phase: Phase) {
    const g = useGame.getState(), now = performance.now(), play = phase === "playing";
    const ids = [...s.players.values()].filter((p) => p.inMatch).map((p) => p.id);
    this.syncActors(ids, s);
    if (phase !== this.lastStage) { this.lastStage = phase; this.watch = ""; this.nextFire = 0; this.lastCount = 9; this.recoil = 0; this.stepY = session.cur.y; }
    if (phase === "countdown") { const c = Math.ceil((s.startAt - session.serverNow()) / 1000); if (c !== this.lastCount && c >= 0 && c <= 3) sfx.count(c === 0); this.lastCount = c; }

    // local player
    const alive = me.alive;
    let k = 1;
    const c0 = session.cur;
    if (alive && play) {
      this.buttons = input.locked ? input.buttons : input.stanceBits; // stay down while the menu is open
      if (session.healEnd > now) this.buttons |= BTN.SLOW;
      // holding fire breaks sprint
      if (input.fire && c0.mode === MODE.GROUND) this.buttons &= ~BTN.SPRINT;
      k = session.predict(dt, this.buttons, input.yaw, input.pitch);
    } else this.buttons = 0;
    const a = session.prev, b = session.cur, e = session.err;
    const px = lerp(a.x, b.x, k) + e.x, py = lerp(a.y, b.y, k) + e.y, pz = lerp(a.z, b.z, k) + e.z;
    // stairs move in jumps; the eye does not
    this.stepY = b.grounded && Math.abs(py - this.stepY) < 0.9 ? lerp(this.stepY, py, 1 - Math.exp(-18 * dt)) : py;

    // remote players
    for (const id of ids) {
      if (id === net.id) continue;
      const p = session.sample(id), actor = this.actors.get(id)!;
      if (!p) { actor.group.visible = false; continue; }
      actor.group.visible = true;
      actor.group.position.set(p.x, p.y, p.z);
      actor.update(dt, { vx: p.vx, vy: p.vy, vz: p.vz, yaw: p.yaw, pitch: p.pitch, flags: p.flags, stance: this.ease(id, p.flags, dt), tilt: p.flags & FLAG.PRONE ? session.world.tilt(p, p.yaw) : 0, weapon: p.weapon, alive: p.alive });
    }

    this.markAllies(s, ids, me);

    // camera
    const spectating = !alive && now - session.deathAt > 2600;
    if (spectating && phase !== "lobby") {
      const live = ids.filter((id) => s.players.get(id)!.alive);
      if (!live.includes(this.watch) && live.length) this.watch = live[0];
    }
    const watch = spectating && this.watch ? this.actors.get(this.watch) : null;
    const focus = watch ? watch.group.position : tmp2.set(px, this.stepY, pz);
    const cr = watch ? this.stances.get(this.watch) ?? 0 : b.stance, mode = watch ? MODE.GROUND : b.mode;
    const w = WEAPONS[this.weapon], sight = this.sightOf(w), glass = SIGHTS[sight], cfg = useSettings.getState(), full = this.cam.aspect < 1 ? FOV + 14 : FOV, aiming = alive && play && !!(this.buttons & BTN.AIM) && b.mode === MODE.GROUND && w.id !== "fists";
    // A scope comes away from the eye to reload. The small sights stay up, or stay over the shoulder if the player prefers.
    this.through = aiming && session.healEnd < now && (glass.tube ? session.reloadEnd < now : cfg.sightView === "sight");
    this.sightT = clamp(this.sightT + (this.through ? dt / 0.2 : -dt / 0.13), 0, 1);
    const scoped = this.through && glass.tube && this.sightT > 0.6 && this.camReal < 0.5, sighted = this.through && !glass.tube && this.sightT > 0.75 && this.camReal < 0.5;
    const flip = scoped !== this.scoped || sighted !== this.sighted;
    this.scoped = scoped; this.sighted = sighted;
    input.zoom = this.through && glass.zoom >= 2 ? Math.min(1, 1.6 / glass.zoom) * cfg.scopeSensitivity : 1;
    this.breathe(dt, w, glass.zoom, b);
    rim.x = clamp(this.lagX * 70 + this.swayX * 260, -6, 6); rim.y = clamp(-this.lagY * 70 - this.swayY * 260 + this.recoil * 60, -6, 8); rim.kick = Math.min(0.12, this.shake * 3);
    if (alive && play) this.assist(dt, s, ids, me, w, aiming, full);
    this.recoil *= Math.exp(-7 * dt);
    this.punch *= Math.exp(-12 * dt);
    this.shake *= Math.exp(-13 * dt);
    this.placeCamera(dt, focus, cr, aiming, mode, !alive, this.through);
    this.setFov(lerp(this.fov, aiming ? zoomFov(FOV, this.through ? glass.zoom : Math.min(glass.zoom, 1.6)) : full + (this.buttons & BTN.SPRINT && b.grounded ? 3 : 0) + (mode === MODE.FREEFALL ? 10 : 0), 1 - Math.exp(-13 * dt)));

    // own body
    const mine = this.actors.get(net.id);
    if (mine) {
      mine.group.position.set(px, this.stepY, pz);
      // Up close the body gives way to arms and weapon held to the eye; behind a scope there is only the glass.
      const close = this.through && this.camReal < 0.5;
      mine.group.visible = this.camReal > 0.75 || (close && !(scoped && this.sightT > 0.9));
      mine.firstPerson(close);
      const rate = 1 / Math.max(dt, 1 / 240), follow = 1 - Math.exp(-14 * dt);
      this.lagX = lerp(this.lagX, clamp(wrapAngle(input.yaw - this.yaw0) * rate * -0.012, -0.06, 0.06), follow); this.lagY = lerp(this.lagY, clamp((input.pitch - this.pitch0) * rate * -0.012, -0.05, 0.05), follow);
      this.yaw0 = input.yaw; this.pitch0 = input.pitch;
      const view: View = { pos: this.cam.position, quat: this.cam.quaternion, t: close ? smoothstep(0, 1, this.sightT) : 0, sight, lagX: this.lagX, lagY: this.lagY };
      mine.update(dt, { vx: b.vx, vy: b.vy, vz: b.vz, yaw: alive ? input.yaw + (close ? this.swayX : 0) : me.yaw, pitch: input.pitch, flags: this.selfFlags(), stance: b.stance, tilt: b.stance > 1 ? session.world.tilt(b, input.yaw) : 0, weapon: this.weapon, alive }, view);
    }
    if (!alive || !play) input.onTarget = false;
    if (alive && play) { this.findAim(s, ids, b); this.shooting(now, w, mine, px, py, pz); }
    input.clicked = false;

    // other people's shots
    for (const m of session.shots) {
      const actor = this.actors.get(m.id), from = actor && actor.group.visible ? actor.muzzleWorld(new V()) : new V(...m.o);
      actor?.shoot();
      const d = from.distanceTo(this.cam.position);
      sfx.shot(m.w, [from.x, from.y, from.z], d);
      if (m.w !== "fists") this.fx.flash(from, BIG.has(m.w) ? 0.75 : 0.45);
      m.k.forEach((kind, i) => { const to = new V(m.e[i * 3], m.e[i * 3 + 1], m.e[i * 3 + 2]); if (m.w !== "fists") this.fx.tracer(from, to); if (kind) { this.fx.impact(to, from, kind); if (i === 0 && to.distanceTo(this.cam.position) < 40) sfx.impact([to.x, to.y, to.z], kind === 2); } });
    }
    session.shots.length = 0;

    if (flip || now - this.hudAt > 90) { this.hudAt = now; this.pushHud(s, me, phase, w, aiming, watch ? this.watch : null, g.hud); }
  }

  /** The sight this player last chose for a weapon. */
  private sightOf(w: (typeof WEAPONS)[WeaponId]): SightId { const s = useSettings.getState().sights[w.id]; return s && w.sights.includes(s) ? s : w.sight; }
  private changeSight(by: 1 | -1, wrap: boolean) {
    const w = WEAPONS[this.weapon], now = this.sightOf(w), next = stepSight(w, now, by, wrap);
    if (next === now) return;
    useSettings.getState().set({ sights: { ...useSettings.getState().sights, [w.id]: next } });
    sfx.dial();
    if (!this.through) useGame.getState().toast(SIGHTS[next].name);
    this.hudAt = 0;
  }

  /**
   * Magnified sights drift with the shooter's breathing: a slow figure of eight, smaller when crouched or lying
   * down. Holding the breath nearly stops it for a few seconds. Shots go exactly where the reticle is.
   */
  private breathe(dt: number, w: (typeof WEAPONS)[WeaponId], zoom: number, b: typeof session.cur) {
    const on = this.through && zoom >= 4;
    if (this.breath <= 0) this.winded = true; else if (this.breath > 0.4) this.winded = false;
    const hold = on && input.steady && !this.winded && this.breath > 0;
    this.breath = clamp(this.breath + (hold ? -dt / 4.5 : dt / 5), 0, 1);
    this.calm = lerp(this.calm, hold ? 0.08 : this.winded ? 1.45 : 1, 1 - Math.exp(-6 * dt));
    const size = on ? 0.0016 * (w.cls === "sniper" ? 1 : 0.8) * (b.stance > 1.5 ? 0.3 : b.stance > 0.5 ? 0.6 : 1) * (1 + Math.hypot(b.vx, b.vz) * 0.45) * (this.touch ? 0.6 : 1) * this.calm : 0;
    const t = time.value, k = 1 - Math.exp(-9 * dt);
    this.swayX = lerp(this.swayX, size * (Math.sin(t * 0.83) + 0.35 * Math.sin(t * 2.1 + 1)), k);
    this.swayY = lerp(this.swayY, size * (0.8 * Math.sin(t * 1.66) + 0.3 * Math.sin(t * 0.57)), k);
  }

  private stances = new Map<string, number>();
  /** Others only tell us which stance they are in, so the way between is filled in here. */
  private ease(id: string, flags: number, dt: number) {
    const v = this.stances.get(id) ?? 0, d = stanceOf(flags) - v, n = v + Math.sign(d) * Math.min(Math.abs(d), dt * 5);
    this.stances.set(id, n);
    return n;
  }
  /** Lying in tall grass or a bush: no red crosshair and no aim assist gives someone away beyond a few steps. */
  private unseen(q: { x: number; z: number; flags: number }) { return Math.hypot(q.x - session.cur.x, q.z - session.cur.z) > 8 && session.world.hidden(q, stanceOf(q.flags)); }

  private camReal = 3;
  private placeCamera(dt: number, focus: THREE.Vector3, stance: number, aiming: boolean, mode: number, gone: boolean, scoped: boolean) {
    const air = mode !== MODE.GROUND, wantD = air ? 7.5 : gone ? 4.2 : scoped ? 0 : aiming ? 1.35 : 2.75, wantS = air || gone || scoped ? 0 : aiming ? 0.46 : 0.58;
    const r = 1 - Math.exp(-(scoped ? 24 : 11) * dt);
    this.camDist = lerp(this.camDist, wantD, r); this.camSide = lerp(this.camSide, wantS, r);
    const yaw = input.yaw + this.swayX, pitch = clamp(input.pitch + this.recoil + this.swayY, -1.4, 1.4), cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp, rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const W = session.world, low = clamp(stance - 1, 0, 1), eye = focus.y + heightOf(stance) - 0.12 + (air ? 0.6 : 0);
    // Lying down, the view sits a little above the shoulder unless something is right overhead.
    const hy = eye + (low && !scoped ? Math.max(0, W.raycast(focus.x, eye, focus.z, 0, 1, 0, 0.32 * low + 0.15, false) - 0.15) : 0);
    const side = Math.max(0, W.raycast(focus.x, hy, focus.z, rx, 0, rz, this.camSide + 0.22, false) - 0.22);
    const sx = focus.x + rx * side, sz = focus.z + rz * side;
    const d = W.raycast(sx, hy, sz, -dx, -dy, -dz, this.camDist + 0.25) - 0.25;
    // snap in when blocked, ease back out
    this.camReal = d < this.camReal ? Math.max(0.05, d) : lerp(this.camReal, d, 1 - Math.exp(-9 * dt));
    this.cam.position.set(sx - dx * this.camReal, hy - dy * this.camReal, sz - dz * this.camReal);
    const floor = W.map.height(this.cam.position.x, this.cam.position.z) + 0.2;
    if (this.cam.position.y < floor) this.cam.position.y = floor;
    // Shots rattle the view sideways and in roll only, so the point of aim never jumps at random.
    if (this.shake > 0.0005) { const t = time.value; this.cam.position.x += rx * Math.sin(t * 97) * this.shake * 0.35; this.cam.position.z += rz * Math.sin(t * 97) * this.shake * 0.35; this.cam.position.y += Math.sin(t * 83 + 1) * this.shake * 0.35; }
    this.cam.rotation.set(pitch, yaw, this.punch + Math.sin(time.value * 71) * this.shake * 0.25, "YXZ");
    this.cam.updateMatrixWorld();
  }
  private setFov(f: number) { this.fov = f; if (Math.abs(this.cam.fov - f) > 0.01) { this.cam.fov = f; this.cam.updateProjectionMatrix(); } }

  private scoped = false;
  private foe(s: NetState, me: NetPlayer, id: string) {
    const p = s.players.get(id)!;
    return id !== net.id && p.alive && !(MODES[s.mode].teams && p.team === me.team);
  }

  private marks = new Map<string, THREE.Mesh>();
  /** A small arrow over team mates, visible through walls. */
  private markAllies(s: NetState, ids: string[], me: NetPlayer) {
    const teams = MODES[s.mode].teams;
    if (!teams && !this.marks.size) return;
    for (const [id, m] of this.marks) if (!teams || !ids.includes(id)) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); this.marks.delete(id); }
    if (!teams) return;
    for (const id of ids) {
      const p = s.players.get(id)!, show = id !== net.id && p.team === me.team && p.alive;
      let m = this.marks.get(id);
      if (!m) {
        m = new THREE.Mesh(new THREE.CircleGeometry(0.16, 3).rotateZ(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#a9d06a", depthTest: false, transparent: true, fog: false }));
        m.renderOrder = 20; this.marks.set(id, m); this.scene.add(m);
      }
      const a = this.actors.get(id)!.group;
      m.visible = show && a.visible;
      m.position.copy(a.position); m.position.y += 2.25;
      m.quaternion.copy(this.cam.quaternion);
      m.scale.setScalar(Math.max(1, m.position.distanceTo(this.cam.position) / 18));
    }
  }

  /**
   * Light aim assist. While aiming or shooting, the view drifts toward an opponent who is already close to the
   * crosshair and in plain sight. It never picks targets, never fires, and is weak enough to pull away from.
   */
  private assist(dt: number, s: NetState, ids: string[], me: NetPlayer, w: (typeof WEAPONS)[WeaponId], aiming: boolean, full: number) {
    if (!useSettings.getState().aimAssist || !input.locked || w.id === "fists" || session.cur.mode !== MODE.GROUND || !(aiming || input.fire) || input.onTarget) return;
    const c = this.cam.position, cone = (this.touch ? 0.1 : 0.055) * (this.fov / full), W = session.world;
    let best = cone, dy = 0, dp = 0;
    for (const id of ids) {
      if (!this.foe(s, me, id)) continue;
      const q = session.sample(id); if (!q || this.unseen(q)) continue;
      const x = q.x - c.x, z = q.z - c.z, flat = Math.hypot(x, z);
      if (flat < 2 || flat > Math.min(w.range, this.through && SIGHTS[this.sightOf(w)].zoom >= 4 ? 220 : 90)) continue;
      const tall = heightOf(stanceOf(q.flags)), lo = Math.atan2(q.y + Math.min(0.5, tall * 0.35) - c.y, flat), hi = Math.atan2(q.y + Math.max(tall - 0.35, tall * 0.5) - c.y, flat);
      const yaw = wrapAngle(Math.atan2(-x, -z) - input.yaw), pitch = clamp(input.pitch, lo, hi) - input.pitch, off = Math.hypot(yaw, pitch);
      if (off >= best) continue;
      const y = q.y + tall * 0.7 - c.y, l = Math.hypot(x, y, z);
      if (W.raycast(c.x, c.y, c.z, x / l, y / l, z / l, l) < l - 0.6) continue;
      best = off; dy = yaw; dp = pitch;
    }
    if (best >= cone) return;
    // strongest near the target, fading to nothing at the edge of the cone
    const k = (1 - Math.exp(-(this.touch ? 6 : 3.2) * dt)) * (1 - best / cone);
    input.yaw += dy * k; input.pitch = clamp(input.pitch + dp * k, -1.35, 1.35);
  }

  /** What is under the crosshair, and whether the shoulder has a clear line to it. */
  private findAim(s: NetState, ids: string[], b: typeof session.cur) {
    this.cam.updateMatrixWorld();
    this.cam.getWorldDirection(tmp);
    const p = this.cam.position, skip = this.camReal + 0.2, W = session.world;
    const ox = p.x + tmp.x * skip, oy = p.y + tmp.y * skip, oz = p.z + tmp.z * skip;
    let t = W.raycast(ox, oy, oz, tmp.x, tmp.y, tmp.z, 650);
    const me = s.players.get(net.id)!;
    input.onTarget = false;
    for (const id of ids) {
      if (!this.foe(s, me, id)) continue;
      const q = session.sample(id); if (!q) continue;
      const h = W.hitPlayer({ x: q.x, y: q.y, z: q.z, yaw: q.yaw, stance: stanceOf(q.flags) }, ox, oy, oz, tmp.x, tmp.y, tmp.z);
      if (h && h.t < t) { t = h.t; input.onTarget = !this.unseen(q); }
    }
    this.aimHit.set(ox + tmp.x * t, oy + tmp.y * t, oz + tmp.z * t);
    const o = shotOrigin(b, input.yaw), d = tmp2.copy(this.aimHit).sub(tmp3.set(...o)), l = d.length();
    d.divideScalar(l || 1);
    this.blocked = l > 1.5 && W.raycast(o[0], o[1], o[2], d.x, d.y, d.z, l) < l - 1;
  }

  private shooting(now: number, w: (typeof WEAPONS)[WeaponId], mine: Soldier | undefined, px: number, py: number, pz: number) {
    const b = session.cur;
    if (w.id !== this.lastWeapon) { this.lastWeapon = w.id; this.nextFire = Math.max(this.nextFire, now + 260); sfx.swap(); }
    if (!input.locked || b.mode !== MODE.GROUND || now < this.nextFire || !(w.auto ? input.fire || input.clicked : input.clicked)) return;
    const inv = useGame.getState().inv, slot = inv?.active ?? 0;
    if (w.ammo) {
      if (session.reloadEnd > now) return;
      if (session.mags[slot] <= 0) {
        if (now > this.dryAt) { this.dryAt = now + 400; if ((inv?.ammo[w.ammo] ?? 0) > 0) this.reload(now); else { sfx.dry(); useGame.getState().toast(`No ${w.name} ammunition`, "bad"); } }
        return;
      }
      session.mags[slot]--;
    }
    this.nextFire = Math.max(this.nextFire, now - 16) + w.interval;
    session.lastShot = now;
    const o = shotOrigin(b, input.yaw), d = tmp2.copy(this.aimHit).sub(tmp3.set(...o));
    // point-blank targets can sit behind the shoulder: fall back to the view direction
    if (d.length() < 0.9 || w.id === "fists") this.cam.getWorldDirection(d); else d.normalize();
    const msg: FireMsg = { s: ++this.shotSeq, yaw: input.yaw, pitch: input.pitch, d: [d.x, d.y, d.z], t: session.renderTime() };
    session.flush();
    net.send("fire", msg);

    mine?.shoot();
    sfx.shot(w.id, null);
    if (w.id === "fists") return;
    const from = mine && mine.group.visible ? mine.muzzleWorld(new V()) : new V(...o).addScaledVector(d, 0.6);
    from.x += px - b.x - session.err.x; from.y += py - b.y - session.err.y; from.z += pz - b.z - session.err.z;
    this.fx.flash(from, (BIG.has(w.id) ? 0.6 : 0.34) * (this.sightT > 0.5 ? 0.45 : 1));
    const spread = spreadFor(w, !!(this.buttons & BTN.AIM), Math.hypot(b.vx, b.vz), b.stance, !b.grounded);
    for (const [x, y, z] of pelletDirs(w, msg.s, msg.d, spread)) {
      let t = session.world.raycast(o[0], o[1], o[2], x, y, z, w.range), kind = t < w.range ? 1 : 0;
      for (const id of this.actors.keys()) {
        if (id === net.id || !this.foe(net.state!, net.state!.players.get(net.id)!, id)) continue;
        const q = session.sample(id); if (!q?.alive) continue;
        const h = session.world.hitPlayer({ x: q.x, y: q.y, z: q.z, yaw: q.yaw, stance: stanceOf(q.flags) }, o[0], o[1], o[2], x, y, z);
        if (h && h.t < t) { t = h.t; kind = 2; }
      }
      const to = new V(o[0] + x * t, o[1] + y * t, o[2] + z * t);
      this.fx.tracer(from, to);
      if (kind) this.fx.impact(to, from, kind);
    }
    const kick = w.kick * (b.stance > 1.5 ? 0.55 : b.stance > 0.5 ? 0.75 : 1);
    // Behind a scope a shot throws the view further, but most of it comes back by itself.
    const [stay, back] = !this.scoped ? [0.55, 0.6] : w.auto ? [0.4, 0.6] : [0.22, 1];
    input.pitch = clamp(input.pitch + kick * stay, -1.35, 1.35); input.yaw += (Math.random() - 0.5) * kick * (this.scoped ? 0.3 : 0.7);
    this.recoil += kick * back; this.punch += (Math.random() - 0.5) * kick * 0.6; this.shake = Math.min(0.05, this.shake + kick * 0.5);
  }

  private reload(now: number) { if (now < this.reloadAsked) return; this.reloadAsked = now + 300; net.send("reload"); }

  private action(a: "reload" | "slot0" | "slot1" | "pickup" | "heal" | "next" | "prev" | "sightUp" | "sightDown" | "sight" | "swap") {
    const s = net.state, me = s?.players?.get(net.id), g = useGame.getState();
    if (!s || !me || s.phase !== "playing") return;
    if (!me.alive) {
      if (a === "next" || a === "prev") {
        const live = [...s.players.values()].filter((p) => p.alive).map((p) => p.id);
        if (live.length) this.watch = live[(live.indexOf(this.watch) + (a === "next" ? 1 : -1) + live.length) % live.length];
      }
      return;
    }
    if (a === "reload") this.reload(performance.now());
    else if (a === "slot0" || a === "slot1") { const n = a === "slot0" ? 0 : 1; if (g.inv && g.inv.active !== n) net.send("switch", n); }
    else if (a === "swap") { if (g.inv) net.send("switch", g.inv.active ? 0 : 1); }
    else if (a === "sight") this.changeSight(1, true);
    else if (a === "sightUp" || a === "sightDown") { if (this.buttons & BTN.AIM) this.changeSight(a === "sightUp" ? 1 : -1, false); }
    else if (a === "pickup") { if (g.hud.loot) net.send("pickup", g.hud.loot.id); }
    else if (a === "heal") {
      if (!g.inv?.medkits) g.toast("No med kits", "bad"); else if (me.hp >= MAX_HP) g.toast("Health is full"); else net.send("heal");
    }
  }

  private pushHud(s: NetState, me: NetPlayer, phase: Phase, w: (typeof WEAPONS)[WeaponId], aiming: boolean, watch: string | null, old: Hud) {
    const now = performance.now(), b = session.cur, z = s.zone, sv = session.serverNow();
    const target = watch ? s.players.get(watch) : null, x = target?.x ?? b.x, zz = target?.z ?? b.z;
    let loot: Hud["loot"] = null, best = Infinity;
    if (me.alive && b.mode === MODE.GROUND) {
      this.cam.getWorldDirection(tmp);
      s.loot.forEach((l, id) => {
        const dx = l.x - b.x, dy = l.y - b.y, dz = l.z - b.z, d = Math.hypot(dx, dz, dy * 0.8);
        if (d > PICKUP_RANGE) return;
        // favour what the player is looking at
        const cx = l.x - this.cam.position.x, cy = l.y + 0.1 - this.cam.position.y, cz = l.z - this.cam.position.z, cl = Math.hypot(cx, cy, cz);
        const score = d * 0.25 + (1 - (cx * tmp.x + cy * tmp.y + cz * tmp.z) / cl) * 9;
        if (score < best) { best = score; loot = { id, kind: l.kind, n: l.n, y: l.y }; }
      });
    }
    const left = Math.max(0, (z.until - sv) / 1000), closed = z.r < 0.5;
    const mode = MODES[s.mode], ladder = s.mode === "gungame" ? gunLadder(s) : null;
    const ranks = mode.royale ? [] : [...s.players.values()].filter((p) => p.inMatch).map(({ id, name, slot, team, score, kills, deaths, alive }) => ({ id, name, slot, team, score, kills, deaths, alive, damage: 0 })).sort(byRank);
    const hud: Hud = {
      mode: s.mode, goal: goalOf(s), ranks, teams: [s.teamA, s.teamB], safe: me.safe && phase === "playing", onTarget: input.onTarget, scoped: this.scoped, sighted: this.sighted, sight: this.sightOf(w), breath: this.breath, holding: this.calm < 0.5,
      timeLeft: !s.endAt ? null : phase === "ended" ? old.timeLeft : Math.max(0, (s.endAt - Math.max(sv, s.startAt)) / 1000),
      back: !me.alive && me.backAt ? Math.max(0, (me.backAt - sv) / 1000) : 0, nextGun: ladder?.[me.score + 1] ? WEAPONS[ladder[me.score + 1]].name : null,
      hp: (target ?? me).hp, armor: (target ?? me).armor, helmet: (target ?? me).helmet, alive: s.alive, kills: me.kills,
      zoneText: phase === "countdown" ? "Dropping in" : closed ? "Zone closed" : z.shrinking ? "Zone shrinking" : "Zone shrinks in",
      zoneTime: phase === "countdown" ? Math.max(0, (s.startAt - sv) / 1000) : left, shrinking: z.shrinking,
      outside: phase === "playing" && me.alive && b.mode === MODE.GROUND && Math.hypot(x - z.x, zz - z.z) > z.r,
      elapsed: phase === "countdown" ? 0 : phase === "ended" ? old.elapsed : Math.max(0, (sv - s.startAt) / 1000),
      altitude: me.alive && b.mode !== MODE.GROUND ? Math.round(b.y - session.world.map.height(b.x, b.z)) : null,
      heading: ((Math.round((-input.yaw * 180) / Math.PI) % 360) + 360) % 360,
      loot, reload: session.reloadEnd > now ? 1 - (session.reloadEnd - now) / (session.reloadMs || 1) : 0, heal: session.healEnd > now ? 1 - (session.healEnd - now) / 4000 : 0,
      spread: (Math.tan(spreadFor(w, aiming, Math.hypot(b.vx, b.vz), b.stance, !b.grounded)) / Math.tan((this.fov * Math.PI) / 360)) * (window.innerHeight / 2),
      blocked: this.blocked, aiming, stance: input.stance, watching: target ? target.name : null, fps: this.fps, ping: net.ping,
    };
    useGame.getState().set({ hud });
  }
}
const tmp = new V(), tmp2 = new V(), tmp3 = new V(), hand = new V();
const BIG = new Set<WeaponId>(["shotgun", "auto12", "sniper", "scout", "magnum"]);
const STILL: Pose = { vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: FLAG.GROUND, stance: 0, weapon: "rifle", alive: true };
