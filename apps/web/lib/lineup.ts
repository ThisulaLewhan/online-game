/** Where everyone stands in the lobby, from left to right: whoever is looking is always in the middle, at place 0. */
export function lineup<T extends { id: string; slot: number }>(players: Iterable<T>, me: string | null): { p: T; place: number }[] {
  const all = [...players].sort((a, b) => a.slot - b.slot), first = all.filter((p) => p.id === me), rest = all.filter((p) => p.id !== me);
  return [...first, ...rest].map((p, i) => ({ p, place: Math.ceil(i / 2) * (i % 2 ? 1 : -1) || 0 })).sort((a, b) => a.place - b.place);
}
