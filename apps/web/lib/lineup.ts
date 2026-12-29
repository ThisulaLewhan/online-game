/** Whoever has a place in the lobby. With many bots in the room, only as many of them stand there as fit beside the people. */
const SHOWN = 8;
export function inLobby<T extends { id: string; slot: number; bot: boolean }>(players: Iterable<T>): T[] {
  const all = [...players]; if (all.length <= 10) return all;
  const people = all.filter((p) => !p.bot); return [...people, ...all.filter((p) => p.bot).sort((a, b) => a.slot - b.slot).slice(0, Math.max(0, SHOWN - people.length))];
}
/** Where everyone stands in the lobby, from left to right: whoever is looking is always in the middle, at place 0. */
export function lineup<T extends { id: string; slot: number }>(players: Iterable<T>, me: string | null): { p: T; place: number }[] {
  const all = [...players].sort((a, b) => a.slot - b.slot), first = all.filter((p) => p.id === me), rest = all.filter((p) => p.id !== me);
  return [...first, ...rest].map((p, i) => ({ p, place: Math.ceil(i / 2) * (i % 2 ? 1 : -1) || 0 })).sort((a, b) => a.place - b.place);
}
/** More than this many people stand in two rows, five in front. */
const ONE_ROW = 7;
/** How far to the side somebody stands, in steps of one person, and which row: 0 in front, 1 behind, in the gaps of the first. */
export function standing(place: number, count: number): { side: number; row: 0 | 1 } {
  return count <= ONE_ROW || Math.abs(place) < 3 ? { side: place, row: 0 } : { side: Math.sign(place) * (Math.abs(place) - 2.5), row: 1 };
}
/** The same order for a list on the screen: the row behind comes first, each from left to right. */
export function inRows<T extends { place: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => standing(b.place, list.length).row - standing(a.place, list.length).row || standing(a.place, list.length).side - standing(b.place, list.length).side);
}
