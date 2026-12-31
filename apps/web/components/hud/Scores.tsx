"use client";

import { DOWN_HP, MAX_HP, rulesOf, teamName } from "@dropzone/shared";
import { useGame, type Hud } from "@/stores/game";
import { mateColor, mateNumber } from "@/lib/mates";
import { net } from "@/lib/net";
import { teamColor } from "../screens/MatchSetup";
import { slotColor } from "../ui";

/** Right under the map: team mates with their health first, then everyone else with their score. */
export function Leaderboard({ hud, touch }: { hud: Hud; touch: boolean }) {
  const me = useGame((s) => s.me);
  const { teams } = rulesOf(hud), mine = hud.ranks.find((r) => r.id === me)?.team;
  const no = (id: string) => mateNumber(net.state?.players.values() ?? [], id);
  let list = teams ? [...hud.ranks.filter((r) => r.team === mine), ...hud.ranks.filter((r) => r.team !== mine)] : hud.ranks;
  // With many bots around, the list keeps to the team, or to the best few and yourself.
  const crowd = list.length > 10, first = list.slice(0, 5);
  if (crowd) list = teams ? list.filter((r) => r.team === mine).slice(0, 10) : first.some((r) => r.id === me) ? first : [...first, ...list.filter((r) => r.id === me)];
  const mates = teams ? list.filter((r) => r.team === mine) : [];
  // A larger team does not fit there by name, so everybody is a number with their health under it.
  if (touch && mates.length > 4) return (
    <ol data-testid="ranks" className="grid w-full gap-x-1 gap-y-[3px] bg-ink/65 p-1" style={{ gridTemplateColumns: `repeat(${mates.length > 8 ? 5 : 4}, minmax(0, 1fr))` }}>
      {mates.map((p) => (
        <li key={p.id} aria-label={`${p.name}${p.alive ? p.down ? ", down" : "" : ", out"}`} className={p.alive ? "" : "opacity-35"}>
          <b className={`block text-center text-[11px] font-bold leading-[14px] text-ink [text-shadow:none] ${p.id === me ? "outline outline-1 outline-bone" : ""} ${p.alive ? "" : "line-through"}`} style={{ background: mateColor(no(p.id)) }}>{no(p.id)}</b>
          <span className="mt-0.5 block h-[3px] bg-ink/70">{p.hp !== null && p.alive && <span className={`block h-full ${p.down || p.hp <= MAX_HP * 0.3 ? "bg-blood" : "bg-[#a9d06a]"}`} style={{ width: `${Math.min(100, (p.hp / (p.down ? DOWN_HP : MAX_HP)) * 100)}%` }} />}</span>
        </li>
      ))}
    </ol>
  );
  // A phone has room for three lines between the map and the controls.
  if (touch) list = teams ? list.filter((r) => r.team === mine).slice(0, 3) : list.length > 3 ? [...list.slice(0, 3 - Number(list.findIndex((r) => r.id === me) > 2)), ...list.filter((r, i) => r.id === me && i > 2)] : list;
  return (
    <ol data-testid="ranks" className="w-full bg-ink/65 py-0.5 touch:py-0">
      {list.map((p) => (
        <li key={p.id} className={`relative flex items-center gap-2 px-2 text-lg leading-7 touch:gap-1 touch:px-1 touch:text-xs touch:leading-[17px] ${p.id === me ? "bg-bone/20 font-bold" : "font-medium"} ${p.alive ? "" : "opacity-50"}`}>
          {teams && p.team === mine
            ? <b className="flex h-5 w-5 shrink-0 items-center justify-center text-base font-bold leading-none text-ink [text-shadow:none] touch:h-3.5 touch:w-3.5 touch:text-[11px]" style={{ background: mateColor(no(p.id)) }}>{no(p.id)}</b>
            : <i className="h-4 w-1.5 shrink-0 touch:h-2.5 touch:w-1" style={{ background: teams ? teamColor(p.team) : slotColor(p.slot) }} />}
          <span className={`min-w-0 flex-1 truncate ${p.alive ? "" : "line-through"}`}>{p.name}</span>
          {p.down && <span className="text-base text-ember touch:text-xs">Down</span>}
          <span className="tabular-nums" aria-label={`Score ${p.score}`}>{p.score}</span>
          {p.hp !== null && p.alive && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-ink/70 touch:h-0.5" role="meter" aria-label={`Health of ${p.name}`} aria-valuenow={p.hp} aria-valuemin={0} aria-valuemax={MAX_HP}><span className={`block h-full ${p.down || p.hp <= MAX_HP * 0.3 ? "bg-blood" : "bg-[#a9d06a]"}`} style={{ width: `${Math.min(100, (p.hp / (p.down ? DOWN_HP : MAX_HP)) * 100)}%` }} /></span>}
        </li>
      ))}
    </ol>
  );
}

/** Time left and how far the leading score is from winning. */
export function Progress({ hud }: { hud: Hud }) {
  const me = useGame((s) => s.me);
  const mine = hud.ranks.find((r) => r.id === me);
  // Of many small teams, only those somebody plays in.
  const sides = hud.teams.map((_, t) => t).filter((t) => !rulesOf(hud).crew || hud.ranks.some((r) => r.team === t));
  if (rulesOf(hud).teams && hud.mode !== "gungame") return (
    <span className="flex items-center gap-2" data-testid="score">
      {sides.map((t) => <b key={t} className="min-w-8 px-1.5 text-center text-ink [text-shadow:none]" style={{ background: teamColor(t) }} aria-label={teamName(t)}>{hud.teams[t] ?? 0}</b>)}
      {hud.goal > 0 && <span className="text-ash">of {hud.goal}</span>}
    </span>
  );
  const at = mine?.score ?? 0;
  return <span data-testid="score">{hud.mode === "gungame" ? <>Weapon <b>{Math.min(at + 1, hud.goal)}</b></> : <><b>{at}</b> {hud.mode === "hold" ? (at === 1 ? "point" : "points") : at === 1 ? "kill" : "kills"}</>}{hud.goal > 0 && <span className="text-ash"> of {hud.goal}</span>}</span>;
}

export function Board({ hud }: { hud: Hud }) {
  const me = useGame((s) => s.me);
  const teams = rulesOf(hud).teams;
  // No screen has room for fifty bots: the best ones, and yourself.
  const best = hud.ranks.slice(0, 14), rows = best.some((r) => r.id === me) || hud.ranks.length <= 14 ? best : [...best, ...hud.ranks.filter((r) => r.id === me)];
  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <table className="w-[34rem] bg-ink/85 text-left text-xl" data-testid="board">
        <thead className="text-base text-ash"><tr className="border-b border-line"><th className="px-4 py-2 font-medium">{rulesOf(hud).name}</th><th className="w-24 text-right font-medium">{hud.mode === "gungame" ? "Weapons" : hud.wave ? "Points" : "Score"}</th><th className="w-20 text-right font-medium">{hud.wave ? "Zombies" : "Kills"}</th><th className="w-24 pr-4 text-right font-medium">Deaths</th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id} className={p.id === me ? "bg-steel" : ""}><td className="px-4 py-1.5"><i className="mr-3 inline-block h-4 w-1.5" style={{ background: teams ? teamColor(p.team) : slotColor(p.slot) }} />{p.name}</td><td className="text-right tabular-nums">{p.score}</td><td className="text-right tabular-nums">{p.kills}</td><td className="pr-4 text-right tabular-nums">{p.deaths}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
