import { MODES, type MatchSettings } from "./modes";
import { clamp, lerp } from "./rng";
import { WAVE_HOUR } from "./waves";

/** A match on the extra large map runs from the afternoon through a night into the next morning, and so does one with zombies on the smaller sizes of that island. Zombie waves are played in the middle of a night that never ends. Every other match stays in daylight. */
export const hasNight = (s: Pick<MatchSettings, "mode" | "size" | "zombies">) => s.mode === "waves" || ((s.size === "XL" || s.zombies) && MODES[s.mode].royale);

/** Hours of the clock, counted on past midnight: 28 is 4 AM. The clock runs evenly, so a third of a match and a little more is full night. */
export const START_H = 14, DARK_H = 20, PALE_H = 28, END_H = 35;
/** When the sun touches the horizon. */
const SET_H = 18.5, RISE_H = 29.75;
const shareOf = (hour: number) => (hour - START_H) / (END_H - START_H);
/** Shares of a match at which the sun touches the horizon, between which it is as dark as it gets, and midnight. */
export const SUNSET = shareOf(SET_H), SUNRISE = shareOf(RISE_H), DARK = shareOf(DARK_H), PALE = shareOf(PALE_H), MIDNIGHT = shareOf(24);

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

/** What the sky does at a share of the match. Dusk and dawn each take minutes, so no single one looks like a change. */
export function dayAt(share: number): Daytime {
  const t = clamp(share, 0, 1), h = lerp(START_H, END_H, t);
  const night = ease(16.4, DARK_H, h) * (1 - ease(PALE_H, 31.4, h));
  // Slow at first, as in a real afternoon, and at an even pace through the horizon.
  const sun = h < SET_H ? 1 - ((h - START_H) / (SET_H - START_H)) ** 1.5 : h < RISE_H ? -Math.sin(((h - SET_H) / (RISE_H - SET_H)) * Math.PI) : ((h - RISE_H) / (END_H - RISE_H)) * 0.95;
  return { t, hour: h % 24, night, sun, sunlight: ease(0, 0.6, sun), moonlight: ease(SET_H, DARK_H, h) * (1 - ease(PALE_H, RISE_H, h)), lamps: ease(0.3, 0.9, night) };
}

/** The same from the clock of the room. */
export const dayOf = (s: { startAt: number; duration: number; mode?: string }, now: number) => dayAt(s.mode === "waves" ? WAVE_HOUR : (now - s.startAt) / (s.duration * 60000));

/** "7:40 PM", to ten minutes. */
export function clockText(hour: number) {
  const m = Math.floor(hour * 6) * 10, h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
