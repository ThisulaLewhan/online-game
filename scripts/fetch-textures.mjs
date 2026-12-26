// Downloads CC0 textures from Poly Haven and converts them to small WebP files.
// The results are committed, so this only needs to run when changing the texture set.
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";

const OUT = new URL("../apps/web/public/textures/", import.meta.url);
/** output name -> [Poly Haven asset id, output size] */
const SET = {
  grass: ["sparse_grass", 512],
  forest: ["forest_ground_04", 512],
  dirt: ["gravel_road", 512],
  rock: ["aerial_rocks_02", 512],
  sand: ["coast_sand_01", 512],
  boulder: ["rock_face_03", 512],
  plaster: ["worn_plaster_wall", 512],
  concrete: ["concrete_wall_006", 512],
  planks: ["weathered_planks", 512],
  corrugated: ["corrugated_iron_02", 512],
  roof: ["clay_roof_tiles_02", 512],
  brick: ["red_brick_03", 512],
  metal: ["green_metal_rust", 512],
  bark: ["pine_bark", 256],
};

await mkdir(OUT, { recursive: true });
const get = async (url) => {
  const res = await fetch(url, { headers: { "User-Agent": "texture-fetch-script" } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
};
await Promise.all(
  Object.entries(SET).map(async ([name, [id, size]]) => {
    const files = await (await get(`https://api.polyhaven.com/files/${id}`)).json();
    for (const [key, suffix, quality] of [["Diffuse", "d", 78], ["nor_gl", "n", 82]]) {
      const src = files[key]?.["1k"]?.jpg?.url;
      if (!src) throw new Error(`${id} has no ${key}`);
      const buf = Buffer.from(await (await get(src)).arrayBuffer());
      const out = await sharp(buf).resize(size, size).webp({ quality }).toBuffer();
      await writeFile(new URL(`${name}_${suffix}.webp`, OUT), out);
      console.log(name, suffix, id, out.length);
    }
  }),
);
