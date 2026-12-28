import { TEAM_NAMES, rulesOf, sideOf } from "@dropzone/shared";
import { SLOT_COLORS } from "@/components/ui";
import { TEAM_COLORS } from "@/components/screens/MatchSetup";

interface Player { id: string; name: string; slot: number; team: number }
/** Who holds the spot of Hold the zone, as every screen shows it: a team, or in a match without teams a player. Null when nobody does. */
export function holderOf(s: { mode: string; squad: number; players: Iterable<Player> }, side: number, me: string): { name: string; color: string; mine: boolean } | null {
  if (side < 0) return null;
  const m = rulesOf(s), all = [...s.players], own = all.find((p) => p.id === me), mine = !!own && sideOf(m, own) === side;
  return { mine, name: m.teams ? TEAM_NAMES[side] : mine ? "You" : all.find((p) => p.slot === side)?.name ?? "Somebody", color: m.teams ? TEAM_COLORS[side] : SLOT_COLORS[side] };
}
/** The room as `holderOf` wants it. */
export const roster = (s: { mode: string; squad: number; players: Map<string, Player> }) => ({ mode: s.mode, squad: s.squad, players: s.players.values() });
