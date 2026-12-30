import * as THREE from "three";
import { spareOf,
  BOARDS, BOON_LASTS_MS, STATION_REACH, WIND_MS, atStation, hasPerk, isWaves, offerAt, type Wallet,
  BREATH_S, BTN, CRATE, FLARE_REACH, atButton, buttonOf, nextBack, crateY, flareAt, DOOR, FLAG, HEAL_MS, MODE, PICKUP_RANGE, REVIVE_MS, REVIVE_RANGE, RIDE_RANGE, THROWS, VEHICLES, WEAPONS, canReach, canUseDoor, seatAt, byRank, clamp, clockText, dayAt, dayOf, hasNight, BOOMS, goalOf, LADDER, MAPS, rulesOf, heightOf, lerp, pelletDirs, heatNow, heatUp, recoilOf, flightAt, shotOrigin, smoothstep, EMOTE_S, type ResultMsg, spreadFor, stanceOf, dialZoom, nextMark, turnDial, submerged, wrapAngle, zoomFov, WATER_LEVEL, isMapSize, mapKey, MAX_HP, SIGHTS,
  hasLamps, hasZombies, sees, hitZombie, behind, sirenOn, stepNoise, STAB_REACH, SLASH_MS, inKnifeReach, Z, ZK, Z_GIVEN_MS, Z_HEAR, Z_NOTICE, DARK, SUNRISE, type DropWhat, type Daytime, type FireMsg, type MapId, type MapSize, type Phase, type SightId, type VehicleKind, type WeaponId,
} from "@dropzone/shared";
import { nextHeld, throwables, type Held } from "@/lib/throwables";
import { mapImage } from "@/components/hud/mapImage";
import { canRecall, fallenMates, net, type NetPlayer, type NetState } from "@/lib/net";
import { EMPTY_HUD, useGame, type Hud, type Use } from "@/stores/game";
import { isTouch } from "@/lib/device";
import { inLobby, lineup, standing } from "@/lib/lineup";
import { Wedge } from "./world/wedge";
import { qualitySpec, useSettings, type Quality } from "@/stores/settings";
import { sfx } from "./audio";
import { TEAM_BANDS } from "./characters/parts";
import { holderOf, roster } from "@/lib/sides";
import { OWN, Soldier, type Pose, type Seat, type View } from "./characters/soldier";
import { Effects, SmokeView, makeHoldMark, makeZoneWall } from "./effects/effects";
import { NadeView } from "./effects/grenades";
import { dial, eye, glass as rim } from "./systems/glass";
import { numberOf, setPin } from "./systems/pins";
import { mateBadge } from "./effects/badge";
import { input, type Action } from "./systems/input";
import { session, type Car, type CarPose } from "./systems/session";
import { PlaneView } from "./vehicles/plane";
import { VehicleView } from "./vehicles/vehicles";
import { makeDoors } from "./world/doors";
import { Post } from "./effects/post";
import { makeEnvironment, makeSky, makeWater, paintSky, time, UNDER } from "./world/env";
import { LootView } from "./world/loot";
import { HAUNTED, aimDay, aimHaunt, daylight, paintDay } from "./world/day";
import { WaveView } from "./world/waves";
import { hangLamps, type Lamps } from "./world/lamps";
import { NightLights, type Beacon, type Beam } from "./world/nightlights";
import { fetchWorld } from "./world/fetchWorld";
import { makeStructures, surfacesOf } from "./world/structures";
import { makeGrass, makeTerrain } from "./world/terrain";
import { breathe, earlyTextures, groundMask, heightTexture, loadTextures } from "./world/textures";
import { shagsOf, dye } from "./characters/ghillie";
import { ZombieView } from "./characters/zombies";
import { DropView } from "./vehicles/drops";
import { TowerView, blink } from "./world/recallTowers";
import { StageView, lineUp, type Place } from "./world/stage";
import { HAZE, SUN_DIR, applyTheme, clearStage, themeOf, type Theme } from "./world/themes";
import { makeVegetation } from "./world/vegetation";

const V = THREE.Vector3;
const FOV = 62;
/** How far a gun can reach before something is in its way. */
const free = (o: THREE.Vector3, d: THREE.Vector3, max: number) => session.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, max, false);
/** Everything that belongs to one map and goes away with it. */
interface Built {
  /** map and size in one word */
  key: string; waves: WaveView | null; lamps: Lamps | null; theme: Theme; group: THREE.Group; env: THREE.WebGLRenderTarget; own: { dispose(): void }[];
  veg: ReturnType<typeof makeVegetation>; grass: ReturnType<typeof makeGrass> | null; structures: { update(x: number, z: number, zoom?: number): void; setWeak(id: number, gone: boolean): void }; doors: ReturnType<typeof makeDoors>; shags: ReturnType<typeof shagsOf>;
}

export class Engine {
  private q;
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private lights!: NightLights; private horde: ZombieView | null = null;
  /** time of day in a match that has one, and the moment the shadows were last turned to */
  private day: Daytime | null = null; private turned = -1; private beams: Beam[] = []; private lit: { x: number; y: number; z: number }[] = []; private told2 = 0;
  /** share of the match to show instead of the real one, for looking at a time of day */
  dayTest: number | null = null;
  private sky!: THREE.Mesh;
  private built: Built | null = null;
  private building: string | null = null;
  private post: Post | null = null;
  private loot!: LootView;
  private fx = new Effects();
  private drops!: DropView; private towers!: TowerView; private stage = new StageView();
  private wall = makeZoneWall(); private round = 0;
  private hold = makeHoldMark(); private heldBy = -1; private holdAt = 0; private leader = ""; private ends = 0;
  private smoke = new SmokeView(); private nades!: NadeView; private cars!: VehicleView; private plane!: PlaneView;
  private actors = new Map<string, Soldier>();
  private touch = isTouch();
  private tick = 0;
  /** Frames per second the host should aim for; 0 follows the display. */
  target = 0;
  private steady = false;
  /** seconds left in which the frame rate says nothing, and what they are counted from: a new map or stage of the match has to settle first */
  private settling = 0; private moment = "";
  private ready = false;
  private dead = false;

  private camDist = 2.7; private camSide = 0.55; private stepY = 0; private punch = 0; private recoil = 0; private fov = FOV;
  private nextFire = 0; private shotSeq = 0; private dryAt = 0; private lastWeapon: WeaponId = "fists"; private reloadAsked = 0;
  private hudAt = 0; private watch = ""; private frames = 0; private fpsAt = 0; private fps = 60; private slow = 0; private scale = 1; private best = 1; private raised = false; private lastCount = 9; private lastStage = "";
  /** heading of the vehicle last frame, to turn the view along with it */
  private rideYaw: number | null = null;
  /** auto scope: raised by the trigger, and whether a shot waits for the glass to come up */
  private autoOn = false; private autoShot = false;
  private cookAt = 0; private cooking = false;
  /** what is in the hand instead of the gun, the kind thrown last, and the presses since the gun was put away */
  private held: Held | null = null; private lastHeld: Held = "frag"; private heldTurn = 0; private windUp = false; private letUp = false;
  private threwAt = 0; private power = 0; private warned = -1; private wasShrinking = false;
  private aimHit = new V(); private blocked = false;
  /** 0 over the shoulder, 1 with the eye at the sight */
  private sightT = 0; private through = false; private sighted = false;
  /** breath left to hold, 0..1, and whether it ran out and has to come back first */
  private puff = 0;
  private breath = 1; private winded = false; private calm = 1; private swayX = 0; private swayY = 0; private shake = 0;
  private lagX = 0; private lagY = 0; private yaw0 = 0; private pitch0 = 0;

  constructor(private gl: THREE.WebGLRenderer, private scene: THREE.Scene, private cam: THREE.PerspectiveCamera, quality: Quality, private onFail: (e: unknown) => void) {
    this.q = qualitySpec(quality);
  }

  async load() {
    const { gl, scene, q } = this;
    // Asking for errors makes the page wait for every shader. Only worth it while working on them.
    gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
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
    this.lights = new NightLights(this.touch || !q.post); scene.add(this.lights.group);
    this.loot = new LootView(); this.nades = new NadeView(); this.cars = new VehicleView(q.shadow > 0); this.plane = new PlaneView(); this.drops = new DropView(q.shadow > 0); this.towers = new TowerView(q.shadow > 0); scene.add(this.drops.group, this.towers.group, this.stage.group);
    scene.add(this.sun, this.sun.target, this.hemi, this.sky, this.loot.group, this.fx.group, this.wall.mesh, this.hold.group, this.smoke.mesh, this.nades.group, this.cars.group, this.plane.group);
    // Someone who joins a room meanwhile gets the map of that room first.
    while (!this.dead && !this.built) if (!(await this.loadMap(this.wanted))) break;
    if (this.dead || !this.built) return;
    this.ready = true;
    input.onAction = (a) => this.action(a);
    session.onDoor = (i, state, sudden) => {
      const d = session.world.map.doors[i]; if (!d) return;
      this.built?.doors.set(i, state, sudden);
      if (sudden || net.state?.phase !== "playing" || Math.hypot(d.x - this.cam.position.x, d.z - this.cam.position.z) > 90) return;
      if (state === DOOR.GONE) { sfx.smash([d.x, d.y + 1, d.z]); this.fx.splinters(d.x, d.y, d.z); } else sfx.door([d.x, d.y + 1, d.z], state === DOOR.OPEN);
    };
    session.onWeak = (id, gone, sudden) => {
      this.built?.structures.setWeak(id, gone);
      const b = session.world.weakAt(id);
      if (!gone || sudden || !b || Math.hypot(b.x - this.cam.position.x, b.z - this.cam.position.z) > 120) return;
      sfx.smash([b.x, b.y, b.z]); this.fx.splinters(b.x, b.y - b.hy, b.z);
    };
    // Two frames so the first visible one is already complete.
    requestAnimationFrame(() => requestAnimationFrame(() => !this.dead && useGame.getState().set({ worldReady: true })));
  }

  /** The map the room is set to, or whichever one is already up. */
  private get wanted(): string { const s = net.state; return s?.map ? mapKey(s.map, s.size) : this.built?.key ?? mapKey(session.mapId, session.size); }

  /**
   * Builds a map next to the one on screen and swaps them when it is complete, pausing between steps so the page
   * keeps responding. If the host picks yet another map meanwhile, the half-built one is thrown away. False when it failed.
   */
  private async loadMap(key: string) {
    const g = useGame.getState(), { gl, scene, q } = this, [name, s] = key.split("-"), id = name as MapId, size: MapSize = isMapSize(s) ? s : "L";
    const step = async (loaded: number) => { g.set({ loaded }); await breathe(); return this.dead || this.wanted !== key; };
    this.building = key;
    g.set({ mapLoading: id, loaded: 0 });
    const group = new THREE.Group(), own: Built["own"] = [];
    const drop = () => { this.building = null; this.junk(group, own); if (!this.dead) g.set({ mapLoading: null }); return true; };
    try {
      earlyTextures(q.tex, q.normals, q.terrainNormals, !!MAPS[id].arena);
      const world = await fetchWorld(id, size, (p) => g.set({ loaded: p * 0.3 })), map = world.map, theme = themeOf(map);
      if (await step(0.3)) return drop();
      const tex = await loadTextures((f) => g.set({ loaded: 0.3 + f * 0.3 }), q.tex, q.normals, q.terrainNormals, surfacesOf(map));
      own.push(tex.walls.d); if (tex.walls.n) own.push(tex.walls.n);
      if (await step(0.6)) return drop();
      const hTex = heightTexture(map, map.grid.n), mask = groundMask(map, map.grid.span, (this.touch ? 1024 : 2048) * (size === "L" || size === "XL" ? 2 : 1));
      own.push(hTex, mask);
      const lamps = hasLamps(id) || map.waves ? hangLamps(map, world) : null;
      if (lamps) own.push(lamps.tex, lamps.pool);
      group.add(makeTerrain(map, tex, mask, q, theme, lamps));
      group.add(makeWater(hTex, map.grid.span, 5000));
      if (await step(0.68)) return drop();
      const parts = makeStructures(map, tex, q.detail, lamps);
      let made = parts.next();
      for (let i = 1; !made.done; made = parts.next(), i++) if (await step(Math.min(0.84, 0.68 + i * 0.015))) return drop();
      const structures = made.value;
      group.add(structures.group);
      const doors = makeDoors(map); group.add(doors.group);
      const veg = makeVegetation(map, tex, q, theme); group.add(veg.group);
      if (await step(0.9)) return drop();
      const grass = q.grass ? makeGrass(map.grid, hTex, mask, Math.round(q.grass * Math.min(1, theme.blades.density)), q.grassRange, theme, lamps) : null;
      if (grass) group.add(grass.mesh);
      const env = makeEnvironment(gl, theme); own.push(env);

      applyTheme(theme);
      if (await step(0.92)) { if (this.built) applyTheme(this.built.theme); return drop(); }
      paintSky(this.sky.material as THREE.ShaderMaterial, theme);
      gl.toneMappingExposure = theme.exposure;
      this.turned = -1; this.day = null; aimDay(null, theme); this.light(theme); this.murk(false, theme);
      this.lights.use(lamps, theme.fog);
      // Made once, on the first map that has a night, so that their shader is ready before the first one rises.
      if (lamps && !this.horde) { this.horde = new ZombieView(); scene.add(this.horde.group); }
      scene.environment = env.texture;
      this.post?.theme(theme);
      const waves = map.waves ? new WaveView(map) : null; if (waves) { scene.add(waves.group); own.push(waves); }
      const old = this.built;
      if (old) { scene.remove(old.group); if (old.waves) scene.remove(old.waves.group); this.junk(old.group, old.own); }
      this.built = { key, waves, lamps, theme, group, env, own, veg, grass, structures, doors, shags: shagsOf(theme, id) };
      this.loot.dye(this.built.shags.ground);
      scene.add(group);
      // Nothing in here ever moves as a whole, so its thousand places are worked out once and not in every frame.
      group.updateMatrixWorld(true); group.updateMatrixWorld = () => {};
      session.mapId = id; session.size = size;
      theme.stage = clearStage(session.world, theme.stage);
      this.clearActors(); this.lastStage = "";
      this.menuCamera(0);
      veg.update(this.cam, true); structures.update(this.cam.position.x, this.cam.position.z);
      // Warm up every shader now rather than on first sight in a match.
      const warm = new Soldier(0); warm.wear(0, 0, this.built.shags.ground); warm.outline(true); scene.add(warm.group);
      gl.setRenderTarget(this.post?.target ?? null);
      const compiled = gl.compileAsync(scene, this.cam).catch(() => {});
      gl.setRenderTarget(null);
      await compiled;
      warm.dispose();
      if (this.dead) return false;
      this.building = null;
      g.set({ loaded: 1, mapReady: key, mapLoading: null });
      // The picture for the small map, drawn while people are still in the lobby and not as the match begins.
      setTimeout(() => { if (!this.dead && this.built?.key === key) mapImage(map); }, 900);
      return true;
    } catch (e) {
      this.building = null;
      if (!this.dead) this.onFail(e);
      return false;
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
    if (want !== this.built?.key && !this.building && (this.settled > 0.35 || net.phase !== "lobby")) void this.loadMap(want);
    const me = s?.players?.get(net.id);
    this.told -= dt;
    if (me && !me.loaded && want === this.built?.key && !this.building && this.told <= 0) { this.told = 1; net.send("loaded", want); }
  }
  private lastWanted = ""; private settled = 0; private told = 0;

  dispose() {
    this.dead = true; this.ready = false;
    input.onAction = null; session.onDoor = session.onWeak = null;
    for (const a of this.actors.values()) a.dispose();
    this.horde?.dispose();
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
    const s = net.state, me = s?.players?.get(net.id), phase = net.phase as Phase;
    this.follow(s, dt);
    // Someone who joined back on another map waits behind the loading screen.
    const result = useGame.getState().result;
    if (!result && this.shown) { this.shown = null; this.stage.close(); }
    const inMatch = !!s && !!me && phase !== "lobby" && !(result && phase === "ended") && mapKey(s.map, s.size) === this.built.key;
    if (this.touch) this.target = inMatch && phase !== "ended" && !useGame.getState().paused && !this.steady ? useSettings.getState().mobileFps : 30;
    this.haunting(dt, !inMatch && !result && !!s?.players && useGame.getState().screen !== "menu" && hasZombies(s) && mapKey(s.map, s.size) === this.built.key);
    if (inMatch) this.match(dt, s, me, phase); else if (s?.players && useGame.getState().screen !== "menu") { const r = useGame.getState().result; if (r) this.party(dt, s, r); else this.lobby(dt, s); } else { this.clearActors(); this.menuCamera(dt); }
    const c = session.cur;
    this.loot.sync(inMatch ? s.loot : undefined, inMatch && me.alive ? hand.set(c.x, c.y + heightOf(c.stance) * 0.6, c.z) : null, `${s?.map}${s?.startAt}`);
    this.loot.update(dt, hand);
    this.nades.update(time.value);
    this.fx.update(dt);
    this.smokeIn = this.smoke.update(inMatch ? s.smokes : undefined, session.renderTime(), this.cam.position);
    // In a royale there is nothing to see until the first circle is drawn.
    this.wall.update(inMatch && s.zone && rulesOf(s).royale && !(s.zone.r > 0.5 && s.zone.nr >= s.zone.r) ? s.zone : null);
    this.hold.update(inMatch ? s.hold : null, inMatch && s.hold?.team >= 0 ? holderOf(roster(s), s.hold.team, net.id)?.color ?? null : null, this.cam);
    this.pins(inMatch ? s : null, me);
    if (!inMatch) { if (!this.haunt) this.horde?.clear(); this.drops.update(dt, undefined, 0, this.cam.position, 1); this.towers.update(undefined, 0, 1); this.cars.clear(); this.plane.group.visible = false; }
    this.built.doors.update(dt); this.built.waves?.update(dt, inMatch && s.wave?.n ? s.wave : null, session.serverNow(), session.world.doors, this.fx);
    // shared follow-ups
    const low = this.cam.position.y < WATER_LEVEL && session.world.map.height(this.cam.position.x, this.cam.position.z) < WATER_LEVEL;
    if (low !== this.under) this.murk(low);
    this.dawn(inMatch ? s : null, dt);
    this.bulbs(inMatch ? s : null);
    if (this.day || this.under) (this.scene.fog as THREE.FogExp2).color.copy(this.under ? tmpC.copy(UNDER).multiply(daylight.tint.value) : HAZE);
    this.carry(dt, inMatch ? s : null);
    this.sky.position.copy(this.cam.position);
    // The box and its contents must move together, so both wait for the same frame.
    if (this.tick++ % this.q.shadowEvery === 0) { this.turnSun(); this.sunFollow(); if (this.q.shadowEvery > 1) this.gl.shadowMap.needsUpdate = true; }
    const { veg, grass, structures } = this.built;
    const zoom = this.through ? Math.tan((FOV * Math.PI) / 360) / Math.tan((this.fov * Math.PI) / 360) : 1;
    this.loot.near(this.cam.position, zoom, this.touch ? 70 : 130); this.built.doors.near(this.cam.position, zoom, this.touch ? 40 : 80);
    veg.update(this.cam, false, zoom); structures.update(this.cam.position.x, this.cam.position.z, zoom);
    if (grass) { grass.aim(this.cam); grass.mesh.visible = !low && this.cam.position.y - session.world.map.height(this.cam.position.x, this.cam.position.z) < 45; }
    this.cam.getWorldDirection(tmp);
    const air = session.cur.mode === MODE.FREEFALL ? 1 : session.cur.mode === MODE.CHUTE ? 0.45 : session.cur.mode === MODE.PLANE ? 0.3 : 0;
    sfx.listener(this.cam.position.x, this.cam.position.y, this.cam.position.z, tmp.x, tmp.y, tmp.z, inMatch && phase === "playing" && me.alive ? air : 0);
    if (this.post) this.post.render(this.scene, this.cam); else this.gl.render(this.scene, this.cam);
  }

  private under = false;
  /** Below the surface nothing further than some twenty metres can be made out. */
  private murk(under: boolean, theme = this.built!.theme) {
    const fog = this.scene.fog as THREE.FogExp2;
    this.under = under;
    fog.color.copy(under ? UNDER : HAZE); fog.density = under ? 0.055 : theme.fog;
    this.sky.visible = !under; this.scene.background = under ? UNDER : null;
    this.light(theme);
    sfx.muffle(under);
  }
  private light(theme = this.built!.theme) { paintDay(this.day, theme, { lift: this.post ? 1 : 1.45, open: this.open, sun: this.sun, hemi: this.hemi, scene: this.scene, sky: this.sky.material as THREE.ShaderMaterial }, this.under, this.haunt ? "lobby" : this.built?.waves ? "mist" : false); }
  /** 1 under the open sky and near a burning lamp, 0 in a dark room. */
  private open = 1; private roofed = false; private feelIn = 0;
  private gloom(dt: number) {
    const lamps = this.built!.lamps; if (!this.day || !lamps || this.day.night < 0.2) { this.open = 1; return; }
    if ((this.feelIn -= dt) <= 0) {
      this.feelIn = 0.2; const { x, y, z } = this.cam.position, W = session.world;
      this.roofed = W.raycast(x, y, z, 0, 1, 0, 7, false) < 7 && [0, 1.57, 3.14, 4.71].filter((a) => W.raycast(x, y, z, Math.sin(a), 0, Math.cos(a), 9, false) < 9).length > 2
        && !lamps.near(x, z).some((l) => !l.street && Math.hypot(l.x - x, l.z - z) < 9 && Math.abs(l.y - y) < 3 && sees(W, x, y, z, l.x, l.y - 0.1, l.z, 0.3));
    }
    // In the hospital rooms are never pitch dark, and with the power on only a little darker than outside.
    const s = this.built!.waves ? net.state : null, roof = !this.built!.waves ? 0 : s?.wave?.power ? 0.85 : 0.35;
    this.open += ((this.roofed ? roof : 1) - this.open) * (1 - Math.exp(-4 * dt));
  }
  /** Lamps go out when the server says they were hit. A new match has all of them back. */
  private bulbs(s: NetState | null) {
    const lamps = this.built!.lamps, n = s?.dark?.size ?? 0; if (!lamps || n === lamps.out.size) return;
    const late = n > lamps.out.size + 8 || !!s && isWaves(s) && session.serverNow() - s.startAt < 1500;
    for (const i of [...lamps.out]) if (!s?.dark.has(String(i))) { lamps.set(i, false); this.lights.set(i, false); }
    if (s) for (const k of s.dark.keys()) {
      const i = Number(k), l = lamps.list[i]; if (!l || lamps.out.has(i)) continue;
      lamps.set(i, true); this.lights.set(i, true);
      const d = this.cam.position.distanceTo(tmp.set(l.x, l.y, l.z)); if (late || d > 160) continue;
      sfx.glass([l.x, l.y, l.z]); if (d < 70) { const at = new V(l.x, l.y, l.z); this.fx.impact(at, new V(l.x, l.y - 1, l.z), 1); this.fx.flash(at, 0.5); }
    }
    lamps.flush();
  }
  /** Where the zombies of the lobby stand, while they are switched on. The lobby is a moonlit night then. */
  private haunt: { x: number; y: number; z: number; yaw: number }[] | null = null;
  private haunting(dt: number, on: boolean) {
    if (!on) { this.haunt = null; return; }
    if (!this.haunt) {
      const { x, z, yaw } = this.built!.theme.stage, W = session.world, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), base = W.groundAt(x, z, 50), eye = [x + fx * 6, base + 1.7, z + fz * 6] as const;
      this.haunt = [];
      // Behind the line of players and to both sides of it, wherever there is room and the camera can see them.
      for (const back of [3, 4.2, 5.6, 7.4, 9.6]) for (let k = -6; k <= 6; k++) {
        const i = (k + 6) * 7 + Math.round(back * 10), left = (k + Math.sin(i * 12.9) * 0.3) * (1.15 + back * 0.09), b = back + Math.sin(i * 7.7) * 0.45; if (this.haunt.length >= 26 || (i * 7) % 5 > 2) continue;
        const px = x + rx * left - fx * b, pz = z + rz * left - fz * b, y = W.groundAt(px, pz, base + 1);
        if (Math.abs(y - base) > 1.2 || !W.clear(px, pz, 0.4, y + 0.3, y + 1.8) || !sees(W, eye[0], eye[1], eye[2], px, y + 1.4, pz, 0.3)) continue;
        this.haunt.push({ x: px, y, z: pz, yaw: Math.atan2(-(eye[0] - px), -(eye[2] - pz)) + Math.sin(i * 3.3) * 0.35 });
      }
    }
    this.horde?.haunt(dt, this.haunt);
  }
  /** The time of day. Everybody reads it off the clock of the room, so it is equally dark for all. */
  private dawn(s: NetState | null, dt: number) {
    const was = this.day;
    this.day = this.haunt ? HAUNTED : s && hasNight(s) ? (this.dayTest !== null ? dayAt(this.dayTest) : s.phase === "ended" && was ? was : dayOf(s, session.serverNow())) : null;
    this.gloom(dt); if (this.day || was) this.light();
    if (was && !this.day) this.turned = -1;
    sfx.night(this.day && !this.under ? daylight.stars.value : 0);
    const me = s?.players.get(net.id);
    // Said once, when it is dark enough to want it.
    if (this.day && me?.alive && s!.phase === "playing" && this.told2 !== s!.startAt && this.day.t < 0.5 && this.day.night > 0.4) { this.told2 = s!.startAt; if (!me.lamp) useGame.getState().toast(this.touch ? `${isWaves(s!) ? "It is dark inside" : "It is getting dark"}. The lamp button turns on your light` : `${isWaves(s!) ? "It is dark inside" : "It is getting dark"}. V turns on your lamp`); }
  }
  /** The sun moves too little in a second to see, but its shadows would shiver if they followed every frame. */
  private turnSun() {
    if (this.haunt) { if (this.turned !== -3) { this.turned = -3; aimHaunt(this.built!.theme.stage.yaw); } return; }
    const at = this.day ? Math.round(this.day.t * 1800) + (this.day.moonlight > 0 ? 1e4 : 0) : -2;
    if (at !== this.turned) { this.turned = at; aimDay(this.day, this.built!.theme); }
  }
  /** Head lamps, headlights, and who stands near a lamp in a house. */
  private carry(dt: number, s: NetState | null) {
    const { beams, lit } = this; beams.length = lit.length = 0;
    if (s && this.day) {
      const from = (x: number, y: number, z: number, yaw: number, pitch: number, own: boolean, car: boolean) => { const c = Math.cos(pitch); beams.push({ x, y, z, dx: -Math.sin(yaw) * c, dy: Math.sin(pitch), dz: -Math.cos(yaw) * c, own, car }); };
      const front = (car: Car, own: boolean) => {
        const c = session.carPose(car), k = car.net.kind, sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), nose = k === "bike" ? 0.75 : k === "buggy" ? 1.5 : 2.05, up = k === "bike" ? 1.02 : k === "buggy" ? 0.72 : 0.92;
        for (const side of k === "bike" ? [0] : [-0.62, 0.62]) from(c.x - sn * nose + cs * side, c.y + up + Math.sin(c.pitch) * nose, c.z - cs * nose - sn * side, c.yaw, c.pitch - 0.06, own, true);
      };
      // A car whose alarm goes blinks, in step with its horn.
      const at = session.serverNow();
      for (const c of session.cars.values()) if (c.net.alarm > at && Math.floor(at / 400) % 2 === 0) front(c, false);
      for (const [id, a] of this.actors) {
        const p = s.players.get(id), own = id === net.id;
        if (!p?.alive || (!a.group.visible && !own)) continue;
        const { x, y, z } = a.group.position, car = p.ride ? session.cars.get(p.ride) : null, st = own ? session.cur.stance : this.stances.get(id) ?? 0;
        if (own || this.cam.position.distanceTo(a.group.position) < 70) { if (own) lit.unshift({ x, y, z }); else lit.push({ x, y, z }); }
        if (!p.lamp) continue;
        if (car && p.seat === 0) {
          front(car, own);
          continue;
        }
        const yaw = own ? input.yaw : session.sample(id)?.yaw ?? p.yaw, pitch = own ? input.pitch : session.sample(id)?.pitch ?? p.pitch, flat = Math.max(0, st - 1) * 0.75 + 0.14;
        // Through a sight the light comes from the eye, so it falls where the weapon points.
        if (own && this.through) from(this.cam.position.x, this.cam.position.y, this.cam.position.z, yaw, pitch, true, false);
        else from(x - Math.sin(yaw) * flat, y + (car ? 1.35 : heightOf(st) - 0.09), z - Math.cos(yaw) * flat, yaw, pitch, own, false);
      }
    }
    if (this.day || beams.length) this.lights.update(dt, beams, lit, this.cam.position, this.gl.domElement.height, this.beacons);
    else if (this.lampsOn) this.lights.update(dt, beams, lit, this.cam.position, this.gl.domElement.height, this.beacons);
    this.lampsOn = !!this.day; this.beacons.length = 0;
    this.loot.shine(this.day?.night ?? 0, performance.now() / 1000, beams.find((b) => b.own && !b.car) ?? null);
  }
  private lampsOn = false;
  /** how deep in smoke the camera is, 0..1 */
  private smokeIn = 0;
  /** Shadow box follows the view and snaps to texels so edges do not crawl. */
  private sunFollow() {
    if (!this.q.shadow) { this.sun.position.copy(SUN_DIR).multiplyScalar(120); return; }
    const r = this.q.shadowRange, texel = (r * 2) / this.q.shadow;
    this.cam.getWorldDirection(tmp); tmp.y = 0; tmp.normalize();
    const c = new V().copy(this.cam.position).addScaledVector(tmp, r * 0.62);
    const { map } = session.world, edge = map.grid.half - 4;
    c.y = Math.max(WATER_LEVEL - 2, map.height(clamp(c.x, -edge, edge), clamp(c.z, -edge, edge)));
    const zA = SUN_DIR, xA = new V(0, 1, 0).cross(zA).normalize(), yA = new V().crossVectors(zA, xA);
    // The grid starts close by: seen from the middle of the map, the smallest turn of the sun would move it by metres.
    const o = tmp3.set(Math.round(c.x / 64) * 64, 0, Math.round(c.z / 64) * 64); c.sub(o);
    const px = Math.round(c.dot(xA) / texel) * texel, py = Math.round(c.dot(yA) / texel) * texel, pz = c.dot(zA);
    this.sun.target.position.copy(o).addScaledVector(xA, px).addScaledVector(yA, py).addScaledVector(zA, pz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, 130);
  }

  /** frames a second before the picture was made less sharp, and what they stay at when that is no help */
  private before = 0; private limit = 0;
  private perf(dt: number, setDpr: (v: number) => void) {
    this.frames++; this.fpsAt += dt;
    if (this.fpsAt < 1) return;
    this.fps = Math.round(this.frames / this.fpsAt); this.frames = 0; this.fpsAt = 0;
    const cfg = useSettings.getState(), goal = this.target || 60;
    if (document.hidden || !useGame.getState().worldReady) return;
    // Every map gets a fresh chance: what was too slow on the last one, or while this one was being prepared, does not count.
    const key = this.built?.key ?? "", moment = `${key} ${net.phase}`;
    if (moment !== this.moment) {
      if (!this.moment.startsWith(`${key} `)) { this.steady = false; this.best = 1; this.raised = false; this.limit = 0; if (this.scale !== 1) { this.scale = 1; setDpr(Math.min(this.q.dpr, window.devicePixelRatio)); } }
      this.moment = moment; this.settling = 6; this.slow = 0;
    }
    if (this.settling > 0) { this.settling--; return; }
    const max = Math.min(this.q.dpr, window.devicePixelRatio);
    if (this.fps > goal * 1.25) return; // the limit just changed
    if (!cfg.adaptive) { if (this.scale !== 1) { this.scale = 1; setDpr(max); } return; }
    // Steps that are hardly seen are taken as soon as frames go missing, the others only for a machine that is well behind.
    const mild = !!this.post && !this.post.eased;
    if (this.limit && this.fps > goal * 0.94) this.limit = this.slow = 0;
    const limited = this.limit > 0 && this.fps > this.limit * 0.85;
    this.slow = this.fps < goal * (mild ? 0.9 : 0.75) ? this.slow + 1 : this.fps > goal * 0.94 ? this.slow - 0.25 : this.slow * 0.5;
    if (this.slow >= 2 && mild) { this.post!.ease(); this.slow = 0; }
    // A blurry picture is only worth it for a machine that is far behind.
    else if (this.slow >= 2 && !limited && this.scale > (this.fps < goal * 0.55 ? 0.56 : 0.71)) {
      if (this.scale > 0.99) this.before = this.fps;
      // Too much again right after going up: this is as sharp as it gets here, and going back and forth would show.
      if (this.raised) this.best = this.scale - 0.15;
      this.scale -= 0.15; this.raised = false; this.slow = 0; setDpr(max * this.scale);
    }
    // As low as it goes and no faster for it: something else sets the pace, such as a battery saver or a window in the background.
    // The picture is sharp again then, and stays so.
    else if (this.slow >= 2 && !limited && this.scale < 0.99 && this.fps < this.before * 1.1) { this.limit = this.fps; this.best = this.scale = 1; this.raised = false; this.slow = 0; setDpr(max); }
    // A phone that is still behind, or has heated up, does better at an even 30 than an uneven 40.
    else if (this.slow >= 3 && isTouch()) { this.steady = true; this.slow = 0; }
    else if (this.slow <= -4 && this.scale < this.best - 0.01) { this.scale = Math.min(1, this.scale + 0.15); this.raised = true; this.slow = 0; setDpr(max * this.scale); }
  }

  // ---------------------------------------------------------------- menu and lobby

  private menuT = 0.9;
  private menuCamera(dt: number) {
    this.menuT += dt * 0.018;
    const a = this.menuT, { x, z, r, y, look } = this.built!.theme.view, off = r * 0.22;
    this.cam.position.set(x + Math.cos(a) * r, y + Math.sin(a * 2.3) * 4, z + Math.sin(a) * r);
    this.setFov(48);
    // look past the subject so it sits right of the menu
    this.cam.lookAt(x + Math.sin(a) * off, look, z - Math.cos(a) * off);
  }

  private lobby(dt: number, s: NetState) {
    const list = lineup(inLobby(s.players.values()), net.id), n = 1 + 2 * Math.max(0, ...list.map((l) => Math.abs(standing(l.place, list.length).side))), { x, z, yaw } = this.built!.theme.stage;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    this.syncActors(list.map(({ p }) => p.id), s);
    const upright = this.cam.aspect < 1, gap = upright ? 0.78 : 1.02;
    const kit: WeaponId[] = ["rifle", "ak", "scar", "sniper", "pdw", "shotgun", "lmg", "dmr", "smg", "auto12"];
    list.forEach(({ p, place }) => {
      const a = this.actors.get(p.id)!, at = standing(place, list.length), o = -at.side * gap, back = Math.abs(o) * 0.22 + at.row * 1.15;
      const px = x + rx * o - fx * back, pz = z + rz * o - fz * back;
      a.group.position.set(px, session.world.groundAt(px, pz, 50), pz);
      a.group.visible = p.connected;
      // Bare-headed, so the person somebody chose can be seen.
      a.wear(OWN, 0);
      a.update(dt, { ...STILL, yaw: yaw - o * 0.07, weapon: kit[p.slot % kit.length], flags: FLAG.GROUND });
    });
    const y = session.world.map.height(x, z), sway = Math.sin(time.value * 0.23) * 0.12;
    // The squad has to fit between the panels of Lobby.tsx: beside the match card and the start button, or above them in a small window.
    const w = window.innerWidth, [left, right] = isTouch() ? [w >= 1024 ? 360 : 312, 12] : w >= 1024 ? [440, 24] : [0, 0], view = 2 * Math.tan((21 * Math.PI) / 180) * this.cam.aspect;
    const free = Math.max(0.25, (w - left - right) / w), dist = clamp((n * 1.02 + 0.5) / (free * view), 4.9, 16);
    const ex = x + fx * dist + rx * (0.6 + sway), ez = z + fz * dist + rz * (0.6 + sway);
    this.cam.position.set(ex, Math.max(y + 1.35, session.world.map.height(ex, ez) + 1.7), ez);
    this.setFov(42);
    // Player cards cover the bottom, so the squad stands a little above the middle.
    if (upright) {
      // A narrow screen: closer together, a wider lens, and never so far back that a wall comes between.
      const want = clamp((n * gap + 0.7) / (2 * Math.tan(Math.PI / 6) * this.cam.aspect), 4, 11), far = Math.max(3, Math.min(want, session.world.raycast(x, y + 1.5, z, fx, 0, fz, want + 0.5) - 0.5));
      this.setFov(60);
      this.cam.position.set(x + fx * far, y + 1.5, z + fz * far); this.cam.lookAt(x, y + 1.5 - far * 0.17, z); return;
    }
    // Whoever is looking stands in the middle of the screen; the squad only moves over as far as the panel on the left needs.
    const half = ((n * 1.02 + 0.3) / 2 / (view * dist)) * w, shift = clamp(half - (w / 2 - left), 0, Math.max(0, (left - right) / 2)), side = (shift / w) * view * dist; this.cam.lookAt(x + rx * side, y + 1.0 - dist * 0.035, z + rz * side);
  }

  /** After a match: the winners on their steps, confetti, and everybody doing whatever they picked. */
  private shown: ResultMsg | null = null; private shownAt = 0; private places: Place[] = [];
  private party(dt: number, s: NetState, r: ResultMsg) {
    const { x, z, yaw } = this.built!.theme.stage, now = performance.now(), W = session.world;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), base = W.groundAt(x, z, 50);
    if (this.shown !== r) {
      this.shown = r; this.shownAt = now;
      const { list, steps } = lineUp(r, (id) => s.players.has(id)); this.places = list;
      this.stage.open(steps, list.map((p) => ({ id: p.id, name: s.players.get(p.id)!.name, color: p.won ? "#ffb35c" : "#f1eee2" })), !!r.winnerId || r.team >= 0);
      this.stage.group.position.set(x, base, z); this.stage.group.rotation.y = yaw;
      if (r.winnerId || r.team >= 0) sfx.party();
    }
    const here = this.places.filter((p) => s.players.has(p.id));
    this.syncActors(here.map((p) => p.id), s);
    let wide = 1.4;
    for (const p of here) {
      const a = this.actors.get(p.id)!, px = x + rx * p.left - fx * p.back, pz = z + rz * p.left - fz * p.back, e = session.emotes.get(p.id), t = e ? (now - e.at) / 1000 : 0;
      // What somebody picked runs once, then winners go back to dancing and the others to applauding. A picked dance goes on.
      const picked = e && (e.k === "dance" || t < EMOTE_S[e.k]), rest = (now - this.shownAt) / 1000 + p.left * 0.03;
      const emote = picked ? { k: e.k, t } : p.won ? { k: "dance" as const, t: rest + 0.3 } : { k: "clap" as const, t: 0.4 + (rest % 2) };
      const y = p.up ? base + p.up : W.groundAt(px, pz, 50);
      a.group.position.set(px, y, pz); a.group.visible = s.players.get(p.id)!.connected;
      a.wear(0, 0); a.outline(false);
      a.update(dt, { ...STILL, yaw: yaw - p.left * 0.08, weapon: "fists", emote });
      this.stage.tag(p.id, p.left, y - base + 2.12, p.back);
      wide = Math.max(wide, Math.abs(p.left) + 0.6);
    }
    this.stage.update(dt, this.gl.domElement.height);
    // The results lie over the left half, or over the lower half of an upright phone. See Results.tsx.
    const w = window.innerWidth, upright = this.cam.aspect < 1, panel = upright ? 0 : Math.min(isTouch() ? 0.5 * w : 620, 0.5 * w), fov = upright ? 52 : 40;
    const view = 2 * Math.tan((fov * Math.PI) / 360) * this.cam.aspect, free = (w - panel) / w, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const went = calm ? 1 : smoothstep(0, 2.6, (now - this.shownAt) / 1000), sway = calm ? 0 : Math.sin(time.value * 0.3) * 0.1, ang = (1 - went) * 0.55 + sway;
    const ax = fx * Math.cos(ang) + rx * Math.sin(ang), az = fz * Math.cos(ang) + rz * Math.sin(ang), eye = base + 1.75;
    const want = clamp((wide * 2 + 0.9) / (free * view), upright ? 6.2 : 5.6, 15) * (1 + (1 - went) * 0.3), dist = Math.max(3.2, Math.min(want, W.raycast(x, eye, z, ax, 0, az, want + 0.5) - 0.5));
    const ex = x + ax * dist, ez = z + az * dist, side = (panel / 2 / w) * view * dist;
    this.cam.position.set(ex, Math.max(eye, W.map.height(ex, ez) + 0.8), ez); this.setFov(fov);
    // Aiming past the stage on the panel's side moves it into the free half.
    const sx = -az, sz = ax; this.cam.lookAt(x + sx * side, base + (upright ? 1.2 - dist * 0.27 : isTouch() ? 0.92 : 1), z + sz * side);
  }

  /**
   * Whose body is needed at all: with fifty bots on an island most of them are far behind the haze, where nobody could see them.
   * Someone who already has a body keeps it a little longer, so that nobody at the edge gets a new one every moment.
   */
  private around(ids: string[], s: NetState) {
    if (ids.length <= 12) return ids;
    const c = this.cam.position, me = s.players.get(net.id)!, near = this.q.view * 1.05;
    return ids.filter((id) => { const p = s.players.get(id)!; return id === net.id || id === this.watch || p.lead === net.id || me.lead === id || (!(p.flags & FLAG.PLANE) && Math.hypot(p.x - c.x, p.z - c.z) < near * (this.actors.has(id) ? 1.1 : 1)); });
  }
  /** Whom somebody who is out can watch: team mates first. The first one picked is whoever is nearest, so that it goes on where it ended. */
  private others(s: NetState, ids: string[], near = true) {
    const me = s.players.get(net.id), teams = rulesOf(s).teams, c = this.cam.position, live = ids.map((id) => s.players.get(id)!).filter((p) => p.alive);
    const far = (p: NetPlayer) => (teams && me && p.team === me.team ? 0 : 1e6) + (near ? Math.hypot(p.x - c.x, p.z - c.z) : 0);
    return live.sort((a, b) => far(a) - far(b)).map((p) => p.id);
  }
  private wedge = new Wedge();
  private syncActors(ids: string[], s: NetState) {
    // Everyone wears the outfit they picked; team matches give both sides one colour of armband and helmet stripe.
    const band = (p: NetPlayer) => (rulesOf(s).teams ? TEAM_BANDS[p.team] ?? 8 : p.slot < 10 ? p.slot : 8);
    for (const [id, a] of this.actors) { const p = s.players.get(id); if (!ids.includes(id) || !p || a.look !== p.look || a.woman !== p.woman || a.band !== band(p)) { a.dispose(); this.actors.delete(id); } }
    for (const id of ids) if (!this.actors.has(id)) {
      const p = s.players.get(id)!, a = new Soldier(p.look, band(p), this.q.shadow > 0, this.touch && !this.q.shadow, p.woman);
      a.onStep = () => this.footstep(id, a);
      this.actors.set(id, a); this.scene.add(a.group);
    }
  }
  private clearActors() { for (const a of this.actors.values()) a.dispose(); this.actors.clear(); }
  private footstep(id: string, a: Soldier) {
    const s = net.state; if (!s || s.phase !== "playing") return;
    const p = a.group.position, self = id === net.id, d = p.distanceTo(this.cam.position);
    if (d > 40) return;
    if (session.world.map && (self ? session.ride : net.state?.players.get(id)?.ride)) return;
    const hard = p.y - session.world.map.height(p.x, p.z) > 0.05, fl = self ? this.selfFlags() : session.sample(id)?.flags ?? 0;
    if (fl & FLAG.SWIM) { if (p.y > -2) { sfx.swim(self ? null : [p.x, 0, p.z]); this.fx.splash(p.x - Math.sin(a.group.rotation.y) * 0.5, p.z - Math.cos(a.group.rotation.y) * 0.5, 0.35); } return; }
    if (p.y < WATER_LEVEL - 0.12) { sfx.swim(self ? null : [p.x, 0, p.z], true); if (d < 25) this.fx.splash(p.x, p.z, 0.3); return; }
    if (fl & (FLAG.CROUCH | FLAG.PRONE)) return;
    sfx.step(self ? null : [p.x, p.y, p.z], hard, !!(fl & FLAG.SPRINT));
    if (!hard && fl & FLAG.SPRINT && d < 25) this.fx.dust(p.x, p.y, p.z, 2);
  }

  // ---------------------------------------------------------------- match

  private selfFlags() {
    const c = session.cur, b = this.buttons, now = performance.now();
    if (session.ride) return FLAG.RIDE | FLAG.CROUCH | FLAG.GROUND | (session.seat && b & BTN.AIM ? FLAG.AIM : 0) | (session.reloadEnd > now ? FLAG.RELOAD : 0) | (session.healEnd > now ? FLAG.HEAL : 0);
    if (c.swim) return FLAG.SWIM | (c.down ? FLAG.DOWN : 0) | (b & BTN.SPRINT && b & BTN.FWD ? FLAG.SPRINT : 0);
    if (c.down) return FLAG.DOWN | FLAG.PRONE | (c.grounded ? FLAG.GROUND : 0);
    if (c.climb) return FLAG.CLIMB;
    return (session.busyEnd > now ? FLAG.BUSY : 0) | (c.stance > 1.5 ? FLAG.PRONE : c.stance > 0.5 ? FLAG.CROUCH : 0) | (c.vault > 0 ? FLAG.VAULT : 0) | (b & BTN.AIM ? FLAG.AIM : 0) | (b & BTN.SPRINT && b & BTN.FWD && !(b & (BTN.AIM | BTN.CROUCH | BTN.PRONE)) ? FLAG.SPRINT : 0) | (c.grounded ? FLAG.GROUND : 0)
      | (session.reloadEnd > now ? FLAG.RELOAD : 0) | (session.healEnd > now ? FLAG.HEAL : 0) | (c.mode === MODE.FREEFALL ? FLAG.FREEFALL : 0) | (c.mode === MODE.CHUTE ? FLAG.CHUTE : 0);
  }
  private buttons = 0;
  /** Hands are free to use a weapon. */
  private get armed() { const c = session.cur; return c.mode === MODE.GROUND && !c.down && !c.climb && !c.swim && !(session.ride && session.seat === 0) && session.busyEnd < performance.now(); }
  private get weapon(): WeaponId { const i = useGame.getState().inv; return i?.slots[i.active]?.w ?? "fists"; }

  private match(dt: number, s: NetState, me: NetPlayer, phase: Phase) {
    const g = useGame.getState(), now = performance.now(), play = phase === "playing";
    const ids = [...s.players.values()].filter((p) => p.inMatch).map((p) => p.id);
    this.syncActors(this.around(ids, s), s); this.wedge.aim(this.cam, 0.15);
    if (phase !== this.lastStage) { this.lastStage = phase; this.watch = ""; this.nextFire = 0; this.lastCount = 9; this.recoil = 0; this.stepY = session.cur.y; }
    if (phase === "countdown") { const c = Math.ceil((s.startAt - session.serverNow()) / 1000); if (c !== this.lastCount && c >= 0 && c <= 3) sfx.count(c === 0); this.lastCount = c; }

    this.warnZone(s, play); this.warnHold(s, me, play); this.warnRace(s, me, play);

    // local player
    const alive = me.alive, car = alive && session.ride ? session.cars.get(session.ride) ?? null : null, armed = this.armed;
    if (car || session.cur.down) { if (car) input.stand(); if (session.cur.down || session.seat === 0) { input.aim = false; this.putAway(); } }
    session.board(); session.tow();
    this.autoAim(now, armed && alive && play && input.locked);
    let k = 1;
    const c0 = session.cur;
    if (alive && play) {
      input.runUp(!session.cur.swim && !session.cur.down && !session.ride);
      this.buttons = input.locked || input.mapping ? input.buttons : input.stanceBits; // stay down while the menu is open
      if (session.healEnd > now) this.buttons |= BTN.SLOW;
      if (this.autoOn) this.buttons |= BTN.AIM;
      // holding fire breaks sprint
      if (input.fire && c0.mode === MODE.GROUND) this.buttons &= ~BTN.SPRINT;
      k = session.predict(dt, this.buttons, input.yaw, input.pitch);
    } else this.buttons = 0;
    let pose: CarPose | null = null;
    if (car) { pose = session.carPose(car, k); session.sit(pose, car.def); this.steerView(dt, now, pose); } else this.rideYaw = null;
    if (session.jolt > 1.5) { sfx.crash(session.jolt, null); this.shake = Math.min(0.14, this.shake + session.jolt * 0.012); }
    session.jolt = 0;
    // A vehicle's pose already carries the correction.
    const a = session.prev, b = session.cur, e = car ? NONE : session.err;
    const px = lerp(a.x, b.x, k) + e.x, py = lerp(a.y, b.y, k) + e.y, pz = lerp(a.z, b.z, k) + e.z;
    // stairs move in jumps; the eye does not
    this.stepY = b.grounded && Math.abs(py - this.stepY) < 0.9 ? lerp(this.stepY, py, 1 - Math.exp(-18 * dt)) : py;

    this.water(b, px, pz, alive && play);
    const aboard = alive && b.mode === MODE.PLANE;
    this.plane.update(dt, s.flight, session.serverNow(), this.cam.position, aboard);
    this.drops.update(dt, s.drops, session.serverNow(), this.cam.position, this.gl.domElement.height); this.towers.update(s.towers, session.serverNow(), this.gl.domElement.height);
    this.signals(s, session.serverNow());
    this.cars.update(dt, k, this.cam.position, this.fx, 0.16);
    // remote players
    for (const id of ids) {
      if (id === net.id) continue;
      const actor = this.actors.get(id); if (!actor) continue;
      const p = session.sample(id);
      if (!p || p.flags & FLAG.PLANE) { actor.group.visible = false; continue; }
      // Out of the picture and too far off for a shadow or a step to matter.
      if (Math.hypot(p.x - this.cam.position.x, p.z - this.cam.position.z) > 45 && !this.wedge.sees(p.x, p.z, 4)) { actor.group.visible = false; continue; }
      actor.group.visible = true;
      const q = s.players.get(id)!, on = q.ride && p.flags & FLAG.RIDE ? session.cars.get(q.ride) : null;
      actor.wear(q.vest, q.lid, this.shag(q.suit, p.y, actor));
      const wet = !!(p.flags & FLAG.SWIM);
      if (wet !== this.wetOnes.has(id)) { if (wet) this.wetOnes.add(id); else this.wetOnes.delete(id); if (this.cam.position.distanceTo(tmp.set(p.x, 0, p.z)) < 90) { sfx.splash([p.x, 0, p.z], wet ? 5 : 1); this.fx.splash(p.x, p.z, wet ? 1 : 0.5); } }
      if (on) {
        const c = session.carPose(on, k);
        actor.group.position.set(...seatAt(c, on.def, q.seat));
        actor.update(dt, { ...STILL, yaw: q.seat ? p.yaw : c.yaw, pitch: p.pitch, flags: p.flags, weapon: q.held ? "fists" : p.weapon, held: q.held || null, cook: q.cook, alive: p.alive, ride: seatPose(on.net.kind, q.seat, c) });
        continue;
      }
      actor.group.position.set(p.x, p.y, p.z);
      actor.update(dt, { vx: p.vx, vy: p.vy, vz: p.vz, yaw: p.flags & FLAG.CLIMB ? this.ladderYaw(p.x, p.z, p.yaw) : p.yaw, pitch: p.pitch, flags: p.flags, stance: this.ease(id, p.flags, dt), tilt: p.flags & FLAG.PRONE ? session.world.tilt(p, p.yaw) : 0, weapon: q.held ? "fists" : p.weapon, held: q.held || null, cook: q.cook, alive: p.alive, room: actor.group.position.distanceToSquared(this.cam.position) < 3600 * (FOV / this.fov) ** 2 ? free : undefined });
    }

    this.horde?.update(dt, this.cam.position, this.fx, s.bodies);
    this.markAllies(s, ids, me);

    // camera
    const spectating = !alive && now - session.deathAt > 2600;
    if (spectating && phase !== "lobby") {
      if (!s.players.get(this.watch)?.alive || !ids.includes(this.watch)) this.watch = this.others(s, ids)[0] ?? this.watch;
    }
    const watch = spectating && this.watch ? this.actors.get(this.watch) : null;
    const chase = pose && car && !(this.buttons & BTN.AIM) ? car.def : null;
    const focus = watch ? watch.group.position : chase ? tmp2.set(pose!.x, pose!.y, pose!.z) : tmp2.set(px, this.stepY, pz);
    const cr = watch ? this.stances.get(this.watch) ?? 0 : b.stance, mode = watch ? MODE.GROUND : b.mode;
    const w = WEAPONS[this.weapon], sight = w.sight, glass = SIGHTS[sight], power = this.powerOf(w), cfg = useSettings.getState(), full = this.cam.aspect < 1 ? FOV + 14 : FOV, aiming = alive && play && !!(this.buttons & BTN.AIM) && armed && w.id !== "fists";
    dial.at = Math.abs(dial.to - dial.at) < 0.01 ? dial.to : lerp(dial.at, dial.to, 1 - Math.exp(-14 * dt));
    // A scope comes away from the eye to reload. The small sights stay up, or stay over the shoulder if the player prefers.
    this.through = aiming && session.healEnd < now && (glass.tube ? session.reloadEnd < now : cfg.sightView === "sight");
    this.sightT = clamp(this.sightT + (this.through ? dt / 0.2 : -dt / 0.13), 0, 1);
    const scoped = this.through && glass.tube && this.sightT > 0.6 && this.camReal < 0.5, sighted = this.through && !glass.tube && this.sightT > 0.75 && this.camReal < 0.5;
    const flip = scoped !== this.scoped || sighted !== this.sighted;
    this.scoped = scoped; this.sighted = sighted;
    input.zoom = this.through && power >= 2 ? Math.min(1, 1.6 / power) * cfg.scopeSensitivity : 1;
    this.breathe(dt, w, power, b);
    this.puff -= dt; if (alive && b.worn > 0.7 && b.mode === MODE.GROUND && !b.swim && !session.ride && this.puff <= 0) { sfx.pant((b.worn - 0.7) / 0.3); this.puff = 1.5 - b.worn * 0.35; }
    rim.x = clamp(this.lagX * 70 + this.swayX * 260, -6, 6); rim.y = clamp(-this.lagY * 70 - this.swayY * 260 + this.recoil * 60, -6, 8); rim.kick = Math.min(0.12, this.shake * 3);
    if (alive && play) this.assist(dt, s, ids, me, w, aiming, full);
    this.settle(dt, now, w, alive && play);
    this.recoil *= Math.exp(-7 * dt);
    this.punch *= Math.exp(-12 * dt);
    this.shake *= Math.exp(-13 * dt);
    this.placeCamera(dt, focus, cr, aiming, mode, !alive, this.through, chase ? chase.half[2] : 0);
    this.setFov(lerp(this.fov, aiming ? zoomFov(FOV, this.through ? power : Math.min(power, 1.6)) : full + (chase ? Math.min(9, Math.abs(pose!.speed) * 0.3) : this.buttons & BTN.SPRINT && b.grounded ? 3 : 0) + (mode === MODE.FREEFALL ? 10 : 0), 1 - Math.exp(-13 * dt)));

    // own body
    const mine = this.actors.get(net.id);
    if (mine) {
      mine.group.position.set(px, this.stepY, pz);
      // Up close the body gives way to arms and weapon held to the eye; behind a scope there is only the glass.
      const close = this.through && this.camReal < 0.5;
      mine.group.visible = !aboard && this.camReal > 0.75 || (close && !(scoped && this.sightT > 0.9));
      mine.firstPerson(close);
      const rate = 1 / Math.max(dt, 1 / 240), follow = 1 - Math.exp(-14 * dt);
      this.lagX = lerp(this.lagX, clamp(wrapAngle(input.yaw - this.yaw0) * rate * -0.012, -0.06, 0.06), follow); this.lagY = lerp(this.lagY, clamp((input.pitch - this.pitch0) * rate * -0.012, -0.05, 0.05), follow);
      this.yaw0 = input.yaw; this.pitch0 = input.pitch;
      const view: View = { pos: this.cam.position, quat: this.cam.quaternion, t: close ? smoothstep(0, 1, this.sightT) : 0, sight, lagX: this.lagX, lagY: this.lagY };
      mine.wear(me.vest, me.lid, this.shag(me.suit, this.stepY, mine));
      mine.outline(play && alive && !close && !session.ride);
      const seat = car && pose ? seatPose(car.net.kind, session.seat, pose) : null, still = seat ? 0 : 1;
      mine.update(dt, { ride: seat, cook: this.cooking, held: this.held, vx: b.vx * still, vy: b.vy, vz: b.vz * still, yaw: !alive ? me.yaw : seat && session.seat === 0 ? pose!.yaw : b.climb ? this.ladderYaw(b.x, b.z, input.yaw) : input.yaw + (close ? this.swayX : 0), pitch: input.pitch, flags: this.selfFlags(), stance: b.stance, tilt: b.stance > 1 && !seat ? session.world.tilt(b, input.yaw) : 0, weapon: this.held ? "fists" : this.weapon, alive, room: free }, view);
    }
    if (!alive || !play) input.onTarget = false;
    if (alive && play) { this.findAim(s, ids, b); this.throwing(now, mine, armed); this.shooting(now, w, mine, px - e.x, py - e.y, pz - e.z, armed); } else { this.putAway(); }
    input.clicked = false;

    this.showHand(); session.flyNades(dt);
    for (const { by, f } of session.thrown) {
      const actor = by === net.id ? null : this.actors.get(by), h = actor?.itemAt(); if (!actor) continue;
      if (h) f.off = [h.x - f.n.x, h.y - f.n.y, h.z - f.n.z];
      actor.toss();
    }
    session.thrown.length = 0;
    // The own strike was shown when the key went down.
    for (const [by, k] of session.cuts) { const actor = this.actors.get(by); if (!actor || (by === net.id && k === "slash")) continue; actor.knife(k); const { x, y, z } = actor.group.position; sfx.knife(by === net.id ? null : [x, y + 1.3, z], k === "stab"); }
    session.cuts.length = 0;
    for (const m of session.booms) {
      const d = this.cam.position.distanceTo(tmp.set(m.x, m.y, m.z));
      this.fx.explode(m.x, m.y, m.z, m.k); sfx.boom([m.x, m.y + 0.5, m.z], d, m.k !== "frag"); this.lights.flash(m.x, m.y + 2, m.z, m.k === "frag" ? 9 : 14, m.k === "frag" ? 420 : 900);
      this.shake = Math.min(0.16, this.shake + 0.15 * Math.max(0, 1 - d / 48));
    }
    session.booms.length = 0;
    for (const id of s.smokes.keys()) if (!this.hissed.has(id)) { this.hissed.add(id); const c = s.smokes.get(id)!; if (session.serverNow() - c.at < 2000) sfx.hiss([c.x, c.y, c.z]); }

    // other people's shots
    for (const m of session.shots) {
      const actor = this.actors.get(m.id), from = actor && actor.group.visible ? actor.muzzleWorld(new V()) : new V(...m.o);
      actor?.shoot();
      const d = from.distanceTo(this.cam.position);
      sfx.shot(m.w, [from.x, from.y, from.z], d);
      if (m.w !== "fists") { this.fx.flash(from, BIG.has(m.w) ? 0.75 : 0.45); this.lights.flash(from.x, from.y, from.z, BIG.has(m.w) ? 3.4 : 2.4, 110); }
      m.k.forEach((kind, i) => { const to = new V(m.e[i * 3], m.e[i * 3 + 1], m.e[i * 3 + 2]); if (m.w !== "fists") this.fx.tracer(from, to); if (kind) { this.fx.impact(to, from, kind); if (i === 0 && to.distanceTo(this.cam.position) < 40) sfx.impact([to.x, to.y, to.z], kind === 2); } });
    }
    session.shots.length = 0;

    if (flip || now - this.hudAt > 90) { this.hudAt = now; this.pushHud(s, me, phase, w, aiming, watch ? this.watch : null, g.hud); }
  }

  private wet = false; private sunk = false; private wetOnes = new Set<string>();
  /** Sound and spray when this player goes in, under and comes up again. */
  private water(b: typeof session.cur, x: number, z: number, on: boolean) {
    const wet = on && b.swim && !session.ride, sunk = wet && submerged(b);
    if (wet !== this.wet) { this.wet = wet; input.stand(); if (on) { sfx.splash(null, wet ? Math.max(1, -b.vy) : 1); this.fx.splash(x, z, wet ? 1 : 0.5); } }
    if (sunk !== this.sunk) { this.sunk = sunk; if (!sunk && on) { if (b.air < BREATH_S * 0.6) sfx.gasp(); this.fx.splash(x, z, 0.5); } else if (sunk) sfx.splash(null, 1); }
  }

  private hissed = new Set<string>();
  private beacons: Beacon[] = []; private heard = new Map<string, number>();
  /** What calls for attention: flares, the crate of the night and car alarms. Everybody sees and hears them at the same moment, because it all follows the clock of the room. */
  private signals(s: NetState, now: number) {
    const cam = this.cam.position, turn = (id: string, n: number) => { const was = this.heard.get(id); this.heard.set(id, n); return was !== n; };
    s.flares.forEach((f, id) => {
      const q = flareAt(f, now); if (!q) return;
      if (turn(`f${f.at}:${id}`, 1) && now - f.at < 1500) sfx.flare([f.x, f.y + 1.6, f.z], Math.hypot(cam.x - f.x, cam.z - f.z));
      const flicker = 0.9 + 0.1 * Math.sin(now / 37) * Math.sin(now / 61);
      this.beacons.push({ x: f.x, y: q.y, z: f.z, tone: FLARE, size: q.light ? 3.4 * (0.3 + 0.7 * q.light) : 0.8, power: 30 * q.light * flicker, reach: Math.hypot(FLARE_REACH, q.y - f.y) + 14 });
    });
    s.drops.forEach((d, id) => {
      if (!d.lit) return;
      if (now >= d.lit) {
        // Whatever was left in it burns.
        const k = 1 - (now - d.lit) / 45000; if (k <= 0) return;
        if (Math.random() < 0.4) this.fx.fumes(d.x, d.y + CRATE.h * 0.8, d.z, k, true);
        this.beacons.push({ x: d.x, y: d.y + CRATE.h + 0.8, z: d.z, tone: FLARE, size: 2 * k, power: 7 * k * (0.8 + 0.2 * Math.sin(now / 53) * Math.sin(now / 91)), reach: 30 });
        return;
      }
      const y = crateY(d, now); if (y === null) return;
      this.beacons.push({ x: d.x, y: y + CRATE.h + (now < d.land ? 0.4 : 1.1), z: d.z, tone: CRATE_LIGHT, size: 2.6 + 0.5 * Math.sin(now / 500), power: 9, reach: 46 });
      if (sirenOn(d, now) && turn(`d${id}`, Math.floor(now / 2600)) && cam.distanceTo(tmp.set(d.x, d.y, d.z)) < 340) sfx.siren([d.x, d.y + 1, d.z]);
    });
    // A tower that calls somebody back: red light on the ground around it at night, and a siren.
    s.towers.forEach((t, id) => {
      if (now >= t.until) return;
      const k = blink(t.until, now); if (k > 0.02) this.beacons.push({ x: t.x, y: t.y + 9, z: t.z, tone: RECALL_RED.clone().multiplyScalar(k), size: 2.4 * k, power: 16 * k, reach: 60 });
      if (turn(`t${id}`, Math.floor((t.until - now) / 2600)) && cam.distanceTo(tmp.set(t.x, t.y, t.z)) < 420) sfx.siren([t.x, t.y + 12, t.z]);
    });
    for (const c of session.cars.values()) if (c.net.alarm > now && turn(`c${c.id}`, Math.floor(now / 800)) && cam.distanceTo(tmp.set(c.net.x, c.net.y, c.net.z)) < 260) sfx.horn([c.net.x, c.net.y + 0.8, c.net.z]);
  }
  /** The view turns with the vehicle, and drifts back to where it is heading when the driver leaves it alone. */
  private steerView(dt: number, now: number, p: CarPose) {
    if (this.rideYaw === null) { this.rideYaw = p.yaw; if (session.seat === 0) { input.yaw = p.yaw; input.pitch = -0.14; } return; }
    input.yaw += wrapAngle(p.yaw - this.rideYaw); this.rideYaw = p.yaw;
    if (session.seat || p.speed < 2.5 || now - input.looked < 1500) return;
    const r = 1 - Math.exp(-2.4 * dt);
    input.yaw += wrapAngle(p.yaw - input.yaw) * r; input.pitch = lerp(input.pitch, -0.14, r);
  }
  /** Someone on a ladder faces it, wherever they look. */
  private ladderYaw(x: number, z: number, other: number) {
    let best = 1.6, yaw = other;
    for (const l of session.world.map.ladders) { const d = Math.hypot(l.x - x, l.z - z); if (d < best) { best = d; yaw = Math.atan2(l.nx, l.nz); } }
    return yaw;
  }
  /**
   * Auto scope. The trigger raises a weapon with a red dot, holographic or 2x sight first; stronger scopes are left to
   * the player. Automatic weapons fire once the sight is up; the others fire when the trigger is let go, so holding it leaves time to aim. Aiming by hand works as it always does.
   */
  private autoAim(now: number, able: boolean) {
    const w = WEAPONS[this.weapon];
    if (!useSettings.getState().autoScope || !able || input.aim || this.held || w.id === "fists" || !QUICK.has(w.sight) || session.reloadEnd > now) { this.autoOn = this.autoShot = false; return; }
    if (input.clicked) this.autoOn = this.autoShot = true;
    if (!input.fire && !this.autoShot && now > session.lastShot + 340) this.autoOn = false;
  }
  private get inHand() { return throwables(useGame.getState().inv, !!session.ride); }
  private stopWind() { this.windUp = false; if (this.cooking) { this.cooking = false; this.nades.aim(null, 0, 0, 0, NONE); } }
  /** Tells the others what is in the hand, whenever that changes. */
  private handTold = "";
  private showHand() { const now = `${this.held ?? ""} ${this.cooking}`; if (now !== this.handTold) { this.handTold = now; net.send("hand", [this.held ?? "", this.cooking]); } }
  /** Back to the gun. Fire has to be let go once before it shoots. */
  private putAway() { this.stopWind(); if (this.held) { this.held = null; this.letUp = input.fire; } }
  /** Holding fire takes aim and draws the arc, longer means farther. Letting go throws, the aim control calls it off. The flare gun goes off at once. */
  private throwing(now: number, mine: Soldier | undefined, armed: boolean) {
    const k = this.held;
    if (!k) return;
    if (!this.inHand.some((o) => o.k === k)) { this.putAway(); return; }
    if (input.aim) { this.stopWind(); input.aim = false; return; }
    if (!armed) { this.stopWind(); return; }
    if (k === "flare") { if (input.clicked && now - this.threwAt > 700) { this.threwAt = now; session.flush(); net.send("flare"); } return; }
    if (input.clicked) this.windUp = true;
    if (!this.windUp) return;
    if (now - this.threwAt < (k === "stone" ? 1200 : 700)) { if (!input.fire) this.windUp = false; return; }
    if (!this.cooking) { this.cooking = true; this.cookAt = now; if (k !== "stone") sfx.pin(); }
    this.power = clamp(0.3 + (now - this.cookAt) / 1100, 0, 1);
    if (input.fire) { this.nades.aim(k, input.yaw, input.pitch, this.power, { x: session.cur.vx, z: session.cur.vz }); return; }
    session.flush();
    net.send("throw", { k, yaw: input.yaw, pitch: input.pitch, p: this.power });
    this.lastHeld = k;
    // It leaves the hand at once. The answer of the server takes it over in flight.
    session.launch(k, input.yaw, input.pitch, this.power, mine?.itemAt() ?? null);
    mine?.toss(); sfx.whoosh(); this.threwAt = now; this.nextFire = Math.max(this.nextFire, now + 450);
    this.stopWind();
  }
  /** Sound and words when the circle is about to move and when it does. */
  private veiled = false;
  private warnZone(s: NetState, play: boolean) {
    const z = s.zone;
    if (!play || !rulesOf(s).royale) { this.warned = -1; this.wasShrinking = false; return; }
    const g = useGame.getState(), left = (z.until - session.serverNow()) / 1000;
    if (z.nr >= z.r && z.r > 0.5) { this.veiled = true; this.warned = -1; this.wasShrinking = false; return; }
    if (this.veiled) { this.veiled = false; sfx.zone(); g.toast("The first safe zone is on the map"); }
    if (z.shrinking && !this.wasShrinking) { sfx.zone(true); g.toast("The zone is closing in", "bad"); }
    this.wasShrinking = z.shrinking;
    if (z.shrinking || z.r < 0.5) { this.warned = -1; return; }
    const mark = left <= 0 ? this.warned : left <= 10 ? 10 : left <= 30 ? 30 : 99;
    if (mark !== this.warned) { if (mark < 99 && this.warned !== -1) { sfx.zone(); g.toast(`The zone closes in in ${mark} seconds`); } this.warned = mark; }
  }

  /** Says when the spot of Hold the zone moves or changes hands. */
  private warnHold(s: NetState, me: NetPlayer, play: boolean) {
    const h = s.hold, g = useGame.getState();
    if (!play || !h?.r) { this.heldBy = -1; this.holdAt = 0; return; }
    const at = h.x * 1000 + h.z || 1;
    if (at !== this.holdAt) { if (this.holdAt) { sfx.zone(); g.toast("The zone has moved"); } this.holdAt = at; }
    if (h.team !== this.heldBy) { this.heldBy = h.team; const by = holderOf(roster(s), h.team, me.id), teams = rulesOf(s).teams; if (by) { sfx.zone(!by.mine); g.toast(by.mine ? `${teams ? "Your team holds" : "You hold"} the zone` : `${by.name}${teams ? " team" : ""} holds the zone. You are losing points`, by.mine ? "good" : "bad"); } }
  }

  /** Arenas: who has just gone ahead, and that time is running out. */
  private warnRace(s: NetState, me: NetPlayer, play: boolean) {
    const mode = rulesOf(s), g = useGame.getState();
    if (!play || mode.royale) { this.leader = ""; this.ends = 0; return; }
    const left = s.endAt ? (s.endAt - session.serverNow()) / 1000 : Infinity, mark = left <= 30 ? 30 : left <= 60 ? 60 : 0;
    if (mark > 0 && mark !== this.ends && left > 1) { this.ends = mark; sfx.zone(true); g.toast(mark === 60 ? "One minute left" : "30 seconds left", "bad"); }
    // Hold the zone says who is winning by who stands in it.
    if (s.mode === "hold") return;
    const all: [string, number][] = mode.teams ? [...s.scores].map((n, t): [string, number] => [String(t), n]) : [...s.players.values()].filter((p) => p.inMatch).map((p) => [p.id, p.score]);
    const best = Math.max(...all.map((a) => a[1])), top = all.filter((a) => a[1] === best), own = mode.teams ? String(me.team) : me.id;
    if (all.length < 2 || best < 1 || top.length !== 1 || top[0][0] === this.leader) return;
    const was = this.leader; this.leader = top[0][0];
    if (this.leader === own) g.toast(mode.teams ? "Your team takes the lead" : "You take the lead", "good"); else if (was === own) g.toast(mode.teams ? "Your team lost the lead" : `${s.players.get(this.leader)?.name} takes the lead`, "bad");
  }

  /** How much the sight of a weapon magnifies right now. */
  private powerOf(w: (typeof WEAPONS)[WeaponId]) { const s = SIGHTS[w.sight]; return s.max ? dialZoom(dial.at) : s.zoom; }
  /** Turns the ring of a scope that zooms, while it is at the eye. Other sights have nothing to turn. */
  private turnRing(to: number) {
    if (!this.through || !SIGHTS[WEAPONS[this.weapon].sight].max || to === dial.to) return;
    dial.to = to; sfx.dial(); this.hudAt = 0;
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
  /** In grass, or low in a ghillie suit: the red crosshair and the aim help must not give anybody away. */
  private unseen(q: { x: number; z: number; flags: number }, id: string) {
    const st = stanceOf(q.flags);
    return Math.hypot(q.x - session.cur.x, q.z - session.cur.z) > 8 && ((st > 0.5 && !!net.state?.players.get(id)?.suit) || session.world.hidden(q, st));
  }
  /** The suit in the colours of the ground here: white above the snow line. A few metres either way keep the last choice. */
  private snowy = new WeakMap<Soldier, boolean>();
  private shag(on: boolean, y: number, who: Soldier) {
    if (!on || !this.built) return null;
    const { shags, theme } = this.built, was = this.snowy.get(who) ?? false, now = y > theme.snow + (was ? -5 : -1);
    this.snowy.set(who, now);
    return now ? shags.snow : shags.ground;
  }

  private camReal = 3;
  private placeCamera(dt: number, focus: THREE.Vector3, stance: number, aiming: boolean, mode: number, gone: boolean, scoped: boolean, ride = 0) {
    const air = mode !== MODE.GROUND, wantD = mode === MODE.PLANE ? 33 : ride ? 3.6 + ride * 1.35 : air ? 7.5 : gone ? 4.2 : scoped ? 0 : aiming ? 1.35 : 2.75, wantS = ride || air || gone || scoped ? 0 : aiming ? 0.46 : 0.58;
    const r = 1 - Math.exp(-(scoped ? 24 : 11) * dt);
    this.camDist = lerp(this.camDist, wantD, r); this.camSide = lerp(this.camSide, wantS, r);
    const yaw = input.yaw + this.swayX, pitch = clamp(input.pitch + this.recoil + this.swayY, -1.4, 1.4), cp = Math.cos(pitch);
    const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp, rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const W = session.world, low = clamp(stance - 1, 0, 1), eye = focus.y + (ride ? 1.75 : heightOf(stance) - 0.12) + (mode === MODE.PLANE ? 3.5 : air ? 0.6 : 0);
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
    // The view is either above the surface or below it, never cut in half by it.
    if (floor < WATER_LEVEL) this.cam.position.y = focus.y + 1.6 < WATER_LEVEL ? Math.min(this.cam.position.y, WATER_LEVEL - 0.22) : Math.max(this.cam.position.y, WATER_LEVEL + 0.2);
    // Shots rattle the view sideways and in roll only, so the point of aim never jumps at random.
    if (this.shake > 0.0005) { const t = time.value; this.cam.position.x += rx * Math.sin(t * 97) * this.shake * 0.35; this.cam.position.z += rz * Math.sin(t * 97) * this.shake * 0.35; this.cam.position.y += Math.sin(t * 83 + 1) * this.shake * 0.35; }
    this.cam.rotation.set(pitch, yaw, this.punch + Math.sin(time.value * 71) * this.shake * 0.25, "YXZ");
    this.cam.updateMatrixWorld();
  }
  private setFov(f: number) { this.fov = f; if (Math.abs(this.cam.fov - f) > 0.01) { this.cam.fov = f; this.cam.updateProjectionMatrix(); } }

  private scoped = false;
  private foe(s: NetState, me: NetPlayer, id: string) {
    const p = s.players.get(id)!;
    return id !== net.id && p.alive && !(rulesOf(s).teams && p.team === me.team);
  }

  /** Marks on the map last one match. Your own goes once you get there. */
  private pins(s: NetState | null, me?: NetPlayer) {
    eye.cam = s ? this.cam : null;
    const g = useGame.getState();
    if (!s || !me) return;
    if (s.startAt !== this.round) { this.round = s.startAt; if (Object.keys(g.pins).length) g.set({ pins: {} }); return; }
    const p = g.pins[net.id], c = session.cur;
    if (p && me.alive && c.mode === MODE.GROUND && Math.hypot(p.x - c.x, p.z - c.z) < 6) { setPin(null); g.toast("You reached your mark"); }
  }

  private marks = new Map<string, THREE.Mesh>();
  /** The number of a team mate over their head, visible through walls. */
  private markAllies(s: NetState, ids: string[], me: NetPlayer) {
    const teams = rulesOf(s).teams;
    if (!teams && !this.marks.size) return;
    ids = ids.filter((id) => s.players.get(id)!.team === me.team);
    for (const [id, m] of this.marks) if (!teams || !ids.includes(id)) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); this.marks.delete(id); }
    if (!teams) return;
    for (const id of ids) {
      const p = s.players.get(id)!, show = id !== net.id && p.team === me.team && p.alive;
      let m = this.marks.get(id);
      if (!m) {
        m = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.55), new THREE.MeshBasicMaterial({ map: mateBadge(1, false), depthTest: false, transparent: true, fog: false }));
        m.renderOrder = 20; this.marks.set(id, m); this.scene.add(m);
      }
      const down = !!(p.flags & FLAG.DOWN), mat = m.material as THREE.MeshBasicMaterial;
      mat.map = mateBadge(numberOf(id), down); mat.opacity = down && (session.calls.get(id) ?? 0) > performance.now() && performance.now() % 400 < 200 ? 0.25 : 1;
      const a = this.actors.get(id)?.group; m.visible = show && !!a?.visible; if (!a) continue;
      m.position.copy(a.position); m.position.y += 2.35;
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
      const q = session.sample(id); if (!q || this.unseen(q, id)) continue;
      const x = q.x - c.x, z = q.z - c.z, flat = Math.hypot(x, z);
      if (flat < 2 || flat > Math.min(w.range, this.through && this.powerOf(w) >= 4 ? 220 : 90)) continue;
      const tall = heightOf(stanceOf(q.flags)), lo = Math.atan2(q.y + Math.min(0.5, tall * 0.35) - c.y, flat), hi = Math.atan2(q.y + Math.max(tall - 0.35, tall * 0.5) - c.y, flat);
      const yaw = wrapAngle(Math.atan2(-x, -z) - input.yaw), pitch = clamp(input.pitch, lo, hi) - input.pitch, off = Math.hypot(yaw, pitch);
      if (off >= best) continue;
      const y = q.y + tall * 0.7 - c.y, l = Math.hypot(x, y, z);
      if (W.raycast(c.x, c.y, c.z, x / l, y / l, z / l, l) < l - 0.6) continue;
      best = off; dy = yaw; dp = pitch;
    }
    for (const q of session.dead) {
      const low = q.s === Z.SLEEP || q.k === ZK.CLIMBER, x = q.x - c.x, z = q.z - c.z, flat = Math.hypot(x, z); if (flat < 2 || flat > Math.min(w.range, 60)) continue;
      const yaw = wrapAngle(Math.atan2(-x, -z) - input.yaw), pitch = clamp(input.pitch, Math.atan2(q.y + (low ? 0.2 : 0.6) - c.y, flat), Math.atan2(q.y + (low ? 0.6 : 1.4) - c.y, flat)) - input.pitch, off = Math.hypot(yaw, pitch); if (off >= best) continue;
      const y = q.y + (low ? 0.5 : 1.2) - c.y, l = Math.hypot(x, y, z); if (W.raycast(c.x, c.y, c.z, x / l, y / l, z / l, l) < l - 0.6) continue;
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
    let t = W.raycast(ox, oy, oz, tmp.x, tmp.y, tmp.z, 800);
    const me = s.players.get(net.id)!;
    input.onTarget = false;
    for (const id of ids) {
      if (!this.foe(s, me, id)) continue;
      const q = session.sample(id); if (!q) continue;
      const h = W.hitPlayer({ x: q.x, y: q.y, z: q.z, yaw: q.yaw, stance: stanceOf(q.flags) }, ox, oy, oz, tmp.x, tmp.y, tmp.z);
      if (h && h.t < t) { t = h.t; input.onTarget = !this.unseen(q, id); }
    }
    for (const q of session.dead) { const h = hitZombie(q, ox, oy, oz, tmp.x, tmp.y, tmp.z); if (h && h.t < t) { t = h.t; input.onTarget = true; } }
    this.aimHit.set(ox + tmp.x * t, oy + tmp.y * t, oz + tmp.z * t);
    const o = shotOrigin(b, input.yaw), d = tmp2.copy(this.aimHit).sub(tmp3.set(...o)), l = d.length();
    d.divideScalar(l || 1);
    this.blocked = l > 1.5 && W.raycast(o[0], o[1], o[2], d.x, d.y, d.z, l) < l - 1;
  }

  private shooting(now: number, w: (typeof WEAPONS)[WeaponId], mine: Soldier | undefined, px: number, py: number, pz: number, armed: boolean) {
    const b = session.cur;
    if (w.id !== this.lastWeapon) { this.lastWeapon = w.id; this.nextFire = Math.max(this.nextFire, now + 260); sfx.swap(); }
    const up = this.sightT > 0.85 || (useSettings.getState().sightView !== "sight" && !SIGHTS[w.sight].tube), pull = this.autoOn ? up && (w.auto ? input.fire || this.autoShot : this.autoShot && !input.fire) : w.auto ? input.fire || input.clicked : input.clicked;
    if (!input.fire) this.letUp = false;
    if (!input.locked || !armed || this.held || this.letUp || now < this.nextFire || !pull) return;
    this.autoShot = false;
    const inv = useGame.getState().inv, slot = inv?.active ?? 0;
    if (w.ammo) {
      if (session.reloadEnd > now) return;
      // Shots that the server did not count are still in the gun. Its number is right once ours had time to arrive.
      if (session.mags[slot] <= 0 && now - session.lastShot > 350) session.mags[slot] = inv?.slots[slot]?.mag ?? 0;
      if (session.mags[slot] <= 0) {
        if (now > this.dryAt) { this.dryAt = now + 400; if (inv && spareOf(inv, inv.active) > 0) this.reload(now, true); else { sfx.dry(); useGame.getState().toast(`No ${w.name} ammunition`, "bad"); } }
        return;
      }
      session.mags[slot]--;
    }
    this.nextFire = Math.max(this.nextFire, now - 16) + w.interval;
    const since = now - session.lastShot;
    this.heat = heatNow(w, this.heat, since); this.burst = since > w.interval * 2.5 ? 0 : this.burst + 1;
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
    if (!session.ride) { from.x += px - b.x; from.y += py - b.y; from.z += pz - b.z; }
    this.fx.flash(from, (BIG.has(w.id) ? 0.6 : 0.34) * (this.sightT > 0.5 ? 0.45 : 1));
    const spread = spreadFor(w, !!(this.buttons & BTN.AIM), Math.hypot(b.vx, b.vz), b.stance, !b.grounded, this.heat);
    this.heat = heatUp(w, this.heat);
    for (const [x, y, z] of pelletDirs(w, msg.s, msg.d, spread)) {
      let t = session.world.raycast(o[0], o[1], o[2], x, y, z, w.range), kind = t < w.range ? 1 : 0;
      for (const id of this.actors.keys()) {
        if (id === net.id || !this.foe(net.state!, net.state!.players.get(net.id)!, id)) continue;
        const q = session.sample(id); if (!q?.alive) continue;
        const h = session.world.hitPlayer({ x: q.x, y: q.y, z: q.z, yaw: q.yaw, stance: stanceOf(q.flags) }, o[0], o[1], o[2], x, y, z);
        if (h && h.t < t) { t = h.t; kind = 2; }
      }
      for (const q of session.dead) { const h = hitZombie(q, o[0], o[1], o[2], x, y, z); if (h && h.t < t) { t = h.t; kind = 2; } }
      const to = new V(o[0] + x * t, o[1] + y * t, o[2] + z * t);
      this.fx.tracer(from, to);
      if (kind) this.fx.impact(to, from, kind);
    }
    const [climb, drift] = recoilOf(w, this.burst), ease = (b.stance > 1.5 ? 0.3 : b.stance > 0.5 ? 0.7 : 1) * (this.touch ? 0.8 : 1), kick = climb * ease;
    // Behind a scope a single shot throws the view further, but most of it comes back by itself. From the hip the arms take up more.
    const [stay, back] = !this.scoped ? [this.buttons & BTN.AIM ? 0.5 : 0.42, 0.3] : w.auto ? [0.4, 0.35] : [0.22, 1];
    this.kickUp += kick * stay; this.kickSide += drift * ease * (this.scoped ? 0.5 : 0.8);
    this.recoil += kick * back; this.punch += (Math.random() - 0.5) * kick * 0.6; this.shake = Math.min(0.05, this.shake + kick * 0.5);
  }

  private heat = 0; private burst = 0; private kickUp = 0; private kickSide = 0; private climbed = 0; private wasPitch = 0;
  /**
   * Lets a shot's kick run into the view over a few frames instead of all at once. Once the trigger rests, the view sinks back by
   * the part of the climb the player has not already pulled down.
   */
  private settle(dt: number, now: number, w: (typeof WEAPONS)[WeaponId], on: boolean) {
    if (!on) { this.kickUp = this.kickSide = this.climbed = 0; this.wasPitch = input.pitch; return; }
    const moved = input.pitch - this.wasPitch, k = 1 - Math.exp(-26 * dt), up = this.kickUp * k, side = this.kickSide * k;
    if (moved < 0) this.climbed = Math.max(0, this.climbed + moved);
    this.kickUp -= up; this.kickSide -= side; this.climbed += up * 0.65;
    input.pitch = clamp(input.pitch + up, -1.35, 1.35); input.yaw += side;
    if (now - session.lastShot > Math.min(w.interval, 150) + 90) { const back = this.climbed * (1 - Math.exp(-6 * dt)); this.climbed -= back; input.pitch -= back; }
    this.wasPitch = input.pitch;
  }

  /** `empty` when nobody asked for it: the server then only does it if the gun really is empty. */
  private reload(now: number, empty = false) { if (now < this.reloadAsked) return; this.reloadAsked = now + 300; net.send("reload", empty ? { empty } : undefined); }

  private action(a: Action) {
    const s = net.state, me = s?.players?.get(net.id), g = useGame.getState();
    if (!s || !me || (net.phase !== "playing" && !(a === "lead" && net.phase === "countdown"))) return;
    if (!me.alive) {
      if (a === "next" || a === "prev") {
        const live = this.others(s, [...s.players.values()].filter((p) => p.inMatch).map((p) => p.id), false);
        if (live.length) this.watch = live[(live.indexOf(this.watch) + (a === "next" ? 1 : -1) + live.length) % live.length];
      }
      return;
    }
    if (a === "jump") { if (session.cur.mode === MODE.PLANE || session.towed) { session.flush(); net.send("jump"); } }
    else if (a === "lead") { if (session.cur.mode === MODE.PLANE) net.send("lead", me.lead !== me.id); }
    else if (a === "lamp") { if (hasNight(s)) { net.send("lamp", !me.lamp); sfx.lamp(); } }
    else if (a === "hand") {
      const list = this.inHand, seated = session.ride && session.seat === 0;
      if (seated || session.cur.down) return;
      if (!list.length) { g.toast("Nothing to throw", "bad"); return; }
      if (!this.held) this.heldTurn = 0;
      const next = nextHeld(list, this.held, this.lastHeld, this.heldTurn++);
      if (!next) { this.putAway(); sfx.swap(); return; }
      this.stopWind(); this.held = next; input.aim = false; sfx.swap();
    }
    else if (a === "reload") { this.putAway(); this.reload(performance.now()); }
    // Either gun control also puts a grenade away.
    else if (this.held && (a === "slot0" || a === "slot1" || a === "swap")) { this.putAway(); sfx.swap(); const n = a === "slot1" ? 1 : 0; if (a !== "swap" && g.inv && g.inv.active !== n) net.send("switch", n); }
    else if (a === "slot0" || a === "slot1") { const n = a === "slot0" ? 0 : 1; if (g.inv && g.inv.active !== n) net.send("switch", n); }
    else if (a === "swap") { if (g.inv) net.send("switch", g.inv.active ? 0 : 1); }
    else if (a === "sight") this.turnRing(nextMark(dial.to));
    else if (a === "sightUp" || a === "sightDown") this.turnRing(turnDial(dial.to, a === "sightUp" ? 1 : -1));
    else if (a === "pickup") { if (g.hud.loot) net.send("pickup", g.hud.loot.id); else if (g.hud.use) this.use(g.hud.use); }
    else if (a === "use") { if (session.cur.down) net.send("use", { k: "help", id: "" }); else if (g.hud.use) this.use(g.hud.use); else if (g.hud.loot) net.send("pickup", g.hud.loot.id); }
    else if (a === "also") { if (g.hud.also) this.use(g.hud.also); }
    else if (a === "seat") { if (session.ride) net.send("use", { k: "seat", id: session.ride }); }
    else if (a.startsWith("drop:")) net.send("drop", a.slice(5) as DropWhat);
    else if (a === "heal") {
      if (!g.inv?.medkits) g.toast("No med kits", "bad"); else if (me.hp >= MAX_HP) g.toast("Health is full"); else net.send("heal");
    }
  }

  /** Metres from which zombies notice this player: a shot for as long as it gives them away, otherwise an engine or steps, and how close one has to come to somebody low and silent. */
  private loudness(gun: boolean) {
    if (gun && performance.now() - session.lastShot < Z_GIVEN_MS) return Z_HEAR.shot;
    const c = session.ride ? session.cars.get(session.ride) : null;
    if (c) return Math.abs(session.carPose(c).speed) > 2 ? Z_HEAR.engine : 0;
    const b = session.cur;
    if (b.climb || b.swim) return 0;
    if (b.stance <= 0.5) return stepNoise(b);
    const grass = session.world.hidden(b, 2), lies = b.stance > 1.5;
    return Math.ceil(grass ? (lies ? Z_NOTICE.grassLying : Z_NOTICE.grassCrouched) : lies ? Z_NOTICE.lying : Z_NOTICE.crouched);
  }
  /** A frag grenade has come down so close that it would hurt here. */
  private nadeNear(b: { x: number; y: number; z: number }) { return session.nades.some(({ k, n }) => k === "frag" && n.bounced > 0 && Math.hypot(n.x - b.x, n.y - b.y - 0.8, n.z - b.z) < BOOMS.frag.r); }

  private nextBeat = 0;
  /** The heart of whoever is hunted: fast while they are seen, slower while they are searched for. Nobody is told that they got away. */
  private hunt(now: number, level: number) {
    if (level && now >= this.nextBeat) { this.nextBeat = now + (level === 2 ? 560 : 950); sfx.heart(level === 2 ? 0.75 : 0.4); }
    return level === 2 ? "seen" : level ? "search" : "";
  }
  private nextSlash = 0; private lying = false; private wind = 0; /** second winds bought in this match */ private winds = 0; private hadWind = false; private windsOf = 0; private waveOn = false; private waveOf = 0;
  private use(u: Use) {
    if (u.k === "slash") {
      const now = performance.now(); if (now < this.nextSlash) return;
      this.nextSlash = now + SLASH_MS; this.nextFire = Math.max(this.nextFire, now + SLASH_MS - 50);
      this.stopWind(); input.aim = false; this.actors.get(net.id)?.knife("slash"); sfx.knife(null, false);
    }
    if (u.why || u.poor) { sfx.dry(); useGame.getState().toast(u.why ?? "Not enough points", "bad"); return; }
    if (u.k === "buy") sfx.pickup();
    session.flush(); net.send("use", { k: u.k, id: u.id });
  }

  /** Whether a vehicle is within arm's length, by the server's measure. */
  private nearCar(c: Car, range: number) {
    const m = session.cur, d = c.net, w = session.world, lx = m.x - d.x, lz = m.z - d.z, cy = Math.cos(d.yaw), sy = Math.sin(d.yaw);
    const gap = Math.hypot(Math.max(0, Math.abs(lx * cy - lz * sy) - c.def.half[0]), Math.max(0, Math.abs(lx * sy + lz * cy) - c.def.half[2]));
    if (gap > range || Math.abs(m.y - d.y) > 2) return Infinity;
    const keep = w.skip, k = Math.min(1, 2 / (Math.hypot(lx, lz) || 1)); w.skip = c.hull;
    const ok = canReach(w, m, { x: m.x - lx * k, y: d.y + 0.5, z: m.z - lz * k }, 1);
    w.skip = keep;
    return ok ? gap : Infinity;
  }
  /** What the use key would do here. The thing closest to the middle of the view wins. */
  private uses(s: NetState, me: NetPlayer): [Use | null, Use | null] {
    const b = session.cur, w = session.world, inv = useGame.getState().inv, nailing = session.busyEnd > performance.now() && session.busyKind === "board";
    if (!me.alive || b.down || b.mode !== MODE.GROUND) return [null, null];
    if (session.ride) return [{ k: "ride", id: session.ride, text: "Get out" }, null];
    if (session.busyEnd > performance.now() && !nailing) return session.busyKind === "stab" ? [null, null] : [{ k: session.busyKind === "refuel" ? "refuel" : "revive", id: "", text: "Stop" }, null];
    this.cam.getWorldDirection(tmp);
    const p = this.cam.position, score = (x: number, y: number, z: number) => { const dx = x - p.x, dy = y - p.y, dz = z - p.z; return 1 - (dx * tmp.x + dy * tmp.y + dz * tmp.z) / (Math.hypot(dx, dy, dz) || 1); };
    let use: Use | null = null, also: Use | null = null, best = 9;
    const offer = (u: Use, at: number) => { if (at < best) { best = at; use = u; } };
    if (rulesOf(s).teams) for (const q of s.players.values()) if (q.id !== net.id && q.alive && q.team === me.team && q.flags & FLAG.DOWN && !q.help && Math.hypot(q.x - b.x, q.z - b.z) < REVIVE_RANGE && canReach(w, b, q)) offer({ k: "revive", id: q.id, text: `Revive ${q.name}` }, -1);
    // One that has noticed nobody, from behind. That goes before any door.
    for (const q of session.dead) if ((q.s === Z.WALK || q.s === Z.SLEEP) && Math.abs(q.x - b.x) < STAB_REACH && Math.abs(q.z - b.z) < STAB_REACH && behind(q, b) && canReach(w, b, q, 0.6)) offer({ k: "stab", id: String(q.id), text: "Silent kill" }, -1 + Math.hypot(q.x - b.x, q.z - b.z) * 0.1);
    // Any other within reach of the knife, as long as it is ahead.
    for (const q of session.dead) {
      const dx = q.x - b.x, dz = q.z - b.z, d = Math.hypot(dx, dz);
      if (inKnifeReach(q, b) && dx * tmp.x + dz * tmp.z > 0.3 * d * Math.hypot(tmp.x, tmp.z) - 0.1 && canReach(w, b, q, 0.6)) offer({ k: "slash", id: String(q.id), text: "Knife" }, -0.6 + d * 0.1);
    }
    if (nailing) return [use ?? { k: "board", id: "", text: "Stop" }, null];
    const site = w.map.waves;
    if (site && s.wave && inv && isWaves(s)) {
      const wave = s.wave, purse: Wallet = { points: me.points, perks: me.perks, power: wave.power, inv, armor: me.armor, helmet: me.helmet, id: net.id, alone: [...s.players.values()].filter((p) => p.inMatch).length < 2, winds: this.winds, crate: { crate: wave.crate, by: wave.by, gun: wave.gun, at: wave.out }, now: session.serverNow() };
      site.stations.forEach((q, i) => {
        if (!atStation(b, q)) return;
        const o = offerAt(q, i, purse); if (o) offer({ k: "buy", id: String(i), text: o.text, price: o.price, why: o.why, poor: o.poor }, score(q.x, q.y + 1.2, q.z));
      });
      for (const g of site.gates) {
        const d = w.map.doors[g.door]; if (w.doors[g.door] === DOOR.GONE || Math.hypot(d.x - b.x, d.z - b.z) > STATION_REACH) continue;
        offer({ k: "gate", id: String(g.door), text: "Open the gate", price: g.price, poor: me.points < g.price }, score(d.x, d.y + 1.2, d.z));
      }
      site.breaches.forEach((q, i) => {
        if (wave.boards[i] < BOARDS && Math.hypot(b.x - q.x, b.z - q.z) < STATION_REACH && (b.x - q.x) * q.nx + (b.z - q.z) * q.nz > 0) offer({ k: "board", id: String(i), text: "Board up the window" }, score(q.x, q.y + 0.7, q.z));
      });
    }
    w.map.doors.forEach((d, i) => {
      if (Math.abs(d.x - b.x) > 3 || Math.abs(d.z - b.z) > 3 || !canUseDoor(w, b, i)) return;
      offer({ k: "door", id: String(i), text: w.doors[i] === DOOR.OPEN ? "Close door" : "Open door" }, score(d.x, d.y + 1.1, d.z) + Math.hypot(d.x - b.x, d.z - b.z) * 0.04);
    });
    s.towers.forEach((t, id) => {
      if (!atButton(b, t)) return;
      const back = nextBack(fallenMates(s, me)), q = buttonOf(t);
      offer({ k: "recall", id, text: back && !t.until ? `Recall ${back.name}` : "Recall tower", why: t.until ? "Already used" : back ? undefined : "No team mate to call back" }, score(q.x, q.y, q.z));
    });
    for (const c of session.cars.values()) {
      if (c.net.wreck || c.net.hp <= 0 || Math.hypot(c.net.x - b.x, c.net.z - b.z) > 7) continue;
      const gap = this.nearCar(c, RIDE_RANGE); if (gap === Infinity) continue;
      const in_ = [c.net.s0, c.net.s1, c.net.s2, c.net.s3].slice(0, c.def.seats.length), foe = in_.some((id) => id && !(rulesOf(s).teams && s.players.get(id)?.team === me.team));
      if (!foe && in_.includes("")) offer({ k: "ride", id: c.id, text: `${in_[0] ? "Ride in" : "Drive"} ${c.def.name.toLowerCase()}` }, score(c.net.x, c.net.y + 0.8, c.net.z) + gap * 0.05);
      if (inv?.cans && c.net.fuel <= 97 && this.nearCar(c, 1.8) < Infinity) also = { k: "refuel", id: c.id, text: `Refuel (${Math.round(c.net.fuel)}%)` };
    }
    return [use, also];
  }

  /** Who jumps with whom, for as long as that matters. */
  private jumpTeam(s: NetState, me: NetPlayer, at: number): Hud["jump"] {
    if (!me.alive || !rulesOf(s).teams || (at !== MODE.PLANE && !session.towed)) return null;
    const mates = [...s.players.values()].filter((p) => p.id !== me.id && p.alive && p.team === me.team && (session.towed || p.flags & FLAG.PLANE)).length;
    return mates || session.towed ? { mates, lead: me.lead && s.players.get(me.lead)?.name || null, mine: me.lead === me.id, tow: session.towed } : null;
  }
  private pushHud(s: NetState, me: NetPlayer, phase: Phase, w: (typeof WEAPONS)[WeaponId], aiming: boolean, watch: string | null, old: Hud) {
    const now = performance.now(), b = session.cur, z = s.zone, sv = session.serverNow();
    const target = watch ? s.players.get(watch) : null, x = target?.x ?? b.x, zz = target?.z ?? b.z;
    let loot: Hud["loot"] = null, best = Infinity;
    if (me.alive && b.mode === MODE.GROUND && !b.down && !session.ride) {
      this.cam.getWorldDirection(tmp);
      s.loot.forEach((l, id) => {
        const dx = l.x - b.x, dy = l.y - b.y, dz = l.z - b.z, d = Math.hypot(dx, dz, dy * 0.8);
        // Near is not enough: it has to be on this floor and not behind a wall.
        if (d > PICKUP_RANGE || !canReach(session.world, b, l)) return;
        // favour what the player is looking at
        const cx = l.x - this.cam.position.x, cy = l.y + 0.1 - this.cam.position.y, cz = l.z - this.cam.position.z, cl = Math.hypot(cx, cy, cz);
        const score = d * 0.25 + (1 - (cx * tmp.x + cy * tmp.y + cz * tmp.z) / cl) * 9;
        if (score < best) { best = score; loot = { id, kind: l.kind, n: l.n, y: l.y }; }
      });
    }
    const [use, also] = this.uses(s, me), car = me.alive && session.ride ? session.cars.get(session.ride) : null;
    const left = Math.max(0, (z.until - sv) / 1000), closed = z.r < 0.5;
    const waves = isWaves(s), wv = waves && s.wave?.n ? s.wave : null;
    // On the way up by themselves, and not with the help of somebody.
    const lying = me.alive && !!(me.flags & FLAG.DOWN); if (lying && !this.lying && waves) this.wind = me.help; this.lying = lying;
    if (this.windsOf !== s.startAt) { this.windsOf = s.startAt; this.winds = 0; this.hadWind = false; }
    const has = hasPerk(me.perks, "wind"); if (has && !this.hadWind) this.winds++; this.hadWind = has;
    const wind = lying && !!me.help && me.help === this.wind;
    if (wv && phase === "playing") { if (this.waveOn !== !wv.at && this.waveOf === s.startAt) sfx.wave(!wv.at); this.waveOn = !wv.at; this.waveOf = s.startAt; }
    const mode = rulesOf(s), ladder = s.mode === "gungame" ? LADDER : null;
    // The list under the map: own team first, with their health; without teams everyone in order of rank.
    const ours = (p: NetPlayer) => p.id === net.id || (mode.teams && p.team === me.team);
    const ranks = [...s.players.values()].filter((p) => p.inMatch).map((p) => ({ id: p.id, name: p.name, slot: p.slot, team: p.team, score: waves ? p.points : mode.royale ? p.kills : p.score, kills: waves ? p.slain : p.kills, deaths: p.deaths, alive: p.alive, damage: 0, hp: ours(p) ? p.hp : null, down: p.alive && !!(p.flags & FLAG.DOWN) })).sort((a, b) => (mode.royale ? Number(b.alive) - Number(a.alive) : 0) || byRank(a, b));
    const hud: Hud = {
      mode: s.mode, squad: s.squad, goal: goalOf(s), ranks, teams: [...s.scores], safe: me.safe && phase === "playing", onTarget: input.onTarget, scoped: this.scoped, sighted: this.sighted, sight: w.sight, breath: this.breath, holding: this.calm < 0.5,
      timeLeft: !s.endAt ? null : phase === "ended" ? old.timeLeft : Math.max(0, (s.endAt - Math.max(sv, s.startAt)) / 1000),
      back: !me.alive && me.backAt ? Math.max(0, (me.backAt - sv) / 1000) : 0, nextGun: ladder?.[me.score + 1] ? WEAPONS[ladder[me.score + 1]].name : null,
      hp: (target ?? me).hp, armor: (target ?? me).armor, helmet: (target ?? me).helmet, alive: s.alive, kills: me.kills,
      zoneText: phase === "countdown" ? "Plane arrives in" : closed ? "Zone closed" : z.shrinking ? "Zone shrinking" : z.nr >= z.r ? "Safe zone shown in" : "Zone shrinks in",
      zoneTime: phase === "countdown" ? Math.max(0, (s.startAt - sv) / 1000) : left, shrinking: z.shrinking,
      outside: mode.royale && phase === "playing" && me.alive && b.mode === MODE.GROUND && Math.hypot(x - z.x, zz - z.z) > z.r,
      way: { far: Math.max(1, Math.round(Math.hypot(x - z.x, zz - z.z) - z.r)), turn: Math.atan2(-(z.x - x), -(z.z - zz)) - input.yaw },
      hold: s.hold?.r > 0 ? { team: s.hold.team, fight: s.hold.fight, left: s.hold.left, far: Math.max(0, Math.round(Math.hypot(x - s.hold.x, zz - s.hold.z) - s.hold.r)), turn: Math.atan2(-(s.hold.x - x), -(s.hold.z - zz)) - input.yaw } : null,
      elapsed: phase === "countdown" ? 0 : phase === "ended" ? old.elapsed : Math.max(0, (sv - s.startAt) / 1000),
      plane: me.alive && b.mode === MODE.PLANE ? { left: Math.max(0, (s.flight.from + s.flight.ms - sv) / 1000), aboard: [...s.players.values()].filter((p) => p.alive && p.flags & FLAG.PLANE).length } : null, falling: me.alive && b.mode === MODE.FREEFALL, jump: this.jumpTeam(s, me, b.mode),
      altitude: me.alive && b.mode !== MODE.GROUND ? Math.round(b.y - session.world.map.height(b.x, b.z)) : null,
      heading: ((Math.round((-input.yaw * 180) / Math.PI) % 360) + 360) % 360,
      swim: me.alive && b.swim && !session.ride, air: clamp(b.air / BREATH_S, 0, 1), worn: me.alive && !session.ride ? Math.round(b.worn * 50) / 50 : 0,
      loot, reload: session.reloadEnd > now ? 1 - (session.reloadEnd - now) / (session.reloadMs || 1) : 0, heal: session.healEnd > now ? 1 - (session.healEnd - now) / HEAL_MS : 0,
      spread: (Math.tan(spreadFor(w, aiming, Math.hypot(b.vx, b.vz), b.stance, !b.grounded, heatNow(w, this.heat, now - session.lastShot))) / Math.tan((this.fov * Math.PI) / 360)) * (window.innerHeight / 2),
      blocked: this.blocked, aiming, stance: input.stance, watching: target ? target.name : null, recall: !me.alive && canRecall(s) && [...s.players.values()].some((p) => p.alive && p.team === me.team), fps: this.fps, ping: net.ping,
      vestLevel: me.vest, lidLevel: me.lid, suit: me.suit, use, also, down: me.alive && b.down, help: me.help ? clamp(1 - (me.help - sv) / (wind ? WIND_MS : REVIVE_MS), 0, 1) : null, wind,
      wave: wv ? { n: wv.n, goal: s.target, left: wv.left, wait: wv.at ? Math.max(0, (wv.at - Math.max(sv, s.startAt)) / 1000) : null, boss: wv.boss, points: me.points, perks: me.perks, double: clamp((wv.double - sv) / BOON_LASTS_MS, 0, 1), onehit: clamp((wv.onehit - sv) / BOON_LASTS_MS, 0, 1) } : null,
      busy: session.busyEnd > now ? { text: session.busyKind === "refuel" ? "Refuelling" : session.busyKind === "stab" ? "Silent kill" : session.busyKind === "board" ? "Boarding up" : "Reviving", t: 1 - (session.busyEnd - now) / (session.busyMs || 1) } : null,
      cook: this.cooking && this.held && this.held !== "flare" ? { k: this.held, p: this.power } : null, held: this.held, pick: this.lastHeld,
      ride: car && car.net ? { kind: car.net.kind, name: car.def.name, speed: Math.round(Math.abs(car.id === session.ride && session.drive ? session.carPose(car).speed : car.net.speed) * 3.6), hp: Math.max(0, car.net.hp / car.def.hp), fuel: car.net.fuel / 100, seat: session.seat, seats: car.def.seats.length, taken: [car.net.s0, car.net.s1, car.net.s2, car.net.s3].slice(0, car.def.seats.length).map(Boolean) } : null,
      day: this.day ? { clock: clockText(this.day.hour), night: Math.round(this.day.night * 20) / 20, lamp: me.lamp } : null,
      noise: me.alive && phase === "playing" && this.day && this.day.t >= DARK && this.day.t < SUNRISE && hasZombies(s) && !waves ? this.loudness(w.ammo !== null) : null,
      hunt: me.alive && phase === "playing" && !waves ? this.hunt(now, me.hunt) : "",
      nade: me.alive && phase === "playing" && this.nadeNear(b),
      fallen: mode.teams ? [...s.players.values()].filter((p) => p.id !== net.id && p.alive && p.team === me.team && p.flags & FLAG.DOWN).map((p) => ({ name: p.name, far: Math.round(Math.hypot(p.x - b.x, p.z - b.z)) })) : [],
    };
    useGame.getState().set({ hud });
  }
}
/** The light of a flare and of the crate that comes at midnight. */
const FLARE = new THREE.Color(1, 0.62, 0.36), CRATE_LIGHT = new THREE.Color(0.78, 0.9, 1), RECALL_RED = new THREE.Color(1, 0.06, 0.03);
const tmpC = new THREE.Color();
const tmp = new V(), tmp2 = new V(), tmp3 = new V(), hand = new V();
const NONE = { x: 0, y: 0, z: 0 };
/** How somebody sits, per vehicle and seat. */
export function seatPose(kind: VehicleKind, seat: number, p: CarPose): Seat {
  const base = { yaw: p.yaw, pitch: p.pitch, roll: p.roll };
  if (kind === "bike") {
    const lean = p.steer * Math.min(1, Math.abs(p.speed) / 14) * 0.9;
    if (seat) return { ...base, roll: p.roll + lean, hip: 0.41, foot: [0.24, -0.02, -0.14], wide: 0.35, lean: 0.14 };
    // The hands follow the bars around the steering head.
    const [, up, back] = VEHICLES.bike.seats[0], c = Math.cos(p.steer * 0.8), s = Math.sin(p.steer * 0.8), hand = (x: number, z: number): [number, number, number] => [x * c + z * s, 1.075 - up, -0.44 + z * c - x * s - back];
    return { ...base, roll: p.roll + lean, hip: 0.49, foot: [0.25, 0.0, -0.1], wide: 0.35, lean: 0.34, grips: [hand(0.3, 0.09), hand(-0.3, 0.09)] };
  }
  const jeep = kind === "jeep", at = VEHICLES[kind].seats[seat], g = VehicleView.grips(kind).map((h) => [h[0] - at[0], h[1] - at[1], h[2] - at[2]]) as Seat["grips"];
  return { ...base, hip: jeep ? 0.43 : 0.42, foot: [0.14, jeep && seat > 1 ? 0.1 : 0.17, jeep && seat > 1 ? -0.4 : -0.56], wide: 0.12, lean: -0.1, grips: seat ? undefined : g };
}
/** sights that auto scope raises */
const QUICK = new Set<SightId>(["reddot", "holo", "x2"]);
const BIG = new Set<WeaponId>(["shotgun", "auto12", "sniper", "scout", "magnum"]);
const STILL: Pose = { vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: FLAG.GROUND, stance: 0, weapon: "rifle", alive: true };
