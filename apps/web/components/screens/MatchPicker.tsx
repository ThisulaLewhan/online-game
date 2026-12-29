"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  LADDER, MAPS, MAP_SIZES, MODES, RESPAWN_S, SQUAD_NAMES, BOT_SKILLS, MAX_BOTS, aboutMap, acrossOf, mayBots, durationsOf, isWaves, mayHaunt, mayRecall, RECALL_TOWERS, mapsOf, mergeSettings, rulesOf, squadsOf, sizesOf, targetsOf,
  type GameModeId, type MatchSettings, type RoyaleSize,
} from "@dropzone/shared";
import { sfx } from "@/game/audio";
import { useTouch } from "@/lib/device";
import { useGame } from "@/stores/game";
import { MapImage, MiniMap } from "../MapPicker";
import { Btn } from "../ui";
import { Facts, ModeImage, targetLabel } from "./MatchSetup";

/** The limits of a match in a few words. */
export function brief(s: MatchSettings) {
  const m = MODES[s.mode], out: string[] = isWaves(s) ? [s.target ? `${s.target} waves` : "Endless"] : [SQUAD_NAMES[s.squad]];
  if (s.duration) out.push(`${s.duration} min`);
  if (s.zombies) out.push("zombies");
  if (s.bots) out.push(s.bots === 1 ? "1 bot" : `${s.bots} bots`);
  if (!m.royale && m.hasTarget && s.target && !isWaves(s)) out.push(s.mode === "hold" ? `first to ${s.target} points` : `first to ${s.target}`);
  return out.join(", ");
}

/** What the next match is, as one thing to press. Used in the lobby and when making a room. */
export function MatchCard({ s, onClick, canEdit }: { s: MatchSettings; onClick: () => void; canEdit: boolean }) {
  const inRoom = useGame((g) => g.screen === "lobby"), loading = useGame((g) => g.mapLoading === s.map) && inRoom, loaded = useGame((g) => g.loaded);
  return (
    <button type="button" onClick={() => { sfx.ui(); onClick(); }} data-testid="match-card" aria-label={`${MODES[s.mode].name} on ${MAPS[s.map].name}. ${canEdit ? "Change mode and map" : "See the rules"}`}
      className="relative flex w-full items-stretch overflow-hidden border border-line bg-coal/95 text-left hover:border-ash active:bg-steel">
      <span className="relative w-[24%] shrink-0"><ModeImage id={s.mode} className="absolute inset-0 size-full" /></span>
      <span className="min-w-0 flex-1 py-2 pl-2.5 pr-1.5 desk:py-3 desk:pl-4">
        <b className="block truncate font-display text-xl font-bold leading-tight desk:text-2xl desk:leading-tight" data-testid="mode-name">{rulesOf(s).name}</b>
        <span className="block truncate leading-tight">{MAPS[s.map].name}{s.size !== "A" && `, ${MAP_SIZES[s.size].name.toLowerCase()}`}</span>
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
            className={`h-11 min-w-0 flex-1 font-display font-semibold leading-none ${options.length > 5 ? "text-lg touch:text-[15px] tall:text-[13px]" : "text-lg"} ${o.id === value ? "bg-ember text-[#1a130b]" : "bg-steel hover:bg-line active:bg-line"}`}>{o.name}</button>
        ))}
      </span>
    </div>
  );
}

type Tab = "mode" | "map";
/** Every mode in a few words, under its name. */
const NOTES: Record<GameModeId, string> = { classic: "Last team standing", tdm: "Choose your guns", hold: "Keep the marked spot", gungame: "A new gun for every kill", sniper: "Kar98k, one AWM", survival: "Most kills in the time", waves: "Alone or together" };
const num = (list: readonly number[], none = "None") => list.map((id) => ({ id, name: id ? String(id) : none }));

/** Mode with its rules, and map, on a screen of their own. Nothing changes for the room until it is confirmed. */
export default function MatchPicker({ value, canEdit, onDone, onClose }: { value: MatchSettings; canEdit: boolean; onDone: (s: MatchSettings) => void; onClose: () => void }) {
  const touch = useTouch(), [s, setS] = useState(value), [tab, setTab] = useState<Tab>("mode");
  const set = (p: Partial<MatchSettings>) => setS((q) => mergeSettings(q, p)), m = MODES[s.mode], map = MAPS[s.map], maps = mapsOf(s.mode), about = aboutMap(s.map, s.size);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  const tabs: [Tab, string, string][] = [["mode", "Mode", m.name], ["map", "Map", s.size === "A" ? map.name : `${map.name}, ${s.size}`]];
  return (
    <div role="dialog" aria-modal="true" aria-label={canEdit ? "Mode and map" : "Rules of this match"} data-testid="match-picker"
      className="fixed inset-0 z-40 grid grid-cols-[calc(11.500rem+var(--sl))_minmax(0,1fr)] desk:grid-cols-[17rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] bg-ink tall:grid-cols-1 tall:grid-rows-[auto_minmax(0,1fr)_auto]">
      <div className="flex min-h-0 flex-col overflow-y-auto border-r border-line bg-coal pl-[var(--sl)] pt-[var(--st)] tall:border-b tall:border-r-0">
        <button type="button" onClick={() => { sfx.ui(); onClose(); }} className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b border-line bg-coal px-4 font-display text-lg font-semibold hover:bg-steel active:bg-steel desk:h-16 desk:px-5 desk:text-xl" data-testid="picker-close">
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
              <div className="flex gap-2"><MapImage id={s.map} className="min-h-0 w-0 min-w-0 flex-1 self-stretch" /><MiniMap id={s.map} size={s.size} plain className="w-[45%]" /></div><h2 className="mt-2 font-display text-2xl font-bold leading-tight">{map.name}</h2><p className="leading-snug text-ash">{map.environment}. {acrossOf(s.map, s.size)}.</p>
            </div>
            <div className="col-span-2 tall:col-span-1"><Facts s={s} /></div>
          </div>
        ) : tab === "mode" ? (
          <div className="space-y-3">
            <div role="radiogroup" aria-label="Game mode" className="grid grid-cols-4 gap-2 max-[740px]:grid-cols-3 tall:grid-cols-2 desk:gap-3">
              {(Object.keys(MODES) as GameModeId[]).map((id) => <Tile key={id} testid={`mode-${id}`} on={id === s.mode} name={MODES[id].name} note={NOTES[id]} onPick={() => id !== s.mode && set({ mode: id })}><ModeImage id={id} className="aspect-[2/1] w-full desk:aspect-[5/2]" /></Tile>)}
            </div>
            <p className="leading-snug desk:text-lg" data-testid="mode-about">{rulesOf(s).summary}</p>
            <section aria-label="Rules" className="border-t border-steel" data-testid="rules">
              {squadsOf(s.mode).length > 1 && <Rule<number> label="Team size" value={s.squad} options={squadsOf(s.mode).map((id) => ({ id, name: SQUAD_NAMES[id] }))} onChange={(squad) => set({ squad })} />}
              {durationsOf(s.mode, s.size).length > 1 && <Rule label="Match length in minutes" value={s.duration} options={num(durationsOf(s.mode, s.size))} onChange={(duration) => set({ duration })} />}
              {mayHaunt(s) && <Rule<number> label="Zombies at night" value={Number(s.zombies)} options={[{ id: 0, name: "Off" }, { id: 1, name: "On" }]} onChange={(v) => set({ zombies: !!v })} />}
              {s.zombies && <p className="py-2 leading-snug text-ash">{s.size === "XL" ? "" : "The match then lasts from 2 PM into the next morning, as on the extra large map. "}From 8 PM to 4 AM zombies rise one by one all over the map and wander alone. They hear running from 40 m and walking from 18 m, but not somebody who crouches or lies down. They climb roofs and towers, and six of them can break a door down. More bullets lie about. The sunrise kills them.</p>}
              {mayRecall(s) && <Rule<number> label="Recall towers" value={Number(s.recall)} options={[{ id: 0, name: "Off" }, { id: 1, name: "On" }]} onChange={(v) => set({ recall: !!v })} />}
              {mayRecall(s) && s.recall && <p className="py-2 leading-snug text-ash">{RECALL_TOWERS[s.size]} tall towers stand far apart on this map. Press the button on one to bring back a dead team mate by parachute, without guns or loot. The tower then blinks red for 30 seconds, where everybody can see it. Each tower works for one player only.</p>}
              {m.hasTarget && <Rule label={targetLabel(s)} value={s.target} options={num(targetsOf(s.mode), isWaves(s) ? "No end" : "None")} onChange={(target) => set({ target })} />}
              {isWaves(s) && <p className="py-2 leading-snug text-ash">Everybody plays in one team. Whoever is knocked out comes back when the wave is over. When nobody is left standing, the match ends.</p>}
              {mayBots(s) && <Rule label="Bots" value={s.bots} options={num(Array.from({ length: MAX_BOTS + 1 }, (_, i) => i), "Off")} onChange={(bots) => set({ bots })} />}
              {s.bots > 0 && <Rule<number> label="Bot difficulty" value={s.skill} options={BOT_SKILLS.map((name, id) => ({ id, name }))} onChange={(skill) => set({ skill })} />}
              {s.bots > 0 && <p className="py-2 leading-snug text-ash">Bots are players the computer controls. In teams they fill up whichever side has fewer players. A friend who joins a full room takes the place of a bot.{m.royale && " Bots in your team jump after you, follow you, and ride along when you drive."}</p>}
              {m.respawns && <p className="py-2 text-ash">{s.mode === "gungame" ? `${LADDER.length} weapons to clear. ` : ""}Back in the fight {RESPAWN_S} seconds after every death.</p>}
            </section>
          </div>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)_min(13.500rem,28vw)] items-start gap-3 tall:grid-cols-1 desk:grid-cols-[minmax(0,1fr)_23rem] desk:gap-6">
            <div className="tall:contents">
              <div role="radiogroup" aria-label="Map" className="grid grid-cols-3 gap-2 max-[740px]:grid-cols-2 tall:grid-cols-2 desk:gap-3">
                {maps.map((id) => <Tile key={id} testid={`map-${id}`} on={id === s.map} name={MAPS[id].name} note={MAPS[id].arena ? acrossOf(id, "A") : MAPS[id].environment} onPick={() => set({ map: id })}><MapImage id={id} className="aspect-[8/5] w-full" /></Tile>)}
              </div>
              <p className="mt-3 leading-snug tall:order-last tall:mt-0"><b className="font-display text-lg font-semibold">{map.name}.</b> {about.blurb}</p>
              {!touch && <ul className="mt-3 grid grid-cols-2 gap-x-8">{about.features.map((x) => <li key={x} className="border-b border-steel py-1.5 text-ash">{x}</li>)}</ul>}
            </div>
            <div className="tall:flex tall:gap-2">
              <MiniMap id={s.map} size={s.size} className="w-full tall:w-1/2" />
              {s.size !== "A" && <div role="radiogroup" aria-label="Map size" className="mt-2 flex gap-2 tall:mt-0 tall:flex-1 tall:flex-col" data-testid="map-size">
                {(sizesOf(s.map) as RoyaleSize[]).map((id) => (
                  <button key={id} type="button" role="radio" aria-checked={id === s.size} onClick={() => { sfx.ui(); set({ size: id }); }} className={`min-h-11 min-w-0 flex-auto px-1.5 text-center leading-tight desk:min-h-14 ${id === s.size ? "bg-ember text-[#1a130b]" : "bg-steel hover:bg-line active:bg-line"}`}>
                    <b className="block whitespace-nowrap font-display text-lg font-semibold leading-tight">{MAP_SIZES[id].name}</b>
                  </button>
                ))}
              </div>}
            </div>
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
