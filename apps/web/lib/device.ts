import { useSyncExternalStore } from "react";

/** True when a finger is the main pointer: phones and tablets, not laptops that happen to have a touchscreen. */
const query = () => window.matchMedia("(hover: none) and (pointer: coarse)");
export const isTouch = () => typeof window !== "undefined" && query().matches;

const watch = (mq: () => MediaQueryList) => (cb: () => void) => { const m = mq(); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };
const watchTouch = watch(query);
export const useTouch = () => useSyncExternalStore(watchTouch, isTouch, () => false);

const upright = () => window.matchMedia("(orientation: portrait)");
const watchUpright = watch(upright);
export const usePortrait = () => useSyncExternalStore(watchUpright, () => upright().matches, () => false);

/** iPhone Safari has no page full screen; there the home-screen app is the way to lose the browser bars. */
export const canFullscreen = () => typeof document !== "undefined" && !!document.documentElement.requestFullscreen;
const noWatch = () => () => {};
export const useCanFullscreen = () => useSyncExternalStore(noWatch, canFullscreen, () => true);

/** How this phone installs the game: "ios", "android", or null on computers and when it already runs as an app. */
const installKind = () => {
  if (!isTouch() || window.matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches || (navigator as { standalone?: boolean }).standalone) return null;
  // iPads call themselves Macs.
  return /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? "ios" : "android";
};
export const useInstallKind = () => useSyncExternalStore(watchTouch, installKind, () => null);

/**
 * Full screen and sideways, as far as the browser allows. Needs a tap to work, so it is tied to the
 * buttons that lead into a match. Failing is fine: the game also runs inside the browser bars.
 */
export async function enterGameView() {
  if (!isTouch()) return;
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: "hide" }); } catch { /* not allowed here */ }
  try { await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.("landscape"); } catch { /* iOS, or not in full screen */ }
}
