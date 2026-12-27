"use client";

import { useEffect, useState } from "react";
import { MAPS, MAP_IDS, type MapId } from "@dropzone/shared";
import { useGame } from "@/stores/game";
import { Btn } from "./ui";

/** Screenshots taken in the game itself by scripts/render-previews.mjs. */
export function MapImage({ id, className = "" }: { id: MapId; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed
  return <img src={`/maps/${id}.webp`} alt={`${MAPS[id].name} seen from above`} draggable={false} className={`bg-steel object-cover ${className}`} />;
}

/** The chosen map as everyone in the room sees it. */
export function MapCard({ value, onPick }: { value: MapId; onPick?: (id: MapId) => void }) {
  const [open, setOpen] = useState(false);
  const m = MAPS[value], loading = useGame((s) => s.mapLoading === value), loaded = useGame((s) => s.loaded), inRoom = useGame((s) => s.screen === "lobby");
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)} className="relative block w-full text-left" aria-label={`${m.name}. ${onPick ? "Change map" : "Map details"}`} data-testid="map-card">
        <MapImage id={value} className="aspect-[16/9] w-full border border-line short:aspect-[2/1]" />
        {loading && inRoom && <span className="absolute inset-x-0 bottom-0 block h-1.5 bg-ink/70"><span className="block h-full bg-ember transition-[width] duration-200" style={{ width: `${Math.round(loaded * 100)}%` }} /></span>}
      </button>
      <div className="mt-3 flex items-start gap-3 short:mt-1.5 short:items-center short:gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-display text-3xl font-bold uppercase leading-none short:text-xl short:leading-none" data-testid="map-name">{m.name}</p>
          <p className={`mt-1 text-ash ${loading && inRoom ? "" : "short:hidden"}`}>{loading && inRoom ? `Loading, ${Math.round(loaded * 100)}%` : `${m.environment}. ${m.size}`}</p>
        </div>
        <button type="button" className="min-h-11 shrink-0 px-1 font-display text-lg font-semibold underline underline-offset-4" onClick={() => setOpen(true)} data-testid="map-open">{onPick ? <>Change<span className="short:hidden"> map</span></> : "Details"}</button>
      </div>
      {open && <MapDialog value={value} onPick={onPick} onClose={() => setOpen(false)} />}
    </div>
  );
}

function MapDialog({ value, onPick, onClose }: { value: MapId; onPick?: (id: MapId) => void; onClose: () => void }) {
  const [look, setLook] = useState(value), m = MAPS[look];
  useEffect(() => setLook(value), [value]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label="Maps" className="fixed inset-0 z-40 flex bg-ink tall:flex-col" data-testid="map-dialog">
      <div className="relative min-h-0 min-w-0 flex-1">
        <MapImage key={look} id={look} className="absolute inset-0 size-full" />
        <div className="absolute inset-x-0 bottom-0 bg-ink/85 px-10 py-7 touch:py-3 touch:pl-[calc(var(--sl)+20px)] touch:pr-5">
          <h2 className="font-stencil text-6xl leading-none touch:text-4xl">{m.name}</h2>
          <div className="mt-4 grid gap-x-12 gap-y-3 text-lg leading-snug lg:grid-cols-[1.1fr_1fr] touch:mt-2 touch:text-base short:hidden">
            <div>
              <p>{m.blurb}</p>
              <p className="mt-2 text-ash">{m.environment}. {m.size}.</p>
            </div>
            <ul className="tall:hidden">{m.features.map((f) => <li key={f} className="border-b border-line py-1 first:border-t">{f}</li>)}</ul>
          </div>
          <p className="mt-1 hidden text-base leading-snug short:block">{m.blurb} <span className="text-ash">{m.size}.</span></p>
        </div>
      </div>
      <div className="flex w-80 shrink-0 flex-col border-l border-line bg-coal tall:w-full tall:border-l-0 tall:border-t touch:pr-[var(--sr)] short:w-72">
        <p className="px-5 pb-3 pt-6 text-ash touch:pb-1 touch:pt-3">{onPick ? "Pick a map for the room" : "The host picks the map"}</p>
        <ul className="min-h-0 flex-1 overflow-y-auto touch:overscroll-contain tall:flex tall:flex-none tall:overflow-x-auto">
          {MAP_IDS.map((id) => (
            <li key={id} className="tall:shrink-0">
              <button type="button" aria-pressed={id === look} onClick={() => setLook(id)} data-testid={`map-${id}`}
                className={`flex w-full items-center gap-4 border-l-4 px-4 py-2.5 text-left touch:gap-3 touch:py-1.5 tall:flex-col tall:items-start tall:gap-1 tall:border-b-4 tall:border-l-0 ${id === look ? "border-ember bg-steel" : "border-transparent hover:bg-steel/50"}`}>
                <MapImage id={id} className="aspect-[16/9] w-28 shrink-0 short:w-20" />
                <span className="min-w-0">
                  <span className="block font-display text-xl font-semibold leading-tight touch:text-lg">{MAPS[id].name}</span>
                  <span className={`block leading-tight short:text-sm ${id === value ? "text-ember" : "text-ash"}`}>{id === value ? "Selected" : MAPS[id].environment}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-3 p-5 touch:gap-2 touch:p-3 touch:pb-[calc(var(--sb)+12px)]">
          {onPick && <Btn main className="flex-1 px-2" onClick={() => { if (look !== value) onPick(look); onClose(); }} data-testid="map-use">{look === value ? "Keep map" : "Use map"}</Btn>}
          <Btn className={onPick ? "px-4" : "flex-1"} onClick={onClose}>Close</Btn>
        </div>
      </div>
    </div>
  );
}
