import { expect, it } from "vitest";
import { getWorld, type MapId, type MapSize } from "@dropzone/shared";
import { clearStage, themeOf } from "../game/world/themes";

const ALL: [MapId, MapSize][] = [["island", "XL"], ["island", "L"], ["island", "S"], ["valley", "L"], ["valley", "S"], ["desert", "L"], ["desert", "S"], ["urban", "L"], ["urban", "S"], ["mountain", "L"], ["mountain", "S"], ["depot", "A"], ["ruins", "A"], ["town", "A"], ["range", "A"]] as [MapId, MapSize][];

it("puts the lobby where no grass and at most one bush is near the players", () => {
  const hidden: string[] = [];
  for (const [id, size] of ALL) {
    const w = getWorld(id, size), t = clearStage(w, themeOf(w.map).stage), x = t.x - Math.sin(t.yaw) * 1.5, z = t.z - Math.cos(t.yaw) * 1.5;
    const near = (q: { x: number; z: number }) => Math.hypot(q.x - x, q.z - z) < 4.5, grass = w.map.tall.filter(near).length, bushes = w.map.bushes.filter(near).length;
    if (grass || bushes > 1) hidden.push(`${w.map.key}: ${grass} and ${bushes} at ${t.x.toFixed(0)},${t.z.toFixed(0)}`);
  }
  expect(hidden).toEqual([]);
}, 60000);
