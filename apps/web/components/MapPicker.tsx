"use client";

import { MAPS, type MapId } from "@dropzone/shared";

/** Screenshots taken in the game itself by scripts/render-previews.mjs. */
export function MapImage({ id, className = "" }: { id: MapId; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed
  return <img src={`/maps/${id}.webp`} alt={`${MAPS[id].name} seen from above`} draggable={false} className={`bg-steel object-cover ${className}`} />;
}
