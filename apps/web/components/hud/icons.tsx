import type { ReactNode } from "react";
import type { ControlId } from "@/lib/controls";

/** Drawn on a 32 grid. Solid shapes and thick limbs, so each one still reads at 24 pixels over a bright map. */
const solid = { fill: "currentColor", stroke: "none" } as const;
const limb = (d: string, w: number) => <path d={d} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
/** One cartridge, point up, `w` wide with its middle at x. */
const round = (x: number, top: number, w: number, h: number) => <path d={`M${x - w / 2} ${top + h * 0.36}q0-${h * 0.22} ${w / 2}-${h * 0.36} ${w / 2} ${h * 0.14} ${w / 2} ${h * 0.36}zM${x - w / 2} ${top + h * 0.41}h${w}v${h * 0.46}h${-w}zM${x - w / 2 - 0.4} ${top + h * 0.92}h${w + 0.8}v${h * 0.08}h${-w - 0.8}z`} {...solid} />;
const FIRE = <g transform="rotate(-38 16 16)">{round(16, 1, 7.6, 30)}</g>;

const SHAPES = {
  fire: FIRE,
  /** a scope: ring, cross hair and corners */
  aim: <><circle cx="16" cy="16" r="9.200" strokeWidth="2.200" /><path d="M16 3.500v8M16 20.500v8M3.500 16h8M20.500 16h8" strokeWidth="2.200" /><circle cx="16" cy="16" r="1.500" {...solid} /><path d="M2.500 7.500v-5h5M24.500 2.500h5v5M29.500 24.500v5h-5M7.500 29.500h-5v-5" strokeWidth="1.600" /></>,
  /** in the air, one leg ahead */
  jump: <><circle cx="19.500" cy="4.800" r="3.200" {...solid} />{limb("M17.800 11.500L14.600 18", 5.600)}{limb("M18.500 10.800l5 3.700 4.300-3.300", 2.900)}{limb("M16.600 10.600l-6.600.900-2.800 4.700", 2.900)}{limb("M15 19l6.300 1.700-1.300 6.800", 3.700)}{limb("M14 19.200l-4.600 4.600-6.100-.300", 3.700)}</>,
  /** on one knee behind a rifle */
  crouch: <><circle cx="16.500" cy="7" r="3.200" {...solid} />{limb("M18.400 13.200l.600 6.600", 6)}{limb("M17 13.600l-4.800 2.600-3.400-2.400", 2.800)}<path d="M1 10.800h9.500v-1.300h3v1.300h3.500l1.500 3h-6l-.800 2.200h-2.200l.500-2.200H1z" {...solid} />{limb("M17.500 21.300l-7.700.200-.300 7.500", 3.700)}{limb("M9.500 29.600H7", 2.600)}{limb("M19.500 21.500l1.800 6.800 6.500.500", 3.700)}</>,
  /** flat behind a rifle */
  prone: <><circle cx="12.200" cy="12.200" r="3.100" {...solid} /><path d="M0 14.700h6v-1.300h2.500v1.300h3.300l1 2.700H8.500l-.700 2H6l.300-2H0z" {...solid} />{limb("M15.500 17.600l8.500 2.700", 5.200)}{limb("M14.800 18.800l-3.700 3.600-3-1.600", 2.800)}{limb("M24.500 20.600l6 2.700", 3.400)}{limb("M23.500 21.300l-3 2.900 5.500 1.300", 2.900)}</>,
  /** cartridges with a turning arrow round them */
  reload: <><g transform="rotate(38 16 16)">{round(10.600, 9.500, 3.900, 13)}{round(16, 9.500, 3.900, 13)}{round(21.400, 9.500, 3.900, 13)}</g><path d="M5.200 24A13.400 13.400 0 0 1 21.500 3.800M26.800 8A13.400 13.400 0 0 1 10.500 28.200" strokeWidth="2" /><path d="M20.500 .500l6.700 4.600-7.200 3zM11.500 31.500l-6.700-4.600 7.200-3z" {...solid} /></>,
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
  eye: <><path d="M3 16c7-10.500 19-10.500 26 0-7 10.500-19 10.500-26 0z" strokeWidth="2.800" strokeLinejoin="round" /><circle cx="16" cy="16" r="3.800" {...solid} /></>,
  /** an ear */
  ear: <><path d="M9 13a7.500 7.500 0 0 1 15 0c0 6-5 6.500-5.500 11a4 4 0 0 1-7.500 1.500" strokeWidth="3" strokeLinecap="round" /><path d="M13 13.500a3.500 3.500 0 0 1 7 0q0 2.500-3.500 4" strokeWidth="2.400" strokeLinecap="round" /></>,
  /** a blade */
  knife: <><path d="M29 3L14 20l-4-4z" {...solid} /><path d="M7.500 15l9 9" strokeWidth="3" /><path d="M11 21l-7 7" strokeWidth="4.500" /></>,
  /** forward, and backward under a brake bar */
  gas: <path d="M16 3l11 12h-6v14H11V15H5z" {...solid} />,
  brake: <><path d="M16 29l11-12h-6V9H11v8H5z" {...solid} /><path d="M7 4.500h18" strokeWidth="3.400" /></>,
  handbrake: <><circle cx="16" cy="16" r="8.500" strokeWidth="2.600" /><path d="M5.500 7a14 14 0 0 0 0 18M26.500 7a14 14 0 0 1 0 18" strokeWidth="2.600" /><path d="M14 20.500v-9h2.500a2.700 2.700 0 0 1 0 5.400H14" strokeWidth="2.400" /></>,
  /** a seat, and an arrow to the next one */
  seat: <><circle cx="9.500" cy="4.800" r="3.100" {...solid} />{limb("M9.300 11.500l.900 8.500", 5.400)}{limb("M10.800 21.300h7.200l1.300 7.200", 3.700)}<path d="M4.300 12.500L5.800 26h8.500" strokeWidth="2.200" /><path d="M18 10.500h7" strokeWidth="2.600" /><path d="M24 5.700l6.500 4.800-6.500 4.800z" {...solid} /></>,
  ride: <><circle cx="16" cy="16" r="11.500" strokeWidth="3" /><circle cx="16" cy="16" r="3" {...solid} /><path d="M5 14.500l9 1M27 14.500l-9 1M16 18v9" strokeWidth="3" /></>,
  leave: <><path d="M4 4h13v24H4z" strokeWidth="2.600" /><path d="M12 16h13" strokeWidth="3" /><path d="M22 9.500l8 6.500-8 6.500z" {...solid} /></>,
  door: <><path d="M7 29V4h13v25" strokeWidth="2.800" /><path d="M7 4l9 3.500V29L7 29z" {...solid} /><path d="M3 29.500h26" strokeWidth="2.400" /></>,
  fuel: <><path d="M6 9h17l3 3v17H6z" {...solid} /><path d="M9 9V4.500h9V9" strokeWidth="2.400" /><path d="M23 9l4-5" strokeWidth="3" /><path d="M10 14l11 11M21 14L10 25" stroke="rgb(20 23 15 / .7)" strokeWidth="1.800" /></>,
  lamp: <><path d="M3 12.500h11l5-4.500v16l-5-4.500H3z" {...solid} /><path d="M23 16h7M22.500 9.500l5.500-3.500M22.500 22.500l5.500 3.500" strokeWidth="2.800" /></>,
  /** a backpack with side pockets and a lid */
  bag: <><path d="M12 5.500V4q0-2.500 2.500-2.500h3Q20 1.500 20 4v1.500" strokeWidth="2" /><path d="M8 11.500Q8 5 14 5h4q6 0 6 6.500v1.300H8zM8 14.600h16V28q0 2.500-2.500 2.500h-11Q8 30.500 8 28zM6.200 16v11.500H5q-2 0-2-2v-7Q3 16 5 16zM25.800 16v11.500H27q2 0 2-2v-7q0-2.500-2-2.500z" {...solid} /><path d="M11.300 20.500h9.400v6h-9.400zM16 9v9" stroke="rgb(20 23 15 / .75)" strokeWidth="1.500" /></>,
  help: <><path d="M4 11h5l12-7v24l-12-7H4z" {...solid} /><path d="M25 11q3 5 0 10" strokeWidth="2.800" /></>,
} satisfies Record<string, ReactNode>;
export type IconId = keyof typeof SHAPES;

export function Icon({ id, className, size }: { id: IconId; className?: string; size?: number | string }) {
  return <svg viewBox="0 0 32 32" width={size} height={size} className={className} fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden>{SHAPES[id]}</svg>;
}
/** What each control shows when nothing else is going on. */
export const CONTROL_ICON: Partial<Record<ControlId, IconId>> = {
  fire: "fire", fire2: "fire", aim: "aim", jump: "jump", crouch: "crouch", prone: "prone", reload: "reload", zoom: "zoom", breath: "breath", use: "use", bag: "bag",
};
