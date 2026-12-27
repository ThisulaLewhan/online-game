"use client";

import { useState } from "react";
import {
  CLASS_IDS, CLASS_NAMES, MAX_PLAYERS, MODES, RANDOM_AREA, RESPAWNS, WEAPONS, durationsOf, goalOf, layoutOf, targetsOf, gunLadder,
  type GameModeId, type MatchSettings,
} from "@dropzone/shared";
import { ItemImage } from "../hud/items";
import { MapCard } from "../MapPicker";
import { Choice, SLOT_COLORS } from "../ui";

export const TEAM_COLORS = [SLOT_COLORS[0], SLOT_COLORS[1]];
const GROUPS: [string, GameModeId[]][] = [
  ["Battle royale", ["classic", "blitz"]],
  ["Arena, back in after every kill", ["hold", "tdm", "ffa", "killrace", "gungame", "sniper"]],
  ["Arena, one bullet or one life", ["chamber", "survival"]],
];
/** Taken in the game itself by scripts/render-previews.mjs. */
export function ModeImage({ id, className = "" }: { id: GameModeId; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed
  return <img src={`/modes/${id}.webp`} alt="" draggable={false} className={`bg-steel object-cover ${className}`} />;
}
const points = (s: { mode: GameModeId }) => (s.mode === "hold" ? "Points to win" : MODES[s.mode].teams ? "Team kills to win" : "Kills to win");
const label = (n: number, none: string) => (n ? String(n) : none);

function ModeList({ value, onPick }: { value: GameModeId; onPick: (m: GameModeId) => void }) {
  return (
    <div className="space-y-4" role="radiogroup" aria-label="Game mode">
      {GROUPS.map(([title, ids]) => (
        <div key={title}>
          <p className="mb-2 text-ash">{title}</p>
          <div className="border-t border-line">
            {ids.map((id) => (
              <button key={id} type="button" role="radio" aria-checked={id === value} data-testid={`mode-${id}`} onClick={() => onPick(id)}
                className={`flex w-full items-center gap-3 border-b border-l-4 border-b-line py-2 pl-2 pr-3 text-left short:gap-2 short:py-1.5 ${id === value ? "border-l-ember bg-steel" : "border-l-transparent hover:bg-steel/60"}`}>
                <ModeImage id={id} className="aspect-[16/10] w-28 shrink-0 self-start short:w-20" />
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-xl font-semibold leading-tight short:text-lg">{MODES[id].name}</span>
                  <span className="block text-sm leading-tight text-ember">{MODES[id].teams ? "Teams" : "Solo"}{MODES[id].royale ? ", whole map" : ""}</span>
                  <span className="mt-0.5 block text-[0.95rem] leading-snug text-ash short:text-sm short:leading-tight">{MODES[id].summary}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The rules of the next match. The host edits them; everyone else reads the same values from the server. */
export default function MatchSetup({ value: s, onChange, disabled, startOpen, mapElsewhere }: { value: MatchSettings; onChange: (p: Partial<MatchSettings>) => void; disabled?: boolean; startOpen?: boolean; /** the lobby shows the map next to the squad when there is room */ mapElsewhere?: boolean }) {
  const [open, setOpen] = useState(!!startOpen);
  const m = MODES[s.mode];
  const pick = (mode: GameModeId) => { setOpen(false); if (mode !== s.mode) onChange({ mode }); };
  if (open && !disabled) return <ModeList value={s.mode} onPick={pick} />;
  return (
    <div className="space-y-5">
      <div className={mapElsewhere ? "hidden tall:block" : ""}><MapCard value={s.map} size={s.size} onPick={disabled ? undefined : onChange} /></div>
      <div className="border-l-4 border-ember bg-steel/70">
        <ModeImage id={s.mode} className="aspect-[2/1] w-full short:aspect-[5/2]" />
        <div className="flex items-start gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="font-display text-2xl font-semibold leading-tight" data-testid="mode-name">{m.name}</p>
          <p className="leading-snug text-ash">{m.summary}</p>
        </div>
        {!disabled && <button type="button" className="min-h-11 shrink-0 px-1 font-display text-lg font-semibold underline underline-offset-4" onClick={() => setOpen(true)}>Change</button>}
        </div>
      </div>
      {disabled ? <Facts s={s} /> : (
        <>
          {m.royale && durationsOf(s.mode).length > 0 && <Choice label="Match length in minutes" value={s.duration} options={durationsOf(s.mode).map((id) => ({ id, name: String(id) }))} onChange={(duration) => onChange({ duration })} />}
          {!m.royale && (
            <>
              <Choice label="Match length in minutes" value={s.duration} options={durationsOf(s.mode).map((id) => ({ id, name: label(id, "None") }))} onChange={(duration) => onChange({ duration })} />
              {m.hasTarget && <Choice label={points(s)} value={s.target} options={targetsOf(s.mode).map((id) => ({ id, name: label(id, "None") }))} onChange={(target) => onChange({ target })} />}
              {s.mode === "gungame" && <p className="text-ash">{gunLadder(s).length} weapons to clear. Removing weapon types below makes the list shorter.</p>}
              {m.respawns && <Choice label="Respawn delay in seconds" value={s.respawn} options={RESPAWNS.map((id) => ({ id, name: String(id) }))} onChange={(respawn) => onChange({ respawn })} />}
              {s.mode === "survival" && <Choice<number> label="Arena edge" value={s.shrink ? 1 : 0} options={[{ id: 0, name: "Stays put" }, { id: 1, name: "Closes in" }]} onChange={(v) => onChange({ shrink: v === 1 })} />}
              <label className="block">
                <span className="mb-2 block text-ash">Location</span>
                <select className="field" value={s.area} onChange={(e) => onChange({ area: Number(e.target.value) })}>
                  {layoutOf(s.map, s.size).areas.map((name, i) => <option key={name} value={i}>{name}</option>)}
                  <option value={RANDOM_AREA}>Random each match</option>
                </select>
              </label>
            </>
          )}
          {m.picksWeapons && (
            <fieldset>
              <legend className="mb-2 text-ash">Weapons</legend>
              <div className="grid grid-cols-2 gap-2">
                {CLASS_IDS.map((c, i) => {
                  const on = !!(s.weapons & (1 << i)), last = s.weapons === 1 << i, guns = Object.values(WEAPONS).filter((w) => w.cls === c);
                  return (
                    <button key={c} type="button" aria-pressed={on} disabled={last} title={last ? "At least one type has to stay" : undefined} onClick={() => onChange({ weapons: s.weapons ^ (1 << i) })}
                      className={`relative border p-2 text-left ${on ? "border-ash bg-steel" : "border-line bg-ink/40 opacity-55 hover:opacity-80"}`}>
                      <span className="flex items-center justify-between font-display text-lg font-semibold leading-tight">{CLASS_NAMES[c]}<i className={`size-3 shrink-0 border ${on ? "border-ember bg-ember" : "border-ash"}`} /></span>
                      <ItemImage kind={guns[0].id} className="my-1 h-10 w-full" />
                      <span className="block truncate text-sm leading-tight text-ash">{guns.map((w) => w.name).join(", ")}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}
          <Choice label="Players needed to start" value={s.minPlayers} options={Array.from({ length: MAX_PLAYERS }, (_, i) => ({ id: i + 1, name: String(i + 1) }))} onChange={(minPlayers) => onChange({ minPlayers })} />
        </>
      )}
    </div>
  );
}

function Facts({ s }: { s: MatchSettings }) {
  const m = MODES[s.mode], off = CLASS_IDS.filter((_, i) => !(s.weapons & (1 << i)));
  const rows: [string, string][] = [];
  if (m.royale && s.duration) rows.push(["Match length", `Up to ${s.duration} min`]);
  if (!m.royale) {
    rows.push(["Match length", s.duration ? `${s.duration} min` : "No limit"]);
    if (s.mode === "gungame") rows.push(["Weapons to clear", String(goalOf(s))]);
    else if (m.hasTarget) rows.push([points(s), label(s.target, "No limit")]);
    if (m.respawns) rows.push(["Respawn", `${s.respawn} s`]);
    if (s.mode === "survival") rows.push(["Arena edge", s.shrink ? "Closes in" : "Stays put"]);
    rows.push(["Location", s.area === RANDOM_AREA ? "Random" : layoutOf(s.map, s.size).areas[s.area]]);
  }
  if (m.picksWeapons) rows.push(["Weapons", !off.length ? "All" : `No ${off.map((c) => CLASS_NAMES[c].replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())).join(", ")}`]);
  return (
    <dl data-testid="facts">
      {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-6 border-b border-steel py-1.5"><dt className="shrink-0 text-ash">{k}</dt><dd className="text-right">{v}</dd></div>)}
    </dl>
  );
}
