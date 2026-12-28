import type { InvMsg, ThrowKind } from "@dropzone/shared";

/** Everything that goes in the hand instead of a gun and is used with the fire control. */
export type Held = ThrowKind | "flare";
export const HELD_NAME: Record<Held, string> = { frag: "Frag grenade", smoke: "Smoke grenade", stone: "Stone", flare: "Flare gun" };

/** What a player can take in hand right now and how many there are. */
export function throwables(inv: InvMsg | null, riding: boolean): { k: Held; n: number }[] {
  if (!inv) return [];
  return ([["frag", inv.frags], ["smoke", inv.smokes], ["stone", riding ? 0 : inv.stones], ["flare", riding ? 0 : inv.flares]] as const).flatMap(([k, n]) => (n > 0 ? [{ k, n }] : []));
}

/** One press takes the kind thrown last in hand, further presses go through the others, and after the last one the gun is back. `turn` counts the presses since the gun was put away. */
export function nextHeld(list: { k: Held }[], held: Held | null, last: Held, turn: number): Held | null {
  if (!list.length) return null;
  const at = list.findIndex((o) => o.k === (held ?? last));
  if (!held) return list[Math.max(0, at)].k;
  return turn >= list.length ? null : list[(at + 1) % list.length].k;
}
