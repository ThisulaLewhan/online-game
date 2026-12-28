import { rulesOf, shown, type ResultMsg } from "@dropzone/shared";

/** Small honours for the results screen. Every one follows from numbers of this match; ties and empty ones are left out. */
export function awards(r: ResultMsg): { title: string; name: string; why: string }[] {
  const out: { title: string; name: string; why: string }[] = [], rows = r.rows, m = rulesOf(r);
  if (rows.length < 2) return out;
  const top = (v: (p: (typeof rows)[number]) => number) => { const best = Math.max(...rows.map(v)), who = rows.filter((p) => v(p) === best); return best > 0 && who.length === 1 ? who[0] : null; };
  const winner = rows.find((p) => p.id === r.winnerId), hard = top((p) => p.damage), kills = top((p) => p.kills), fell = top((p) => p.deaths), slayer = top((p) => p.zombies);
  if (winner && !winner.kills && !r.wave) out.push({ title: "Pacifist", name: winner.name, why: "won without a single kill" });
  if (hard && hard.id !== kills?.id) out.push({ title: "So close", name: hard.name, why: `${shown(hard.damage)} damage, but others got the kills` });
  if (kills) out.push({ title: "Most feared", name: kills.name, why: `${kills.kills} ${kills.kills === 1 ? "kill" : "kills"}, ${shown(kills.damage)} damage` });
  if (slayer) out.push({ title: "Gravedigger", name: slayer.name, why: `put ${slayer.zombies} ${slayer.zombies === 1 ? "zombie" : "zombies"} to rest` });
  if (m.respawns && fell) out.push({ title: "Never gives up", name: fell.name, why: `came back ${fell.deaths} ${fell.deaths === 1 ? "time" : "times"}` });
  if (!m.respawns) {
    const first = rows.reduce((a, b) => (b.survived < a.survived ? b : a));
    if (first.id !== r.winnerId && rows.filter((p) => p.survived === first.survived).length === 1) out.push({ title: "Best seat for the show", name: first.name, why: "was first to watch the rest" });
  }
  const calm = rows.filter((p) => !p.damage && p.id !== r.winnerId);
  if (calm.length === 1 && !r.wave) out.push({ title: "Tourist", name: calm[0].name, why: "did not hurt anybody" });
  return out.slice(0, 3);
}
