// Takes the map screenshots and item pictures from the running game and writes them to apps/web/public.
// Run it again after changing a map, a theme or a weapon model:
//   1. start the game server and the web app
//   2. npm install --no-save playwright-core
//   3. node scripts/render-previews.mjs http://localhost:3000 [maps|items] [map id ...]
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import sharp from "sharp";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url)("playwright-core");
const url = process.argv[2] ?? "http://localhost:3000", what = process.argv[3], only = process.argv.slice(4);
const out = new URL("../apps/web/public/", import.meta.url), file = (p) => decodeURIComponent(new URL(p, out).pathname).replace(/^\/([A-Z]:)/, "$1");

/** where the camera stands and what it looks at; heights are above the ground */
const VIEWS = {
  island: [[74, 24, 66], [-6, 4, -20]],
  valley: [[-108, 15, 88], [-66, 2, 6]],
  desert: [[56, 17, 68], [0, 3, 6]],
  urban: [[23, 13, 74], [21, 4, -10]],
  mountain: [[58, 44, 26], [2, 2, -26]],
};

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
page.on("pageerror", (e) => console.error(String(e)));
await page.goto(`${url}/?debug`);
await page.waitForFunction(() => window.__dz);
await page.evaluate(() => window.__dz.settings.setState({ quality: "high", adaptive: false, nickname: "Camera" }));
await page.waitForFunction(() => window.__dz.game.getState().worldReady, null, { timeout: 60000 });
const save = async (data, path, size, opts) => { await sharp(Buffer.from(data.split(",")[1], "base64")).resize(size).webp(opts).toFile(file(path)); console.log(path); };

if (what !== "items") {
  await mkdir(file("maps"), { recursive: true });
  await page.evaluate(() => window.__dz.net.create({ map: "island", mode: "ffa", minPlayers: 1, duration: 5, target: 10, respawn: 3, area: 0, weapons: 255, shrink: false }));
  await page.waitForFunction(() => window.__dz.net.state?.players);
  for (const [id, [eye, look]] of Object.entries(VIEWS)) {
    if (only.length && !only.includes(id)) continue;
    await page.evaluate((map) => window.__dz.net.send("settings", { map }), id);
    await page.waitForFunction((map) => window.__dz.game.getState().mapReady === map && !window.__dz.game.getState().mapLoading, id, { timeout: 60000 });
    const data = await page.evaluate(async ([eye, look]) => {
      const d = window.__dz, e = d.engine, h = (p) => d.session.world.map.height(p[0], p[2]) + p[1];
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

if (what !== "maps") {
  await mkdir(file("items"), { recursive: true });
  for (const kind of await page.evaluate(() => [...window.__dz.guns, "ammo556", "ammo762", "ammo9", "ammo50", "shells", "frag", "smoke", "fuelcan", "medkit", "vest1", "vest2", "helmet1", "helmet2"])) {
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
await browser.close();
