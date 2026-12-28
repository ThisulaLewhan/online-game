/**
 * Team mates have a number and a colour that go with it, the same for everyone in the team and on every map, mark and list.
 * Red is left out: it stands for somebody who is down.
 */
export const MATE_COLORS = ["#ffd24a", "#5fb8ff", "#7ed957", "#ff9440", "#ff9ccb", "#b79bff", "#45d6c0", "#d9b38c", "#f1eee2", "#d3ea66"];

interface Mate { id: string; slot: number; team: number; inMatch: boolean }
/** Counted from 1 by place in the room, so nobody's number changes when a team mate is out. 0 for someone who is not playing. */
export function mateNumber(players: Iterable<Mate>, id: string): number {
  const team = [...players].filter((p) => p.inMatch), me = team.find((p) => p.id === id);
  return me ? team.filter((p) => p.team === me.team && p.slot < me.slot).length + 1 : 0;
}
export const mateColor = (n: number) => MATE_COLORS[(Math.max(1, n) - 1) % MATE_COLORS.length];
