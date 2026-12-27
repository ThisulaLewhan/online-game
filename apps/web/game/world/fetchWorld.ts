import { addWorld, hasWorld, loadWorld, type MapId, type MapSize, type World } from "@dropzone/shared";
import type { MapJob, MapNews } from "./mapWorker";

/** The world of a map, built in a worker. Browsers that refuse workers build it here, in small steps. */
export async function fetchWorld(id: MapId, size: MapSize, onProgress: (p: number) => void): Promise<World> {
  if (hasWorld(id, size) || typeof Worker === "undefined") return loadWorld(id, size, onProgress);
  try {
    return await new Promise<World>((ok, bad) => {
      const w = new Worker(new URL("./mapWorker.ts", import.meta.url), { type: "module" });
      const stop = (e: unknown) => { w.terminate(); bad(e); };
      w.onerror = stop; w.onmessageerror = stop;
      w.onmessage = ({ data }: MessageEvent<MapNews>) => {
        if ("at" in data) return onProgress(data.at);
        w.terminate(); onProgress(1);
        try { ok(addWorld(id, size, data.map)); } catch (e) { bad(e); }
      };
      w.postMessage({ id, size } satisfies MapJob);
    });
  } catch { return loadWorld(id, size, onProgress); }
}
