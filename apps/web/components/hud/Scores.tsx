"use client";

import { MODES, TEAM_NAMES } from "@dropzone/shared";
import { useGame, type Hud } from "@/stores/game";
import { TEAM_COLORS } from "../screens/MatchSetup";
import { SLOT_COLORS } from "../ui";

/** Live standings of the arena modes. */
export function Leaderboard({ hud, touch }: { hud: Hud; touch: boolean }) {
  const me = useGame((s) => s.me);
  const teams = MODES[hud.mode].teams;
  return (
    <ol data-testid="ranks" className="w-56 bg-ink/60 py-1 touch:w-[min(7.4rem,calc(50vw-var(--sl)-232px))] tall:w-[7.4rem]">
      {hud.ranks.map((p, i) => (
        <li key={p.id} className={`flex items-center gap-2 px-3 text-lg leading-7 touch:gap-1 touch:px-1.5 touch:text-sm touch:leading-5 ${p.id === me ? "bg-bone/20 font-bold" : "font-medium"} ${p.alive ? "" : "opacity-55"}`}>
          {!touch && <span className="w-4 text-ash tabular-nums">{i + 1}</span>}
          <i className="h-4 w-1.5 shrink-0 touch:h-3" style={{ background: teams ? TEAM_COLORS[p.team] : SLOT_COLORS[p.slot] }} />
          <span className="min-w-0 flex-1 truncate">{p.name}</span>
          <span className="tabular-nums">{p.score}</span>
        </li>
      ))}
    </ol>
  );
}

/** Time left and how far the leading score is from winning. */
export function Progress({ hud }: { hud: Hud }) {
  const me = useGame((s) => s.me);
  const mine = hud.ranks.find((r) => r.id === me);
  if (MODES[hud.mode].teams) return (
    <span className="flex items-center gap-2" data-testid="score">
      {[0, 1].map((t) => <b key={t} className="min-w-8 px-1.5 text-center text-ink [text-shadow:none]" style={{ background: TEAM_COLORS[t] }} aria-label={`${TEAM_NAMES[t]} team`}>{hud.teams[t]}</b>)}
      {hud.goal > 0 && <span className="text-ash">of {hud.goal}</span>}
    </span>
  );
  if (hud.mode === "survival") return <span data-testid="score"><b>{hud.alive}</b> alive</span>;
  const at = mine?.score ?? 0;
  return <span data-testid="score">{hud.mode === "gungame" ? <>Weapon <b>{Math.min(at + 1, hud.goal)}</b></> : <><b>{at}</b> {at === 1 ? "kill" : "kills"}</>}{hud.goal > 0 && <span className="text-ash"> of {hud.goal}</span>}</span>;
}

export function Board({ hud }: { hud: Hud }) {
  const me = useGame((s) => s.me);
  const teams = MODES[hud.mode].teams;
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <table className="w-[34rem] bg-ink/85 text-left text-xl" data-testid="board">
        <thead className="text-base text-ash"><tr className="border-b border-line"><th className="px-4 py-2 font-medium">{MODES[hud.mode].name}</th><th className="w-20 text-right font-medium">{hud.mode === "gungame" ? "Weapons" : "Score"}</th><th className="w-20 text-right font-medium">Kills</th><th className="w-24 pr-4 text-right font-medium">Deaths</th></tr></thead>
        <tbody>{hud.ranks.map((p) => (
          <tr key={p.id} className={p.id === me ? "bg-steel" : ""}><td className="px-4 py-1.5"><i className="mr-3 inline-block h-4 w-1.5" style={{ background: teams ? TEAM_COLORS[p.team] : SLOT_COLORS[p.slot] }} />{p.name}</td><td className="text-right tabular-nums">{p.score}</td><td className="text-right tabular-nums">{p.kills}</td><td className="pr-4 text-right tabular-nums">{p.deaths}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
