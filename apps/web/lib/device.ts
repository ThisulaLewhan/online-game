import { useSyncExternalStore } from "react";

/**
 * True when a finger is the main pointer: phones and tablets, not laptops that happen to have a touchscreen.
 * Whether it can hover is not asked, since a number of phones say yes to that.
 */
let coarse: MediaQueryList | null = null, playing = false;
const query = () => (coarse ??= window.matchMedia("(pointer: coarse)"));
export const isTouch = () => typeof window !== "undefined" && (playing || query().matches);
/** A match that began with touch controls keeps them, even if a pen or a mouse turns up in the middle of it. */
export const keepTouch = (on: boolean) => { playing = on; };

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

/** Keeps a phone's screen on while the game is open. The browser lets go whenever the page is hidden, so it is asked again on return. */
export function stayAwake() {
  if (!isTouch() || !("wakeLock" in navigator)) return () => {};
  let lock: WakeLockSentinel | null = null, asking = false, over = false;
  const ask = async () => {
    if (over || asking || document.visibilityState !== "visible" || (lock && !lock.released)) return;
    asking = true;
    // Refused in battery saver, and by some browsers until the first touch.
    try { lock = await navigator.wakeLock.request("screen"); if (over) void lock.release(); } catch { /* the next touch asks again */ }
    asking = false;
  };
  void ask();
  document.addEventListener("visibilitychange", ask); window.addEventListener("pointerup", ask);
  return () => { over = true; document.removeEventListener("visibilitychange", ask); window.removeEventListener("pointerup", ask); void lock?.release(); };
}
