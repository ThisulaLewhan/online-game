"use client";

import { MODES, type GameModeId, type ResultMsg } from "@dropzone/shared";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { Btn, clock } from "../ui";
import { TEAM_COLORS } from "./MatchSetup";

const WON: Partial<Record<GameModeId, string>> = { ffa: "MOST KILLS WINS", killrace: "RACE WON", gungame: "EVERY WEAPON CLEARED", sniper: "BEST SHOT", chamber: "EVERY BULLET COUNTED" };

function headline(r: ResultMsg, won: boolean) {
  const m = MODES[r.mode];
  if (m.teams) return r.team < 0 ? "DRAW" : `${r.winner.toUpperCase()} TEAM WINS`;
  if (won) return m.respawns ? WON[r.mode] : "LAST ONE STANDING";
  return r.winner ? `${r.winner.toUpperCase()} WINS` : m.respawns || r.why === "time" ? "DRAW" : "NO SURVIVORS";
}
function reason(r: ResultMsg) {
  const t = clock(r.duration / 1000);
  if (r.why === "left") return `Nobody was left to play against after ${t}.`;
  if (r.why === "time") return `Time ran out after ${t}.`;
  if (r.why === "score") return r.mode === "gungame" ? `All ${r.goal} weapons cleared in ${t}.` : `${r.goal} ${r.mode === "hold" ? "points" : "kills"} reached in ${t}.`;
  return `The match lasted ${t}.`;
}

export default function Results() {
  const r = useGame((s) => s.result)!;
  const me = useGame((s) => s.me);
  const lobby = useGame((s) => s.lobby);
  const set = useGame((s) => s.set);
  const mode = MODES[r.mode], myTeam = r.rows.find((x) => x.id === me)?.team;
  const won = r.winnerId === me || (r.team >= 0 && r.team === myTeam);
  const host = lobby?.hostId === me;
  const toLobby = () => set({ result: null, dead: null });
  const again = () => {
    toLobby();
    if (!host) net.send("ready", true);
    else if ((lobby?.players.length ?? 0) <= 1) net.send("start");
  };
  return (
    <section className="absolute inset-0 z-20 flex flex-col justify-center overflow-y-auto bg-ink/80 px-8 py-10 lg:px-20 touch:justify-start touch:px-[calc(var(--sl)+20px)] touch:py-5">
      <div className="slide-in w-full max-w-4xl">
        <h1 className={`font-stencil text-[clamp(4rem,11vw,9rem)] leading-[0.85] touch:text-[clamp(2.6rem,9vw,5rem)] ${won ? "text-ember" : "text-bone"}`}>{headline(r, won)}</h1>
        <p className="mt-4 text-xl text-ash touch:mt-2 touch:text-base">{mode.name}. {reason(r)}</p>
        {mode.teams && !mode.royale && <p className="mt-4 flex gap-3 font-display text-4xl font-bold text-ink touch:mt-2 touch:text-2xl" data-testid="team-score">{r.teamScores.map((n, t) => <span key={t} className="min-w-16 px-4 py-1 text-center" style={{ background: TEAM_COLORS[t] }}>{n}</span>)}</p>}
        <table className="mt-8 w-full text-left text-lg touch:mt-3 touch:text-base">
          <thead className="text-ash"><tr className="border-b border-line"><th className="w-20 py-2 font-medium touch:w-14 touch:py-1">Place</th><th className="font-medium">Player</th>{r.mode === "gungame" && <th className="w-28 text-right font-medium tall:w-20">Weapons</th>}<th className="w-24 text-right font-medium tall:w-16">Kills</th>{mode.respawns && <th className="w-24 text-right font-medium tall:w-16">Deaths</th>}<th className="w-28 text-right font-medium tall:hidden">Damage</th>{!mode.respawns && <th className="w-28 text-right font-medium tall:w-20">Survived</th>}</tr></thead>
          <tbody>
            {r.rows.map((p) => (
              <tr key={p.id} className={`border-b border-steel ${p.id === me ? "bg-steel/70" : ""}`}>
                <td className="py-2 pl-2 font-display text-2xl font-bold touch:py-1 touch:text-xl">{p.place}</td><td>{mode.teams && <i className="mr-3 inline-block h-4 w-1.5" style={{ background: TEAM_COLORS[p.team] }} />}{p.name}</td>
                {r.mode === "gungame" && <td className="text-right tabular-nums">{p.score}</td>}<td className="text-right tabular-nums">{p.kills}</td>{mode.respawns && <td className="text-right tabular-nums">{p.deaths}</td>}<td className="text-right tabular-nums tall:hidden">{p.damage}</td>{!mode.respawns && <td className="pr-2 text-right tabular-nums">{clock(p.survived / 1000)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-8 flex gap-4 touch:sticky touch:bottom-0 touch:mt-4 touch:gap-3 touch:pb-[var(--sb)]">
          <Btn main className="h-14 px-8 text-2xl touch:h-12 touch:px-5 touch:text-xl" onClick={again}>Play again</Btn>
          <Btn className="h-14 px-8 text-2xl touch:h-12 touch:px-5 touch:text-xl" onClick={toLobby}>Return to lobby</Btn>
        </div>
      </div>
    </section>
  );
}
