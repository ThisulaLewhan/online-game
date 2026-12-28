import type { ReactNode } from "react";
import type { ControlId } from "@/lib/controls";

/** Drawn on a 32 grid. Solid shapes and thick limbs, so each one still reads at 24 pixels over a bright map. */
const solid = { fill: "currentColor", stroke: "none" } as const;
const body = { strokeWidth: 3.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const bullet = (x: number) => <path d={`M${x} 25V13q0-6 3-10 3 4 3 10v12zM${x - 0.6} 26.5h7.2V30h-7.2z`} {...solid} />;
const FIRE = <>{bullet(3.5)}{bullet(13)}{bullet(22.5)}</>;

const SHAPES = {
  fire: FIRE,
  aim: <><circle cx="16" cy="16" r="10" strokeWidth="2.8" /><path d="M16 2v8M16 22v8M2 16h8M22 16h8" strokeWidth="2.8" /><circle cx="16" cy="16" r="1.8" {...solid} /></>,
  /** leaping, off the ground */
  jump: <><circle cx="18" cy="5.4" r="3.3" {...solid} /><g {...body}><path d="M17 11.5l-2 7.5M10 8l6.600 3.800L23.500 8.500M15 19l6 2-1.500 5.500M15 19l-5.500 2.500L6 19" /></g><path d="M7 30.300h18" strokeWidth="2.400" strokeDasharray="4 3" /></>,
  /** knees bent, weapon side forward */
  crouch: <><circle cx="17" cy="7.300" r="3.400" {...solid} /><g {...body}><path d="M15.500 13.500L12.500 20.500M15 14.500l7 3M12.500 20.500h7.500v7.500M12.500 20.500L8 24.500l1.500 4" /></g><path d="M5 30.500h22" strokeWidth="2.200" /></>,
  /** flat on the ground */
  prone: <><circle cx="24.500" cy="14" r="3.400" {...solid} /><g {...body}><path d="M20 18L11 21M11 21l-8 2.500M19.500 18.500l4 4.500h5" /></g><path d="M2 28h28" strokeWidth="2.200" /></>,
  /** a magazine going in */
  reload: <><path d="M10.500 13h9l3 14.500-8.500 2z" {...solid} /><path d="M12.500 17.500h8M13.300 21.500h8" stroke="rgb(20 23 15 / .75)" strokeWidth="1.500" /><path d="M6 11.500a10.500 8.500 0 0 1 19-2.500" strokeWidth="2.800" /><path d="M26.600 3.500v7h-7z" {...solid} /></>,
  /** a long gun and a pistol trading places */
  swap: <><path d="M2 8h20V6h6v2h2v3H18l-1 4h-3l.6-4H9l-6 3z" {...solid} /><path d="M12 20h15v4h-8.500l-1 6H13l1-6h-2z" {...solid} /><path d="M3 20v3.500q0 3 3 3h2" strokeWidth="2.400" /><path d="M7 23l4 3.500L7 30z" {...solid} /></>,
  heal: <><path d="M5 10h22v17H5z" strokeWidth="2.600" /><path d="M11.500 10V6h9v4" strokeWidth="2.600" /><path d="M14 13h4v3.500h3.500v4H18V24h-4v-3.500h-3.500v-4H14z" {...solid} /></>,
  zoom: <><circle cx="14" cy="14" r="8.500" /><path d="M20.500 20.500l8 8M10 14h8M14 10v8" /></>,
  /** lungs */
  breath: <><path d="M16 4v10M16 13l-4 3M16 13l4 3" strokeWidth="2.600" /><path d="M12.500 9C7 10.500 3.500 18 4 25.500c.2 3 8.500 1.500 8.500-2zM19.500 9C25 10.500 28.500 18 28 25.500c-.2 3-8.500 1.500-8.500-2z" {...solid} /></>,
  /** open hand */
  use: <g strokeWidth="3.600" strokeLinecap="round"><path d="M10.500 17V8M15 15.500V4.800M19.500 16V6M24 18v-7.500" /><path d="M10.500 15l-.300 5-4.200-4.500q-2-.500-2 1.500l6 10q1.500 2.500 5 2.500h3.500q5.500 0 5.500-6V15z" {...solid} /></g>,
  frag: <><path d="M16 11.500c5.500 0 8.500 4 8.500 9s-3.500 9-8.500 9-8.500-4-8.500-9 3-9 8.500-9zM13 5h6v5h-6z" {...solid} /><path d="M19 5.500l6 1 2.500 8" strokeWidth="2.400" /><circle cx="9" cy="6.500" r="2.800" strokeWidth="1.900" /><path d="M8 18.500h16M8 23.500h16M13 12v17M19 12v17" stroke="rgb(20 23 15 / .7)" strokeWidth="1.300" /></>,
  smoke: <><path d="M4.500 14h10v15h-10zM7 9.500h5V13H7z" {...solid} /><path d="M4.500 18.500h10" stroke="rgb(20 23 15 / .75)" strokeWidth="2" /><path d="M17 12.500a4 4 0 0 1 2.500-7 4.500 4.500 0 0 1 8.300 2A3.800 3.800 0 0 1 26 14.500h-7q-1.500 0-2-2zM19 24a3.200 3.200 0 0 1 1-6 3.600 3.600 0 0 1 6.700 1.300 3 3 0 0 1-1 5.700H21q-1.500 0-2-1z" {...solid} /></>,
  /** a star on its way up */
  flare: <><path d="M16 2l2.200 6.300L24.500 6l-2.300 6.300L28.500 14.500l-6.300 2.200 2.300 6.300-6.300-2.300L16 27l-2.200-6.300L7.500 23l2.300-6.300L3.500 14.500l6.300-2.200L7.500 6l6.300 2.300z" {...solid} /><path d="M16 27v4" strokeWidth="2.800" /></>,
  /** a stone thrown in an arc */
  stone: <><path d="M17 17.500l6-2.500 6 3.500 1 6-4.500 4.500h-7.500l-4-5z" {...solid} /><path d="M3 24q1-15 13-17" strokeWidth="2.600" strokeDasharray="4 3.500" /><path d="M14.500 2.500l6 4.500-6.500 4z" {...solid} /></>,
  /** an ear */
  ear: <><path d="M9 13a7.500 7.500 0 0 1 15 0c0 6-5 6.500-5.500 11a4 4 0 0 1-7.500 1.500" strokeWidth="3" strokeLinecap="round" /><path d="M13 13.500a3.500 3.500 0 0 1 7 0q0 2.500-3.500 4" strokeWidth="2.400" strokeLinecap="round" /></>,
  /** a blade */
  knife: <><path d="M29 3L14 20l-4-4z" {...solid} /><path d="M7.500 15l9 9" strokeWidth="3" /><path d="M11 21l-7 7" strokeWidth="4.500" /></>,
  /** forward, and backward under a brake bar */
  gas: <path d="M16 3l11 12h-6v14H11V15H5z" {...solid} />,
  brake: <><path d="M16 29l11-12h-6V9H11v8H5z" {...solid} /><path d="M7 4.500h18" strokeWidth="3.400" /></>,
  handbrake: <><circle cx="16" cy="16" r="8.500" strokeWidth="2.600" /><path d="M5.500 7a14 14 0 0 0 0 18M26.500 7a14 14 0 0 1 0 18" strokeWidth="2.600" /><path d="M14 20.500v-9h2.500a2.700 2.700 0 0 1 0 5.400H14" strokeWidth="2.400" /></>,
  seat: <><path d="M8 4h5l1.500 13H24v5H10zM10.500 24H23v2.500H10.500z" {...solid} /><path d="M19 11h8" strokeWidth="2.600" /><path d="M25 6.500l5 4.500-5 4.500z" {...solid} /></>,
  ride: <><circle cx="16" cy="16" r="11.500" strokeWidth="3" /><circle cx="16" cy="16" r="3" {...solid} /><path d="M5 14.500l9 1M27 14.500l-9 1M16 18v9" strokeWidth="3" /></>,
  leave: <><path d="M4 4h13v24H4z" strokeWidth="2.600" /><path d="M12 16h13" strokeWidth="3" /><path d="M22 9.500l8 6.500-8 6.500z" {...solid} /></>,
  door: <><path d="M7 29V4h13v25" strokeWidth="2.800" /><path d="M7 4l9 3.500V29L7 29z" {...solid} /><path d="M3 29.500h26" strokeWidth="2.400" /></>,
  fuel: <><path d="M6 9h17l3 3v17H6z" {...solid} /><path d="M9 9V4.500h9V9" strokeWidth="2.400" /><path d="M23 9l4-5" strokeWidth="3" /><path d="M10 14l11 11M21 14L10 25" stroke="rgb(20 23 15 / .7)" strokeWidth="1.800" /></>,
  lamp: <><path d="M3 12.500h11l5-4.500v16l-5-4.500H3z" {...solid} /><path d="M23 16h7M22.500 9.500l5.500-3.500M22.500 22.500l5.500 3.500" strokeWidth="2.800" /></>,
  bag: <><path d="M7 13q0-6 9-6t9 6v16H7z" {...solid} /><path d="M12.500 7V4.500q0-1.500 1.500-1.500h4q1.500 0 1.500 1.500V7" strokeWidth="2.200" /><path d="M10.500 19h11v6.500h-11zM14 14h4" stroke="rgb(20 23 15 / .75)" strokeWidth="1.700" /></>,
  help: <><path d="M4 11h5l12-7v24l-12-7H4z" {...solid} /><path d="M25 11q3 5 0 10" strokeWidth="2.800" /></>,
} satisfies Record<string, ReactNode>;
export type IconId = keyof typeof SHAPES;

export function Icon({ id, className, size }: { id: IconId; className?: string; size?: number | string }) {
  return <svg viewBox="0 0 32 32" width={size} height={size} className={className} fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden>{SHAPES[id]}</svg>;
}
/** What each control shows when nothing else is going on. */
export const CONTROL_ICON: Partial<Record<ControlId, IconId>> = {
  fire: "fire", fire2: "fire", aim: "aim", jump: "jump", crouch: "crouch", prone: "prone", reload: "reload", swap: "swap", heal: "heal", zoom: "zoom", breath: "breath", use: "use", frag: "frag",
};
