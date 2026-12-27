"use client";

import {
  CLASS_IDS, CLASS_NAMES, MODES, RANDOM_AREA, goalOf, layoutOf,
  type GameModeId, type MatchSettings,
} from "@dropzone/shared";
import { SLOT_COLORS } from "../ui";

export const TEAM_COLORS = [SLOT_COLORS[0], SLOT_COLORS[1], SLOT_COLORS[2], SLOT_COLORS[3]];
export const MODE_GROUPS: [string, GameModeId[]][] = [
  ["Battle royale", ["classic", "duo", "blitz"]],
  ["Arena, back in after every kill", ["hold", "tdm", "ffa", "killrace", "gungame", "sniper"]],
  ["Arena, one bullet or one life", ["chamber", "survival"]],
];
/** Taken in the game itself by scripts/render-previews.mjs. */
export function ModeImage({ id, className = "" }: { id: GameModeId; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed
  return <img src={`/modes/${id}.webp`} alt="" draggable={false} className={`bg-steel object-cover ${className}`} />;
}
export const targetLabel = (s: { mode: GameModeId }) => (s.mode === "hold" ? "Points to win" : MODES[s.mode].teams ? "Team kills to win" : "Kills to win");
const label = (n: number, none: string) => (n ? String(n) : none);

export function Facts({ s }: { s: MatchSettings }) {
  const m = MODES[s.mode], off = CLASS_IDS.filter((_, i) => !(s.weapons & (1 << i)));
  const rows: [string, string][] = [];
  if (m.royale && s.duration) rows.push(["Match length", `Up to ${s.duration} min`]);
  if (!m.royale) {
    rows.push(["Match length", s.duration ? `${s.duration} min` : "No limit"]);
    if (s.mode === "gungame") rows.push(["Weapons to clear", String(goalOf(s))]);
    else if (m.hasTarget) rows.push([targetLabel(s), label(s.target, "No limit")]);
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
