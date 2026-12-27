import { MODES } from "@dropzone/shared";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { sfx } from "../audio";

/** Places players marked on the map, by player. Team mates see each other's; without teams a mark stays private. */
export interface Pin { x: number; z: number }
export const PIN_COLOR = "#ffd24a", PIN_TEAM = "#a9d06a";

/** Sets or clears the player's own mark. */
export function setPin(p: Pin | null) {
  const s = net.state; if (!s) return;
  keepPin(net.id, p); sfx.dial();
  if (MODES[s.mode].teams) net.send("mark", p && [p.x, p.z]);
}
export function keepPin(id: string, p: Pin | null) {
  const pins = { ...useGame.getState().pins };
  if (p) pins[id] = p; else delete pins[id];
  useGame.getState().set({ pins });
}
