import { MODES, type MatchSettings } from "./modes";
import { clamp, lerp } from "./rng";

/** A match on the extra large map runs from noon through a night into the next morning. Every other match stays in daylight. */
export const hasNight = (s: Pick<MatchSettings, "mode" | "size">) => s.size === "XL" && MODES[s.mode].royale;

/** Shares of a match at which the sun touches the horizon. */
export const SUNSET = 0.36, SUNRISE = 0.7;
/** Hours on the clock against shares of the match. */
const CLOCK: [share: number, hour: number][] = [[0, 12], [SUNSET, 18.25], [SUNRISE, 29.75], [1, 33]];

export interface Daytime {
  /** share of the match that has passed, 0..1 */
  t: number;
  /** 0..24 */
  hour: number;
  /** 0 by day, 1 in the darkest hours */
  night: number;
  /** height of the sun: 1 where it stands at the start, 0 on the horizon, below that at night */
  sun: number;
  /** strength of the light of the sun and of the moon. Never both at once, so one shadow is enough. */
  sunlight: number; moonlight: number;
  /** how far the night's lamps are up, 0..1 */
  lamps: number;
}

const ease = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };

/** What the sky does at a share of the match. Dusk and dawn each take about a quarter of it, so no single minute looks like a change. */
export function dayAt(share: number): Daytime {
  const t = clamp(share, 0, 1), i = CLOCK.findIndex(([at], n) => n > 0 && t <= at), [a, from] = CLOCK[i - 1], [b, to] = CLOCK[i];
  const night = ease(0.17, 0.52, t) * (1 - ease(0.56, 0.88, t));
  // Slow at first, as around a real noon, and at an even pace through the horizon.
  const sun = t < SUNSET ? 1 - (t / SUNSET) ** 1.5 : t < SUNRISE ? -Math.sin(((t - SUNSET) / (SUNRISE - SUNSET)) * Math.PI) : (t - SUNRISE) / (1 - SUNRISE) * 0.85;
  return {
    t, hour: lerp(from, to, (t - a) / (b - a)) % 24, night, sun,
    sunlight: ease(0, 0.6, sun), moonlight: ease(SUNSET, 0.47, t) * (1 - ease(0.59, SUNRISE, t)), lamps: ease(0.4, 0.8, night),
  };
}

/** The same from the clock of the room. */
export const dayOf = (s: { startAt: number; duration: number }, now: number) => dayAt((now - s.startAt) / (s.duration * 60000));

/** "7:40 PM", to ten minutes. */
export function clockText(hour: number) {
  const m = Math.floor(hour * 6) * 10, h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
