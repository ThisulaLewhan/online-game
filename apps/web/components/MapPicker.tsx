"use client";

import { MAPS, MAP_SIZES, acrossOf, layoutOf, sizesOf, type MapId, type MapSize } from "@dropzone/shared";

/** Screenshots taken in the game itself by scripts/render-previews.mjs. */
export function MapImage({ id, className = "", first }: { id: MapId; className?: string; /** the biggest thing on the first screen */ first?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed
  return <img src={`/maps/${id}.webp`} alt={`${MAPS[id].name} seen from above`} draggable={false} decoding="async" {...(first ? { fetchPriority: "high" as const } : { loading: "lazy" as const })} className={`bg-steel object-cover ${className}`} />;
}

/**
 * The map as it looks on the small map, with a bar to read distances from. A small version takes up less of the frame than a
 * large one of the same map, so the choice of size can be seen.
 */
export function MiniMap({ id, size, className = "", plain }: { id: MapId; size: MapSize; className?: string; /** leaves out how far it is across */ plain?: boolean }) {
  const own = layoutOf(id, size).radius * 2, most = layoutOf(id, sizesOf(id).at(-1)!).radius * 2, view = Math.max(own, most * 0.45) * 1.04;
  const bar = [1000, 500, 200, 100, 50, 20, 10].find((m) => m <= view * 0.34)!, across = acrossOf(id, size);
  return (
    <figure className={`bg-[rgb(36,72,92)] ${className}`} data-testid="mini-map" data-map={`${id}-${size}`}>
      <div className="relative aspect-square overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
        <img key={`${id}-${size}`} src={`/minimaps/${id}-${size}.webp`} alt={`Map of ${MAPS[id].name}, ${size === "A" ? "" : `${MAP_SIZES[size].name.toLowerCase()}, `}${across}`} draggable={false} decoding="async" className="absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2" style={{ width: `${(own / view) * 100}%` }} />
      </div>
      <figcaption className="flex items-end justify-between gap-2 whitespace-nowrap bg-coal px-2 pb-1.5 pt-1 text-[0.8125rem] leading-tight">
        <span>{!plain && across}</span>
        <span className="text-right" style={{ width: `${(bar / view) * 100}%` }}>{bar} m<i className="mt-0.5 block h-1 border-x border-b border-bone" /></span>
      </figcaption>
    </figure>
  );
}
