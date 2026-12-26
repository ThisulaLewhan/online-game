"use client";

import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { Btn, clock } from "../ui";

export default function Results() {
  const r = useGame((s) => s.result)!;
  const me = useGame((s) => s.me);
  const lobby = useGame((s) => s.lobby);
  const set = useGame((s) => s.set);
  const won = r.winnerId === me;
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
        <h1 className={`font-stencil text-[clamp(4rem,11vw,9rem)] leading-[0.85] touch:text-[clamp(2.6rem,9vw,5rem)] ${won ? "text-ember" : "text-bone"}`}>{won ? "LAST ONE STANDING" : r.winner ? `${r.winner.toUpperCase()} WINS` : "NO SURVIVORS"}</h1>
        <p className="mt-4 text-xl text-ash touch:mt-2 touch:text-base">The match lasted {clock(r.duration / 1000)}.</p>
        <table className="mt-8 w-full text-left text-lg touch:mt-3 touch:text-base">
          <thead className="text-ash"><tr className="border-b border-line"><th className="w-20 py-2 font-medium touch:w-14 touch:py-1">Place</th><th className="font-medium">Player</th><th className="w-32 text-right font-medium tall:w-24">Eliminations</th><th className="w-28 text-right font-medium tall:hidden">Damage</th><th className="w-28 text-right font-medium tall:w-20">Survived</th></tr></thead>
          <tbody>
            {r.rows.map((p) => (
              <tr key={p.id} className={`border-b border-steel ${p.id === me ? "bg-steel/70" : ""}`}>
                <td className="py-2 pl-2 font-display text-2xl font-bold touch:py-1 touch:text-xl">{p.place}</td><td>{p.name}</td>
                <td className="text-right tabular-nums">{p.kills}</td><td className="text-right tabular-nums tall:hidden">{p.damage}</td><td className="pr-2 text-right tabular-nums">{clock(p.survived / 1000)}</td>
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
