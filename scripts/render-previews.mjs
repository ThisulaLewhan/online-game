// Takes the pictures of maps, game modes, items and zombies from the running game and writes them to apps/web/public.
// Run it again after changing a map, a theme or a weapon model:
//   1. start the game server and the web app
//   2. npm install --no-save playwright-core
//   3. node scripts/render-previews.mjs http://localhost:3000 [maps|minimaps|modes|items|zombies] [map, mode, item or zombie id ...]
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import sharp from "sharp";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)("playwright-core");
const url = process.argv[2] ?? "http://localhost:3000", what = process.argv[3], only = process.argv.slice(4);
const out = new URL("../apps/web/public/", import.meta.url), file = (p) => decodeURIComponent(new URL(p, out).pathname).replace(/^\/([A-Z]:)/, "$1");

/** where the camera stands and what it looks at, in metres from the first place of the map; heights are above the ground */
const VIEWS = {
  island: [[68, 24, 84], [-12, 4, -2]],
  valley: [[-24, 15, 76], [18, 2, -6]],
  desert: [[56, 17, 56], [0, 3, -6]],
  urban: [[23, 13, 74], [21, 4, -10]],
  mountain: [[46, 44, 50], [-10, 2, -2]],
  depot: [[-34, 15, 22], [2, 0, -3]],
  ruins: [[-37, 13, 33], [0, 4, 0]],
  library: [[-16, 6.6, 10], [6, 1.4, -4]],
  town: [[-46, 17, 34], [0, 1, 0]],
  range: [[-72, 21, 38], [0, 0, -4]],
  ward: [[-20, 13, 27], [3, 0, -8]],
};

/**
 * One staged scene per game mode, on the clear spot where the lobby squad stands. `eye` and `look` are metres to the
 * right, up and toward the camera from there. Each soldier: right, toward the camera, turn in degrees (0 faces the
 * camera, 90 the right edge), weapon, outfit, armband, and what else sets them apart.
 */
const AIM = 2, SPRINT = 4, CHUTE = 128, PRONE = 256, CROUCH = 1;
const MODES = {
  hold: { map: "town", at: [-2, -20], yaw: 3.67, eye: [0.4, 2.7, 8.4], look: [0, 0.9, -2], ring: [0, -1.5, 4.4, 0], cast: [[-0.9, 0.4, 20, "rifle", 0, 0, { f: AIM }], [0.5, -0.6, -35, "lmg", 2, 0, { f: AIM | CROUCH }], [2.1, 0.9, -60, "ak", 4, 0, { f: AIM }], [-2.4, -1.6, 50, "scar", 3, 0, { f: AIM }]] },
  tdm: { map: "depot", eye: [0, 1.6, 5.7], look: [0, 0.95, 0], cast: [[-2.5, 1, 100, "ak", 0, 0, { f: AIM, fire: 1 }], [-3, -0.9, 95, "smg", 2, 0, { f: AIM | CROUCH }], [2.5, 0.9, -100, "rifle", 1, 1, { f: AIM }], [2.9, -1, -95, "scar", 5, 1, { f: AIM | CROUCH, fire: 1 }]] },
  gungame: { map: "library", eye: [0, 1.5, 3.9], look: [0, 1.05, 0], cast: [[0, -0.5, 0, "magnum", 4, 4, { f: AIM }]], guns: [["sniper", -1.25, 1.75], ["scar", -1.2, 1.3], ["shotgun", -1.2, 0.85], ["ak", 1.2, 1.75], ["pdw", 1.2, 1.3], ["lmg", 1.2, 0.85]] },
  sniper: { map: "range", eye: [-1.5, 0.75, 2.9], look: [0.2, 0.3, 0], cast: [[0, 0, 28, "sniper", 4, 4, { f: PRONE | AIM, s: 2 }]] },
  survival: { map: "ruins", eye: [0.2, 1.7, 5.4], look: [0, 0.95, 0], cast: [[-1.9, 1.1, 75, "shotgun", 3, 3, { f: AIM }], [1.9, 0.7, -80, "smg", 2, 2, { f: AIM, fire: 1 }], [0.2, -2.6, 5, "ak", 0, 0, { f: AIM }]] },
  waves: { map: "ward", at: [6, 21], yaw: Math.PI, eye: [0.6, 1.95, 4.8], look: [-0.3, 1.1, 0], cast: [[1.15, 0.9, 165, "shotgun", 0, 0, { f: AIM, fire: 1 }]], dead: [[-1.6, -1.6, 0, 20, 0.7], [0.1, -3, 0, 0, 0.2], [-3.2, -4, 1, 25, 0.5], [2.6, -5, 5, -15, 0.9], [1, -5.6, 0, -5, 0.4], [-1.4, -6.2, 4, 5, 0.6], [-4.8, -7, 0, 25, 0.1], [4.6, -6.4, 0, -25, 0.3]] },
  classic: { map: "island", at: [16, 80], yaw: 0.35, eye: [0, 36, 12], look: [1, 33, 0], cast: [[-2.8, 0, 200, "fists", 0, 0, { f: CHUTE, y: 33.4 }], [4.4, -9, 190, "fists", 1, 1, { f: CHUTE, y: 32.4 }], [10, -26, 185, "fists", 2, 0, { f: CHUTE, y: 30.5 }]] },
};

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
page.on("pageerror", (e) => console.error(String(e)));
await page.goto(`${url}/?debug`);
await page.waitForFunction(() => window.__dz);
await page.evaluate(() => window.__dz.settings.setState({ quality: "high", adaptive: false, nickname: "Camera" }));
await page.waitForFunction(() => window.__dz.game.getState().worldReady, null, { timeout: 60000 });
const save = async (data, path, size, opts) => { await sharp(Buffer.from(data.split(",")[1], "base64")).resize(size).webp(opts).toFile(file(path)); console.log(path); };

const room = () => page.evaluate(async () => { const d = window.__dz; if (!d.net.state?.players) await d.net.create({ map: "island", size: "L", mode: "classic" }); });
const goTo = async (id, size) => {
  // The room has to be on a mode that is played there.
  const mode = { depot: "tdm", ruins: "tdm", library: "gungame", town: "hold", range: "sniper", ward: "waves" }[id] ?? "classic";
  await page.evaluate(([mode, map, size]) => { window.__dz.net.send("settings", { mode }); window.__dz.net.send("settings", { map, size: size ?? (map === "island" ? "XL" : "L") }); }, [mode, id, size]);
  await page.waitForFunction(([map, size]) => window.__dz.game.getState().mapReady?.startsWith(`${map}-${size ?? ""}`) && !window.__dz.game.getState().mapLoading, [id, size], { timeout: 60000 });
};

if (!what || what === "maps") {
  await mkdir(file("maps"), { recursive: true });
  await room();
  await page.waitForFunction(() => window.__dz.net.state?.players);
  for (const [id, [eye, look]] of Object.entries(VIEWS)) {
    if (only.length && !only.includes(id)) continue;
    await goTo(id);
    const data = await page.evaluate(async ([eye, look]) => {
      const d = window.__dz, e = d.engine, m = d.session.world.map, o = m.pois[0], h = (p) => m.height(p[0], p[2]) + p[1];
      for (const p of [eye, look]) { p[0] += o.x; p[2] += o.z; }
      e.clearActors();
      // Hold the camera still for a few frames so shadows, trees and grass settle around it, then read the last one.
      const real = [e.lobby, e.setFov]; let n = 0, data;
      e.lobby = () => { d.camera.position.set(eye[0], h(eye), eye[2]); real[1].call(e, 55); d.camera.lookAt(look[0], h(look), look[2]); };
      await new Promise((done) => { const f = () => { if (++n < 20) return requestAnimationFrame(f); e.post.render(d.scene, d.camera); data = d.gl.domElement.toDataURL("image/png"); done(); }; f(); });
      e.lobby = real[0];
      return data;
    }, [eye, look]);
    await save(data, `maps/${id}.webp`, { width: 1280, height: 720 }, { quality: 74 });
  }
}

// The small maps of the map selection, one for every size: a square around the middle that just holds the land.
if (!what || what === "minimaps") {
  await mkdir(file("minimaps"), { recursive: true });
  await room();
  await page.waitForFunction(() => window.__dz.net.state?.players);
  for (const id of Object.keys(VIEWS)) {
    if (only.length && !only.includes(id)) continue;
    for (const size of ["depot", "ruins", "library", "town", "range", "ward"].includes(id) ? ["A"] : id === "island" ? ["S", "L", "XL"] : ["S", "L"]) {
      await goTo(id, size);
      const data = await page.evaluate(() => {
        const d = window.__dz, map = d.session.world.map, from = d.mapImage(map)[0], k = from.width / map.grid.span, r = d.reach(map.id, map.size), c = document.createElement("canvas");
        c.width = c.height = 1024; const x = c.getContext("2d"); x.fillStyle = "rgb(36,72,92)"; x.fillRect(0, 0, 1024, 1024); x.imageSmoothingQuality = "high";
        x.drawImage(from, (map.grid.half - r) * k, (map.grid.half - r) * k, 2 * r * k, 2 * r * k, 0, 0, 1024, 1024);
        return c.toDataURL("image/png");
      });
      await save(data, `minimaps/${id}-${size}.webp`, { width: 560, height: 560 }, { quality: 72 });
    }
  }
}

if (!what || what === "modes") {
  await mkdir(file("modes"), { recursive: true });
  await room(); await page.waitForFunction(() => window.__dz.net.state?.players);
  for (const [id, scene] of Object.entries(MODES).sort((a, b) => a[1].map.localeCompare(b[1].map))) {
    if (only.length && !only.includes(id)) continue;
    await goTo(scene.map);
    const data = await page.evaluate(async (S) => {
      const d = window.__dz, e = d.engine, T = d.three, w = d.session.world, st = d.theme.stage, yaw = S.yaw ?? st.yaw, [cx, cz] = S.at ? [w.map.pois[0].x + S.at[0], w.map.pois[0].z + S.at[1]] : [st.x, st.z];
      const place = (right, up, near) => { const x = cx - Math.cos(yaw) * right - Math.sin(yaw) * near, z = cz + Math.sin(yaw) * right - Math.cos(yaw) * near; return [x, up, z]; };
      const base = w.map.height(cx, cz), made = [];
      const cast = S.cast.map(([right, near, turn, weapon, look, band, o]) => {
        const [x, , z] = place(right, 0, near), a = new d.Soldier(look, band, true), y = o.y === undefined ? w.groundAt(x, z, base + 3) : base + o.y;
        a.group.position.set(x, y, z); d.scene.add(a.group); made.push(a.group);
        const face = yaw + (turn * Math.PI) / 180, v = o.v ?? 0, f = (o.f ?? 0) | (o.y === undefined ? 8 : 0);
        return { a, o, pose: { vx: -Math.sin(face) * v, vy: o.y === undefined ? 0 : -6, vz: -Math.cos(face) * v, yaw: face, pitch: 0, flags: f, stance: o.s ?? (f & 1 ? 1 : 0), weapon, alive: !o.dead } };
      });
      for (const [kind, right, up] of S.guns ?? []) {
        const m = new T.Mesh(d.item(kind), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 })), [x, , z] = place(right, 0, 0.4);
        m.geometry.computeBoundingBox(); const mid = m.geometry.boundingBox.getCenter(new T.Vector3());
        m.rotation.y = yaw + (right < 0 ? -1 : 1) * Math.PI / 2; m.scale.setScalar(1.15); m.position.set(x, base + up, z).sub(mid.multiplyScalar(1.15).applyEuler(m.rotation)); m.castShadow = true;
        d.scene.add(m); made.push(m);
      }
      if (S.dead) {
        // Zombies: right, toward the camera, kind, turn, moment of their step.
        const view = new d.ZombieView();
        for (const [right, near, kind, turn, step] of S.dead) {
          const [x, , z] = place(right, 0, near), crowd = view.crowd[kind], big = kind === 5 ? 1.6 : 1;
          crowd.mesh.setMatrixAt(crowd.n, new T.Matrix4().compose(new T.Vector3(x, w.map.height(x, z), z), new T.Quaternion().setFromEuler(new T.Euler(0, yaw + (turn * Math.PI) / 180, 0, "YXZ")), new T.Vector3(big, big, big)));
          crowd.anim.setXYZW(crowd.n++, step * 6.28, 0.8, 0.6, 0);
        }
        for (const c of view.crowd) if (c.n) view.show(c);
        view.group.visible = true; d.scene.add(view.group); made.push(view.group);
      }
      const eye = place(S.eye[0], base + S.eye[1], S.eye[2]), look = place(S.look[0], base + S.look[1], S.look[2]);
      eye[1] = Math.max(eye[1], w.map.height(eye[0], eye[2]) + 0.4);
      const real = [e.lobby, e.setFov, e.hold.update]; let n = 0, data;
      const ring = S.ring && place(S.ring[0], base, S.ring[1]);
      e.hold.update = (h, c) => real[2](ring ? { x: ring[0], y: base, z: ring[2], r: S.ring[2], team: S.ring[3], fight: false, left: 0 } : null, c);
      e.lobby = (dt) => { e.clearActors(); for (const c of cast) c.a.update(Math.min(dt, 0.03), c.pose); d.camera.position.set(...eye); real[1].call(e, 42); d.camera.lookAt(...look); };
      await new Promise((done) => { const f = () => {
        if (++n < 70) return requestAnimationFrame(f);
        for (const c of cast) if (c.o.fire) e.fx.flash(c.a.muzzleWorld(new T.Vector3()), 0.5);
        e.post.render(d.scene, d.camera); data = d.gl.domElement.toDataURL("image/png"); done();
      }; f(); });
      [e.lobby, , e.hold.update] = real;
      for (const g of made) d.scene.remove(g);
      return data;
    }, scene);
    await save(data, `modes/${id}.webp`, { width: 640, height: 400 }, { quality: 76 });
  }
}

if (!what || what === "items") {
  await mkdir(file("items"), { recursive: true });
  for (const kind of await page.evaluate(() => [...window.__dz.guns, "ammo556", "ammo762", "ammo9", "ammo50", "shells", "frag", "smoke", "fuelcan", "medkit", "vest1", "vest2", "vest3", "helmet1", "helmet2", "helmet3", "ghillie", "flare", "stone"])) {
    if (only.length && !only.includes(kind)) continue;
    const data = await page.evaluate((kind) => {
      const d = window.__dz, T = d.three, gun = d.guns.includes(kind), geo = d.item(kind);
      d.engine.update = () => {};
      const scene = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 0.5625, -0.5625, 0.01, 20);
      geo.computeBoundingBox();
      const c = geo.boundingBox.getCenter(new T.Vector3());
      const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.15 }));
      mesh.position.copy(c).negate();
      const spin = new T.Group(); spin.add(mesh); scene.add(spin);
      // guns in profile, muzzle left; everything else from the front and a little above
      if (gun) spin.rotation.set(0.12, Math.PI / 2 - 0.18, 0, "XYZ"); else spin.rotation.set(kind.startsWith("vest") ? 1.15 : 0.5, kind.startsWith("helmet") ? 2.5 : -0.5, 0, "XYZ");
      const box = new T.Box3().setFromObject(spin, true), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
      const w = Math.max(size.x, size.y / 0.5625) * 0.53;
      Object.assign(cam, { left: -w, right: w, top: w * 0.5625, bottom: -w * 0.5625 }); cam.updateProjectionMatrix();
      cam.position.set(mid.x, mid.y, 5);
      const key = new T.DirectionalLight("#fff4e2", 5.5); key.position.set(-2, 4, 5); const rim = new T.DirectionalLight("#bcd0e4", 3); rim.position.set(3, 1, -2);
      scene.add(key, rim, new T.HemisphereLight("#dfe6ea", "#7d7768", 3.4));
      const gl = d.gl; gl.shadowMap.enabled = false; gl.setClearColor(0, 0); gl.toneMappingExposure = 1.25; gl.setRenderTarget(null); gl.clear(); gl.render(scene, cam);
      return gl.domElement.toDataURL("image/png");
    }, kind);
    await save(data, `items/${kind}.webp`, { width: 256, height: 144 }, { quality: 82 });
  }
}

// The kinds of zombies for the survival guide, in moonlight but clear to see.
if (!what || what === "zombies") {
  await mkdir(file("zombies"), { recursive: true });
  for (const [k, id] of ["hollow", "screamer", "sleeper", "climber", "spitter", "warden"].entries()) {
    if (only.length && !only.includes(id)) continue;
    const data = await page.evaluate((k) => {
      const d = window.__dz, T = d.three, view = new d.ZombieView(), crowd = view.crowd[k], down = k === 2;
      d.engine.update = () => {};
      const [turn, lift] = down ? [-Math.PI / 2, 0.24] : [0, 0], yaw = [2.7, 2.75, 1.95, 2.35, 2.6, 2.65][k];
      crowd.mesh.setMatrixAt(0, new T.Matrix4().compose(new T.Vector3(down ? Math.sin(yaw) * 0.9 : 0, lift, down ? Math.cos(yaw) * 0.9 : 0), new T.Quaternion().setFromEuler(new T.Euler(turn, yaw, 0, "YXZ")), new T.Vector3(1, 1, 1)));
      crowd.anim.setXYZW(0, 1.1, [0.45, 0.15, 0, 0.6, 0.2, 0.3][k], [0.75, -1, 0, 0, 0.1, 0.2][k], 0); crowd.n = 1; view.show(crowd); view.group.visible = true;
      const scene = new T.Scene(); scene.add(view.group);
      const [w, y] = [[0.98, 0.88], [1.02, 0.94], [0.95, 0.25], [0.8, 0.5], [0.98, 0.88], [1.02, 0.92]][k], cam = new T.OrthographicCamera(-w * 16 / 9, w * 16 / 9, w, -w, 0.1, 30);
      cam.position.set(0, y + (down ? 3 : 1.1), 6); cam.lookAt(0, y, 0);
      const key = new T.DirectionalLight("#dbe6f2", 7); key.position.set(-3, 4, 5); const rim = new T.DirectionalLight("#9fc0e6", 9); rim.position.set(3, 3, -4);
      scene.add(key, rim, new T.HemisphereLight("#c4d2e0", "#5a5850", 4));
      const gl = d.gl; gl.shadowMap.enabled = false; gl.setClearColor(0, 0); gl.toneMappingExposure = 1.4; gl.setRenderTarget(null); gl.clear(); gl.render(scene, cam);
      const c = document.createElement("canvas"), from = gl.domElement, h = from.height; c.width = c.height = 640; c.getContext("2d").drawImage(from, (from.width - h) / 2, 0, h, h, 0, 0, 640, 640);
      return c.toDataURL("image/png");
    }, k);
    await save(data, `zombies/${id}.webp`, { width: 320, height: 320 }, { quality: 82 });
  }
}
await browser.close();
