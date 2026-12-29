"use client";

import { BOT_SKILLS, MODES, RESPAWN_S, SQUAD_NAMES, goalOf, isWaves, mayHaunt, mayRecall, rulesOf, type GameModeId, type MatchSettings } from "@dropzone/shared";
import { SLOT_COLORS } from "../ui";
import { RuleIcon, type RuleId } from "./ruleIcons";

export const TEAM_COLORS = [SLOT_COLORS[0], SLOT_COLORS[1], SLOT_COLORS[2], SLOT_COLORS[3], SLOT_COLORS[5]];
/** Teams of bots only, beyond those people sit in, all have the same grey. */
export const teamColor = (t: number) => TEAM_COLORS[t] ?? "#8c8f86";
/** Taken in the game itself by scripts/render-previews.mjs. */
export function ModeImage({ id, className = "" }: { id: GameModeId; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed
  return <img src={`/modes/${id}.webp`} alt="" draggable={false} className={`bg-steel object-cover ${className}`} />;
}
export const targetLabel = (s: { mode: GameModeId; squad: number }) => (s.mode === "waves" ? "Waves to survive" : s.mode === "hold" ? "Points to win" : rulesOf(s).teams ? "Team kills to win" : "Kills to win");
export const targetIcon = (mode: GameModeId): RuleId => (mode === "waves" ? "waves" : mode === "hold" ? "flag" : "kills");
const label = (n: number, none: string) => (n ? String(n) : none);

export function Facts({ s }: { s: MatchSettings }) {
  const m = MODES[s.mode];
  const rows: [RuleId, string, string][] = [];
  if (!isWaves(s)) rows.push(["team", "Team size", SQUAD_NAMES[s.squad]]);
  if (m.royale && s.duration) rows.push(["clock", "Match length", `Up to ${s.duration} min`]);
  if (mayHaunt(s)) rows.push(["zombie", "Zombies at night", s.zombies ? "On" : "Off"]);
  if (mayRecall(s)) rows.push(["tower", "Recall towers", s.recall ? "On" : "Off"]);
  if (!m.royale) {
    if (!isWaves(s)) rows.push(["clock", "Match length", s.duration ? `${s.duration} min` : "No limit"]);
    if (s.mode === "gungame") rows.push(["gun", "Weapons to clear", String(goalOf(s))]);
    else if (m.hasTarget) rows.push([targetIcon(s.mode), targetLabel(s), label(s.target, isWaves(s) ? "No end" : "No limit")]);
    if (m.respawns) rows.push(["back", "Respawn", `After ${RESPAWN_S} s`]);
  }
  if (s.bots) rows.push(["bot", "Bots", `${s.bots}, ${BOT_SKILLS[s.skill].toLowerCase()}`]);
  return (
    <dl data-testid="facts">
      {rows.map(([icon, k, v]) => <div key={k} className="flex justify-between gap-6 border-b border-steel py-1.5"><dt className="flex shrink-0 items-center gap-2.5 text-ash"><RuleIcon id={icon} className="size-5 text-ember" />{k}</dt><dd className="text-right">{v}</dd></div>)}
    </dl>
  );
}
