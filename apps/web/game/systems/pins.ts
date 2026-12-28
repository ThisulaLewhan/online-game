import { rulesOf } from "@dropzone/shared";
import { mateNumber } from "@/lib/mates";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { sfx } from "../audio";

/** Places players marked on the map, by player. Team mates see each other's; without teams a mark stays private. */
export interface Pin { x: number; z: number }
/** Number of a player inside their team, or 0 where there are no teams. */
export const numberOf = (id: string) => { const s = net.state; return s && rulesOf(s).teams ? mateNumber(s.players.values(), id) : 0; };

/** Sets or clears the player's own mark. */
export function setPin(p: Pin | null) {
  const s = net.state; if (!s) return;
  keepPin(net.id, p); sfx.dial();
  if (rulesOf(s).teams) net.send("mark", p && [p.x, p.z]);
}
export function keepPin(id: string, p: Pin | null) {
  const pins = { ...useGame.getState().pins };
  if (p) pins[id] = p; else delete pins[id];
  useGame.getState().set({ pins });
}
