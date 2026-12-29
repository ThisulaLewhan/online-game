"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  LADDER, MAPS, MAP_SIZES, MODES, RESPAWN_S, SQUAD_NAMES, BOT_SKILLS, SKILL_NOTES, maxBots, MAX_PLAYERS, aboutMap, acrossOf, mayBots, durationsOf, isWaves, mayHaunt, mayRecall, RECALL_TOWERS, mapsOf, mergeSettings, rulesOf, squadsOf, sizesOf, targetsOf,
  type GameModeId, type MatchSettings, type RoyaleSize,
} from "@dropzone/shared";
import { sfx } from "@/game/audio";
import { useTouch } from "@/lib/device";
import { useGame } from "@/stores/game";
import { MapImage, MiniMap } from "../MapPicker";
import { Btn } from "../ui";
import { Facts, ModeImage, targetIcon, targetLabel } from "./MatchSetup";
import { LevelIcon, RuleIcon, TeamIcon, type RuleId } from "./ruleIcons";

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

const Name = ({ icon, children }: { icon: RuleId; children: ReactNode }) => <span className="flex min-w-0 items-center gap-2.5 font-display text-lg font-semibold leading-tight desk:text-xl desk:leading-tight"><RuleIcon id={icon} className="size-6 text-ember desk:size-7" />{children}</span>;
/** One rule with every answer in view. */
function Rule<T extends string | number>({ icon, label, value, options, onChange, wide }: { icon: RuleId; label: string; value: T; options: { id: T; name: string; picture?: ReactNode }[]; onChange: (v: T) => void; wide?: boolean }) {
  const tall = options.some((o) => o.picture);
  return (
    <div className={`bg-coal p-3 ${tall || wide ? "col-span-2 tall:col-span-1" : ""}`} role="radiogroup" aria-label={label}>
      <Name icon={icon}>{label}</Name>
      <span className={`mt-2 ${options.length > 4 && tall ? "grid auto-cols-fr grid-flow-col gap-1.5 tall:grid-flow-row tall:grid-cols-3" : "flex gap-1.5"}`}>
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={o.id === value} onClick={() => { sfx.ui(); onChange(o.id); }}
            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 font-display text-lg font-semibold leading-none ${tall ? "h-16" : "h-11 min-h-[44px]"} ${o.id === value ? "bg-ember text-[#1a130b]" : "bg-steel hover:bg-line active:bg-line"}`}>{o.picture}{o.name}</button>
        ))}
      </span>
    </div>
  );
}
/** Something that is on or off. The whole field can be pressed. */
function Switch({ icon, label, on, note, onChange }: { icon: RuleId; label: string; on: boolean; note: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => { sfx.ui(); onChange(!on); }} className="block bg-coal p-3 text-left hover:bg-steel/70 active:bg-steel">
      <span className="flex min-h-8 items-center justify-between gap-3">
        <Name icon={icon}>{label}</Name>
        <span className="flex shrink-0 items-center gap-2 font-display text-lg font-semibold">{on ? "On" : "Off"}
          <span className={`flex h-7 w-12 p-1 ${on ? "justify-end bg-ember" : "bg-line"}`}><span className={`h-5 w-5 ${on ? "bg-[#1a130b]" : "bg-ash"}`} /></span>
        </span>
      </span>
      <span className="mt-1.5 block leading-snug text-ash">{note}</span>
    </button>
  );
}
/** Less and more. Held down it runs, after a while in fives. The arrow keys work too. */
function Stepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const now = useRef(value), timer = useRef(0);
  useEffect(() => { now.current = value; }, [value]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const to = (v: number) => { const n = Math.min(max, Math.max(0, v)); if (n === now.current) return false; now.current = n; sfx.ui(); onChange(n); return true; };
  const stop = () => window.clearTimeout(timer.current);
  const hold = (dir: number) => {
    let n = 0;
    const run = () => { const v = now.current, five = dir > 0 ? Math.floor(v / 5) * 5 + 5 : Math.ceil(v / 5) * 5 - 5; if (to(n++ < 6 ? v + dir : five)) timer.current = window.setTimeout(run, n < 6 ? 110 : 150); };
    stop(); to(now.current + dir); timer.current = window.setTimeout(run, 400);
  };
  const key = (e: React.KeyboardEvent) => {
    const v = { ArrowUp: now.current + 1, ArrowRight: now.current + 1, ArrowDown: now.current - 1, ArrowLeft: now.current - 1, PageUp: now.current + 10, PageDown: now.current - 10, Home: 0, End: max }[e.key];
    if (v !== undefined) { e.preventDefault(); to(v); }
  };
  const side = (dir: number) => (
    <button type="button" aria-label={dir > 0 ? "More bots" : "Fewer bots"} disabled={dir > 0 ? value >= max : value <= 0} data-testid={dir > 0 ? "bots-more" : "bots-less"}
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); hold(dir); }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => { if (!e.detail) to(now.current + dir); }}
      className="grid h-12 min-h-[44px] w-14 min-w-[52px] touch-manipulation select-none place-items-center bg-steel enabled:hover:bg-line enabled:active:bg-ember enabled:active:text-[#1a130b] disabled:text-ash/40">
      <svg viewBox="0 0 20 20" className="size-6" stroke="currentColor" strokeWidth="3" aria-hidden><path d={dir > 0 ? "M3 10h14M10 3v14" : "M3 10h14"} /></svg>
    </button>
  );
  return (
    <span className="flex shrink-0 gap-1.5">
      {side(-1)}
      <span role="spinbutton" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={value ? String(value) : "Off"} onKeyDown={key} data-testid="bots-count"
        className="grid h-12 min-h-[44px] w-20 place-items-center bg-ink font-display text-3xl font-bold tabular-nums leading-none">{value || <span className="text-2xl text-ash">Off</span>}</span>
      {side(1)}
    </span>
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
  // The rules stand in pairs. With an odd number of them the first takes the whole width.
  const halves = [durationsOf(s.mode, s.size).length > 1, m.hasTarget, mayHaunt(s), mayRecall(s)].filter(Boolean).length;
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
            <section aria-label="Rules" className="grid grid-cols-2 gap-2 tall:grid-cols-1 desk:gap-3" data-testid="rules">
              {squadsOf(s.mode).length > 1 && <Rule<number> icon="team" label="Team size" value={s.squad} options={squadsOf(s.mode).map((id) => ({ id, name: SQUAD_NAMES[id], picture: <TeamIcon squad={id} /> }))} onChange={(squad) => set({ squad })} />}
              {durationsOf(s.mode, s.size).length > 1 && <Rule icon="clock" wide={halves % 2 === 1} label="Match length in minutes" value={s.duration} options={num(durationsOf(s.mode, s.size))} onChange={(duration) => set({ duration })} />}
              {m.hasTarget && <Rule icon={targetIcon(s.mode)} wide={halves === 1} label={targetLabel(s)} value={s.target} options={num(targetsOf(s.mode), isWaves(s) ? "No end" : "None")} onChange={(target) => set({ target })} />}
              {mayHaunt(s) && <Switch icon="zombie" label="Zombies at night" on={s.zombies} onChange={(zombies) => set({ zombies })}
                note={`From 8 PM to 4 AM they rise all over the map. Crouch and they do not hear you.${s.size === "XL" ? "" : " The match then lasts until the next morning."}`} />}
              {mayRecall(s) && <Switch icon="tower" label="Recall towers" on={s.recall} onChange={(recall) => set({ recall })}
                note={`${RECALL_TOWERS[s.size]} towers on this map. Each brings back one dead team mate, without guns, and then blinks red for 30 seconds.`} />}
              {mayBots(s) && (
                <div className="col-span-2 bg-coal p-3 tall:col-span-1" role="group" aria-label="Bots">
                  <div className="flex items-center justify-between gap-4">
                    <span className="min-w-0"><Name icon="bot">Bots</Name><span className="mt-1 block leading-snug text-ash">Players the computer controls, up to {maxBots(s)}.</span></span>
                    <Stepper label="Number of bots" value={s.bots} max={maxBots(s)} onChange={(bots) => set({ bots })} />
                  </div>
                  <span className="mt-2 flex items-center gap-3 font-display text-lg font-semibold tabular-nums text-ash">0
                    <input type="range" min={0} max={maxBots(s)} value={s.bots} aria-label="Bots, slide" data-testid="bots-slide" onChange={(e) => set({ bots: Number(e.target.value) })} className="h-11 min-h-[44px] w-full min-w-0 flex-1 cursor-pointer touch-pan-y accent-ember" />
                    {maxBots(s)}</span>
                  {s.bots > 0 && <>
                    <div role="radiogroup" aria-label="Bot difficulty" className="mt-2 flex gap-1.5">
                      {BOT_SKILLS.map((name, id) => (
                        <button key={name} type="button" role="radio" aria-checked={id === s.skill} onClick={() => { sfx.ui(); set({ skill: id }); }}
                          className={`flex h-12 min-h-[44px] min-w-0 flex-1 items-center justify-center gap-2.5 font-display text-lg font-semibold leading-none ${id === s.skill ? "bg-ember text-[#1a130b]" : "bg-steel hover:bg-line active:bg-line"}`}><LevelIcon level={id} />{name}</button>
                      ))}
                    </div>
                    <p className="mt-2.5 leading-snug" aria-live="polite" data-testid="skill-about">{SKILL_NOTES[s.skill]}</p>
                    <p className="mt-1.5 leading-snug text-ash">In teams they fill up whichever side has fewer players.{maxBots(s) < MAX_PLAYERS && " A friend who joins a full room takes the place of a bot."}{m.royale && " Bots in your team jump after you, follow you, and ride along when you drive."}</p>
                  </>}
                </div>
              )}
              {isWaves(s) && <p className="col-span-2 leading-snug text-ash tall:col-span-1">Everybody plays in one team. Whoever is knocked out comes back when the wave is over. When nobody is left standing, the match ends.</p>}
              {m.respawns && <p className="col-span-2 text-ash tall:col-span-1">{s.mode === "gungame" ? `${LADDER.length} weapons to clear. ` : ""}Back in the fight {RESPAWN_S} seconds after every death.</p>}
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
