"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  CLASS_IDS, CLASS_NAMES, MAPS, MAP_IDS, MAP_SIZES, MAX_PLAYERS, MODES, sidesLabel, RANDOM_AREA, RESPAWNS, WEAPONS, acrossOf, durationsOf, gunLadder, layoutOf, mergeSettings, targetsOf,
  type GameModeId, type MapId, type MapSize, type MatchSettings,
} from "@dropzone/shared";
import { sfx } from "@/game/audio";
import { useTouch } from "@/lib/device";
import { useGame } from "@/stores/game";
import { ItemImage } from "../hud/items";
import { MapImage } from "../MapPicker";
import { Btn } from "../ui";
import { Facts, MODE_GROUPS, ModeImage, targetLabel } from "./MatchSetup";

/** The limits of a match in a few words. */
export function brief(s: MatchSettings) {
  const m = MODES[s.mode], out: string[] = [];
  if (s.duration) out.push(`${s.duration} min`);
  if (!m.royale && m.hasTarget && s.target) out.push(s.mode === "hold" ? `first to ${s.target} points` : `first to ${s.target}`);
  return out.join(", ") || (m.teams ? sidesLabel(m) : "Solo");
}

/** What the next match is, as one thing to press. Used in the lobby and when making a room. */
export function MatchCard({ s, onClick, canEdit }: { s: MatchSettings; onClick: () => void; canEdit: boolean }) {
  const inRoom = useGame((g) => g.screen === "lobby"), loading = useGame((g) => g.mapLoading === s.map) && inRoom, loaded = useGame((g) => g.loaded);
  return (
    <button type="button" onClick={() => { sfx.ui(); onClick(); }} data-testid="match-card" aria-label={`${MODES[s.mode].name} on ${MAPS[s.map].name}. ${canEdit ? "Change mode, map and rules" : "See the rules"}`}
      className="relative flex w-full items-stretch overflow-hidden border border-line bg-coal/95 text-left hover:border-ash active:bg-steel">
      <span className="relative w-[24%] shrink-0"><ModeImage id={s.mode} className="absolute inset-0 size-full" /></span>
      <span className="min-w-0 flex-1 py-2 pl-2.5 pr-1.5 desk:py-3 desk:pl-4">
        <b className="block truncate font-display text-xl font-bold leading-tight desk:text-2xl desk:leading-tight" data-testid="mode-name">{MODES[s.mode].name}</b>
        <span className="block truncate leading-tight">{MAPS[s.map].name}, {MAP_SIZES[s.size].name.toLowerCase()}</span>
        <span className="block truncate text-sm leading-tight text-ash desk:text-base desk:leading-tight">{loading ? `Loading map, ${Math.round(loaded * 100)}%` : brief(s)}</span>
      </span>
      <span className="flex w-[3.25rem] shrink-0 flex-col items-center justify-center border-l border-line font-display text-sm desk:w-[4.5rem] desk:text-base font-semibold text-ember">
        <svg viewBox="0 0 20 20" className="mb-0.5 size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>{canEdit ? <path d="M3 6h9M16 6h1M3 14h1M8 14h9M14 3.500v5M6 11.500v5" /> : <path d="M7 4l6 6-6 6" />}</svg>
        {canEdit ? "Change" : "Rules"}
      </span>
      {loading && <span className="absolute inset-x-0 bottom-0 block h-1 bg-ink/70"><span className="block h-full bg-ember transition-[width] duration-200" style={{ width: `${Math.round(loaded * 100)}%` }} /></span>}
    </button>
  );
}

const Tick = () => <svg viewBox="0 0 20 20" className="absolute right-1 top-1 size-6 bg-ember p-1" fill="none" stroke="#1a130b" strokeWidth="3" aria-hidden><path d="M3 10.500l5 5L17 5" /></svg>;
/** A picture to pick, with its name on it. */
function Tile({ on, name, note, onPick, testid, children, className = "" }: { on: boolean; name: string; note: string; onPick: () => void; testid: string; children: ReactNode; className?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} data-testid={testid} onClick={() => { sfx.ui(); onPick(); }} className={`relative block overflow-hidden bg-steel text-left outline-offset-[-3px] ${on ? "outline outline-[3px] outline-ember" : "opacity-80 hover:opacity-100"} ${className}`}>
      {children}
      <span className={`absolute inset-x-0 bottom-0 px-2 py-1 ${on ? "bg-ink/90" : "bg-ink/75"}`}>
        <b className="block truncate font-display text-lg font-semibold leading-tight">{name}</b>
        <span className="block truncate text-[0.8125rem] leading-tight text-ash">{note}</span>
      </span>
      {on && <Tick />}
    </button>
  );
}

/** One rule: what it is on the left, every answer in view on the right. */
function Rule<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center gap-4 border-b border-steel py-2 tall:block" role="radiogroup" aria-label={label}>
      <span className="w-40 shrink-0 leading-tight desk:w-60 tall:mb-1.5 tall:block tall:w-auto">{label}</span>
      <span className="flex min-w-0 flex-1 gap-1.5">
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={o.id === value} onClick={() => { sfx.ui(); onChange(o.id); }}
            className={`h-11 min-w-0 flex-1 font-display text-lg font-semibold leading-none ${o.id === value ? "bg-ember text-[#1a130b]" : "bg-steel hover:bg-line active:bg-line"}`}>{o.name}</button>
        ))}
      </span>
    </div>
  );
}

type Tab = "mode" | "map" | "rules";
const num = (list: readonly number[], none = "None") => list.map((id) => ({ id, name: id ? String(id) : none }));

/** Mode, map and rules on a screen of their own. Nothing changes for the room until it is confirmed. */
export default function MatchPicker({ value, canEdit, onDone, onClose }: { value: MatchSettings; canEdit: boolean; onDone: (s: MatchSettings) => void; onClose: () => void }) {
  const touch = useTouch(), [s, setS] = useState(value), [tab, setTab] = useState<Tab>("mode");
  const set = (p: Partial<MatchSettings>) => setS((q) => mergeSettings(q, p)), m = MODES[s.mode], map = MAPS[s.map];
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  const tabs: [Tab, string, string][] = [["mode", "Mode", m.name], ["map", "Map", `${map.name}, ${s.size}`], ["rules", "Rules", brief(s)]];
  return (
    <div role="dialog" aria-modal="true" aria-label={canEdit ? "Mode, map and rules" : "Rules of this match"} data-testid="match-picker"
      className="fixed inset-0 z-40 grid grid-cols-[calc(11.500rem+var(--sl))_minmax(0,1fr)] desk:grid-cols-[17rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] bg-ink tall:grid-cols-1 tall:grid-rows-[auto_minmax(0,1fr)_auto]">
      <div className="flex min-h-0 flex-col overflow-y-auto border-r border-line bg-coal pl-[var(--sl)] pt-[var(--st)] tall:border-b tall:border-r-0">
        <button type="button" onClick={() => { sfx.ui(); onClose(); }} className="flex h-12 shrink-0 items-center gap-2 px-4 font-display text-lg font-semibold hover:bg-steel active:bg-steel desk:h-16 desk:px-5 desk:text-xl" data-testid="picker-close">
          <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.500" aria-hidden><path d="M12 4l-6 6 6 6" /></svg>Back
        </button>
        {canEdit ? (
          <div role="tablist" className="tall:flex">
            {tabs.map(([id, name, now]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`tab-${id}`} onClick={() => { sfx.ui(); setTab(id); }}
                className={`block w-full min-w-0 border-l-4 py-2 pl-3 pr-2 text-left tall:flex-1 tall:border-b-4 tall:border-l-0 desk:py-3 desk:pl-4 ${tab === id ? "border-ember bg-steel" : "border-transparent hover:bg-steel/50"}`}>
                <b className="block font-display text-xl font-semibold leading-tight desk:text-2xl desk:leading-tight">{name}</b>
                <span className={`block truncate text-sm leading-tight desk:text-base desk:leading-tight ${tab === id ? "text-ember" : "text-ash"}`}>{now}</span>
              </button>
            ))}
          </div>
        ) : <p className="px-4 pt-1 leading-snug text-ash tall:pb-3">The host picks the mode, map and rules.</p>}
      </div>

      <div key={tab} className="row-span-2 min-h-0 overflow-y-auto overscroll-contain py-[calc(var(--st)+12px)] pl-4 pr-[calc(var(--sr)+14px)] tall:row-span-1 tall:py-3 tall:pl-3 tall:pr-3 desk:p-6 desk:[&>*]:max-w-[76rem]">
        {!canEdit ? (
          <div className="grid grid-cols-2 gap-5 tall:grid-cols-1">
            <div>
              <ModeImage id={s.mode} className="aspect-[5/2] w-full" /><h2 className="mt-2 font-display text-2xl font-bold leading-tight">{m.name}</h2><p className="leading-snug text-ash">{m.summary}</p>
            </div>
            <div>
              <MapImage id={s.map} className="aspect-[5/2] w-full" /><h2 className="mt-2 font-display text-2xl font-bold leading-tight">{map.name}</h2><p className="leading-snug text-ash">{map.environment}. {acrossOf(s.map, s.size)}.</p>
            </div>
            <div className="col-span-2 tall:col-span-1"><Facts s={s} /></div>
          </div>
        ) : tab === "mode" ? (
          <div role="radiogroup" aria-label="Game mode" className="space-y-3">
            <p className="leading-snug desk:text-lg" data-testid="mode-about">{m.summary}</p>
            {MODE_GROUPS.map(([title, ids]) => (
              <section key={title}>
                <h2 className="mb-1.5 text-ash">{title}</h2>
                <div className="grid grid-cols-3 gap-2 tall:grid-cols-2 desk:grid-cols-4 desk:gap-3">
                  {ids.map((id) => <Tile key={id} testid={`mode-${id}`} on={id === s.mode} name={MODES[id].name} note={sidesLabel(MODES[id])} onPick={() => id !== s.mode && set({ mode: id as GameModeId })}><ModeImage id={id} className="aspect-[8/5] w-full desk:aspect-[2/1]" /></Tile>)}
                </div>
              </section>
            ))}
          </div>
        ) : tab === "map" ? (
          <div>
            <div className="grid grid-cols-3 gap-2 tall:grid-cols-2 desk:gap-3">
              <div role="radiogroup" aria-label="Map" className="contents">
                {MAP_IDS.map((id: MapId) => <Tile key={id} testid={`map-${id}`} on={id === s.map} name={MAPS[id].name} note={MAPS[id].environment} onPick={() => set({ map: id })}><MapImage id={id} className="aspect-[8/5] w-full" /></Tile>)}
              </div>
              <div role="radiogroup" aria-label="Map size" className="flex flex-col gap-2" data-testid="map-size">
                {(Object.keys(MAP_SIZES) as MapSize[]).map((id) => (
                  <button key={id} type="button" role="radio" aria-checked={id === s.size} onClick={() => { sfx.ui(); set({ size: id }); }} className={`min-h-11 flex-1 px-3 text-left leading-tight ${id === s.size ? "bg-ember text-[#1a130b]" : "bg-steel hover:bg-line active:bg-line"}`}>
                    <b className="block font-display text-lg font-semibold leading-tight">{MAP_SIZES[id].name}</b><span className="block truncate text-[0.8125rem]">{acrossOf(s.map, id)}</span>
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-3 leading-snug"><b className="font-display text-lg font-semibold">{map.name}.</b> {map.blurb}</p>
            {!touch && <ul className="mt-3 grid grid-cols-2 gap-x-8">{map.features.map((x) => <li key={x} className="border-b border-steel py-1.5 text-ash">{x}</li>)}</ul>}
          </div>
        ) : (
          <div>
            {durationsOf(s.mode).length > 0 && <Rule label="Match length in minutes" value={s.duration} options={num(durationsOf(s.mode))} onChange={(duration) => set({ duration })} />}
            {!m.royale && m.hasTarget && <Rule label={targetLabel(s)} value={s.target} options={num(targetsOf(s.mode))} onChange={(target) => set({ target })} />}
            {!m.royale && m.respawns && <Rule label="Respawn delay in seconds" value={s.respawn} options={num(RESPAWNS, "0")} onChange={(respawn) => set({ respawn })} />}
            {s.mode === "survival" && <Rule<number> label="Arena edge" value={s.shrink ? 1 : 0} options={[{ id: 0, name: "Stays put" }, { id: 1, name: "Closes in" }]} onChange={(v) => set({ shrink: v === 1 })} />}
            {s.mode === "gungame" && <p className="border-b border-steel py-2 text-ash">{gunLadder(s).length} weapons to clear. Removing weapon types below makes the list shorter.</p>}
            <Rule label="Players needed to start" value={s.minPlayers} options={num(Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1))} onChange={(minPlayers) => set({ minPlayers })} />
            {m.picksWeapons && (
              <section className="border-b border-steel py-3">
                <h2 className="mb-2">Weapons allowed</h2>
                <div className="grid grid-cols-4 gap-2 tall:grid-cols-2 desk:gap-3">
                  {CLASS_IDS.map((c, i) => {
                    const on = !!(s.weapons & (1 << i)), last = s.weapons === 1 << i;
                    return (
                      <button key={c} type="button" aria-pressed={on} disabled={last} onClick={() => { sfx.ui(); set({ weapons: s.weapons ^ (1 << i) }); }} className={`relative px-2 pb-1.5 pt-1 text-left hover:bg-line desk:px-3 ${on ? "bg-steel" : "bg-coal text-ash"}`}>
                        <ItemImage kind={Object.values(WEAPONS).find((w) => w.cls === c)!.id} className={`h-9 w-full desk:h-14 ${on ? "" : "opacity-35"}`} />
                        <b className="block truncate font-display font-semibold leading-tight">{CLASS_NAMES[c]}</b>
                        {on ? <Tick /> : <span className="absolute right-1 top-1 size-6 border-2 border-line" />}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
            {!m.royale && (
              <section className="py-3" role="radiogroup" aria-label="Location">
                <h2 className="mb-2">Location on {map.name}</h2>
                <div className="grid grid-cols-4 gap-2 tall:grid-cols-2">
                  {[RANDOM_AREA, ...layoutOf(s.map, s.size).areas.keys()].map((i) => (
                    <button key={i} type="button" role="radio" aria-checked={i === s.area} onClick={() => { sfx.ui(); set({ area: i }); }} className={`min-h-11 px-2 text-left font-display font-semibold leading-tight ${i === s.area ? "bg-ember text-[#1a130b]" : "bg-steel hover:bg-line active:bg-line"}`}>{i === RANDOM_AREA ? "Random" : layoutOf(s.map, s.size).areas[i]}</button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {canEdit && (
        <div className="border-r border-line bg-coal p-3 pb-[calc(var(--sb)+12px)] pl-[calc(var(--sl)+12px)] tall:order-last tall:border-r-0 tall:border-t tall:pl-3">
          <Btn main className="h-14 w-full text-2xl" onClick={() => { onDone(s); onClose(); }} data-testid="picker-done">Confirm</Btn>
        </div>
      )}
    </div>
  );
}
