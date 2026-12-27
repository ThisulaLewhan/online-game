"use client";

import { MAPS, type MapId } from "@dropzone/shared";

/** Screenshots taken in the game itself by scripts/render-previews.mjs. */
export function MapImage({ id, className = "", first }: { id: MapId; className?: string; /** the biggest thing on the first screen */ first?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed
  return <img src={`/maps/${id}.webp`} alt={`${MAPS[id].name} seen from above`} draggable={false} decoding="async" {...(first ? { fetchPriority: "high" as const } : { loading: "lazy" as const })} className={`bg-steel object-cover ${className}`} />;
}
