"use client";

import { useEffect, useState } from "react";
import { EMOTES, shown, isCoop, rulesOf, type EmoteId, type GameModeId, type ResultMsg } from "@dropzone/shared";
import { session } from "@/game/systems/session";
import { awards } from "@/lib/awards";
import { isTouch } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { Btn, clock } from "../ui";
import { teamColor } from "./MatchSetup";

const WON: Partial<Record<GameModeId, string>> = { survival: "MOST KILLS WINS", tdm: "MOST KILLS WINS", hold: "THE ZONE IS YOURS", gungame: "EVERY WEAPON CLEARED", sniper: "BEST SHOT" };

function headline(r: ResultMsg, won: boolean) {
  const m = rulesOf(r);
  if (r.wave) return r.why === "score" ? `${r.wave} WAVES SURVIVED` : `OVERRUN IN WAVE ${r.wave}`;
  if (isCoop(m)) return r.team < 0 ? "NOBODY SURVIVED" : "YOUR TEAM SURVIVED";
  if (m.teams) return r.team < 0 ? "DRAW" : `${r.winner.toUpperCase()} WINS`;
  if (won) return m.respawns ? WON[r.mode] : "LAST ONE STANDING";
  return r.winner ? `${r.winner.toUpperCase()} WINS` : m.respawns || r.why === "time" ? "DRAW" : "NO SURVIVORS";
}
function reason(r: ResultMsg) {
  const t = clock(r.duration / 1000);
  if (r.wave) return r.why === "score" ? `The hospital held for ${t}.` : `${r.rows.length > 1 ? "Your team" : "You"} held out for ${t}.`;
  if (r.why === "left") return `Nobody was left to play against after ${t}.`;
  if (r.why === "time" && isCoop(rulesOf(r))) return `You lasted ${t}, until the final circle.`;
  if (r.why === "time") return `Time ran out after ${t}.`;
  if (r.why === "score") return r.mode === "gungame" ? `All ${r.goal} weapons cleared in ${t}.` : `${r.goal} ${r.mode === "hold" ? "points" : "kills"} reached in ${t}.`;
  return `The match lasted ${t}.`;
}

const EMOTE_NAME: Record<EmoteId, string> = { dance: "Dance", cheer: "Cheer", flip: "Backflip", flex: "Flex", salute: "Salute", clap: "Clap" };
/** Everybody still in the room sees what is picked here. */
function Emotes() {
  const [on, setOn] = useState<EmoteId | null>(null);
  const play = (k: number) => { if (!EMOTES[k]) return; session.emote(net.id, k); net.send("emote", k); setOn(EMOTES[k]); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const n = /^Digit([1-6])$/.exec(e.code); if (n && !e.repeat) play(Number(n[1]) - 1); };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div role="group" aria-label="Emotes" data-testid="emotes" className="pointer-events-auto absolute bottom-6 right-0 left-[min(620px,50vw)] flex flex-wrap justify-center gap-2 px-4 touch:bottom-[calc(var(--sb)+10px)] touch:left-[50vw] touch:grid touch:grid-cols-3 touch:gap-1.5 touch:pr-[calc(var(--sr)+12px)] tall:bottom-[calc(56dvh+8px)] tall:left-0 tall:px-3">
      {EMOTES.map((k, i) => <button key={k} type="button" onClick={() => play(i)} className={`h-12 px-3 text-lg font-semibold touch:h-11 touch:px-1 touch:text-lg ${on === k ? "bg-ember text-ink" : "bg-ink/80 hover:bg-steel active:bg-ember active:text-ink"}`}>{!isTouch() && <kbd className="mr-2 opacity-60">{i + 1}</kbd>}{EMOTE_NAME[k]}</button>)}
    </div>
  );
}

export default function Results() {
  const r = useGame((s) => s.result)!;
  const me = useGame((s) => s.me);
  const lobby = useGame((s) => s.lobby);
  const set = useGame((s) => s.set);
  const mode = rulesOf(r), myTeam = r.rows.find((x) => x.id === me)?.team;
  const won = r.winnerId === me || (r.team >= 0 && r.team === myTeam);
  const host = lobby?.hostId === me, honours = awards(r), dead = !!r.wave || r.rows.some((p) => p.zombies > 0), foes = !r.wave;
  // With fifty bots nobody wants to look for themselves in the list.
  const [all, setAll] = useState(false), short = !all && r.rows.length > 14, rows = short ? r.rows.filter((p, i) => i < 10 || p.id === me) : r.rows;
  const toLobby = () => set({ result: null, dead: null });
  const again = () => {
    toLobby();
    if (!host) net.send("ready", true);
    else if ((lobby?.players.length ?? 0) <= 1) net.send("start");
  };
  return (
    <div className="pointer-events-none absolute inset-0 z-20">
    <Emotes />
    <section className="pointer-events-auto absolute inset-y-0 left-0 flex w-[min(620px,50vw)] flex-col overflow-y-auto bg-ink/85 px-8 py-8 touch:pl-[calc(var(--sl)+16px)] touch:pr-4 touch:py-4 tall:inset-x-0 tall:top-auto tall:h-[56dvh] tall:w-full tall:pr-[calc(var(--sl)+16px)]" data-scroll>
      <div className="slide-in my-auto w-full touch:my-0">
        <h1 className={`font-stencil text-balance text-[clamp(2.6rem,5.6vw,5rem)] leading-[0.9] touch:text-[clamp(1.9rem,5.4vw,3rem)] ${won ? "text-ember" : "text-bone"}`}>{headline(r, won)}</h1>
        <p className="mt-4 text-xl text-ash touch:mt-2 touch:text-base">{mode.name}. {reason(r)}</p>
        {mode.teams && !mode.royale && !r.wave && r.mode !== "gungame" && <p className="mt-4 flex gap-3 font-display text-4xl font-bold text-ink touch:mt-2 touch:text-2xl" data-testid="team-score">{r.teamScores.map((n, t) => (!mode.crew || r.rows.some((p) => p.team === t)) && <span key={t} className="min-w-16 px-4 py-1 text-center" style={{ background: teamColor(t) }}>{n}</span>)}</p>}
        {honours.length > 0 && <ul className="mt-5 space-y-1 text-lg leading-snug touch:mt-2 touch:text-base" data-testid="awards">{honours.map((a) => <li key={a.title}><b className="text-ember">{a.title}:</b> {a.name} <span className="text-ash">{a.why}</span></li>)}</ul>}
        <table className="mt-5 w-full text-left text-lg touch:mt-3 touch:text-base">
          <thead className="text-ash"><tr className="border-b border-line"><th className="w-14 py-2 font-medium touch:w-12 touch:py-1">Place</th><th className="font-medium">Player</th>{(r.mode === "gungame" || r.mode === "hold") && <th className="w-20 text-right font-medium">{r.mode === "hold" ? "Points" : "Weapons"}</th>}{foes && <th className="w-16 text-right font-medium">Kills</th>}{dead && <th className="w-20 text-right font-medium">Zombies</th>}{mode.respawns && <th className="w-16 text-right font-medium">Deaths</th>}<th className="w-20 text-right font-medium short:hidden">Damage</th>{!mode.respawns && <th className="w-20 text-right font-medium">Survived</th>}</tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={`border-b border-steel ${p.id === me ? "bg-steel/70" : ""}`}>
                <td className="py-2 pl-2 font-display text-2xl font-bold touch:py-1 touch:text-xl">{p.place}</td><td className="max-w-0 truncate">{mode.teams && <i className="mr-3 inline-block h-4 w-1.5" style={{ background: teamColor(p.team) }} />}{p.name}</td>
                {(r.mode === "gungame" || r.mode === "hold") && <td className="text-right tabular-nums">{p.score}</td>}{foes && <td className="text-right tabular-nums">{p.kills}</td>}{dead && <td className="text-right tabular-nums">{p.zombies}</td>}{mode.respawns && <td className="text-right tabular-nums">{p.deaths}</td>}<td className="text-right tabular-nums short:hidden">{shown(p.damage)}</td>{!mode.respawns && <td className="pr-2 text-right tabular-nums">{clock(p.survived / 1000)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {short && <Btn className="mt-3 h-11 px-4 text-lg touch:text-base" onClick={() => setAll(true)}>Show all {r.rows.length} players</Btn>}
        <div className="sticky -bottom-8 -mb-8 mt-2 flex gap-4 bg-ink pb-8 pt-4 touch:-bottom-4 touch:-mb-4 touch:gap-3 touch:pb-[calc(var(--sb)+16px)] touch:pt-3">
          <Btn main className="h-14 px-6 text-2xl touch:h-11 touch:px-3 touch:text-lg" onClick={again}>Play again</Btn>
          <Btn className="h-14 px-6 text-2xl touch:h-11 touch:px-3 touch:text-lg" onClick={toLobby}>Return to lobby</Btn>
        </div>
      </div>
    </section>
    </div>
  );
}
