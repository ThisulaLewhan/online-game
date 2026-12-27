import { buildSteps, packMap, type MapId, type MapSize } from "@dropzone/shared";

/** Builds maps away from the page, so menus stay smooth while the hills are being worked out. */
export interface MapJob { id: MapId; size: MapSize }
export type MapNews = { at: number } | { map: ReturnType<typeof packMap> };

const page = self as unknown as { onmessage: ((e: MessageEvent<MapJob>) => void) | null; postMessage(m: MapNews, transfer?: Transferable[]): void };
page.onmessage = ({ data: { id, size } }) => {
  const steps = buildSteps(id, size);
  for (;;) {
    const s = steps.next();
    if (!s.done) { page.postMessage({ at: s.value }); continue; }
    const map = packMap(s.value);
    page.postMessage({ map }, [map.heights.buffer, map.road.buffer, map.pad.buffer, map.forest.buffer] as ArrayBuffer[]);
    return;
  }
};
