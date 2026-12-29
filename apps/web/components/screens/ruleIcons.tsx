import type { ReactNode } from "react";
import { ONE_TEAM } from "@dropzone/shared";

const solid = { fill: "currentColor", stroke: "none" } as const;
/** Drawn on a 32 grid, one for every rule of a match. */
const RULES = {
  team: <><circle cx="11" cy="9" r="4.500" {...solid} /><path d="M2.500 27v-5a8.500 8.500 0 0 1 17 0v5z" {...solid} /><circle cx="22.500" cy="11" r="3.600" {...solid} /><path d="M22 27h7.500v-4.500a7 7 0 0 0-9-6.700q1.600 2.700 1.500 6.200z" {...solid} /></>,
  clock: <><circle cx="16" cy="17.500" r="11" strokeWidth="3" /><path d="M16 11v7l4.500 3M12.500 3h7" strokeWidth="3" /></>,
  /** a head with torn hair, uneven eyes and a few teeth left */
  zombie: <path fillRule="evenodd" d="M6 13L4.500 6.500 9 8.500l1.500-5L14 7l3-4.500L19 7l5-3.500.5 5 3.500 1-2 4v7l-3 2.500V29H9v-6l-3-2.500zM11 13a3 3 0 1 0 .01 0zM20.500 14a2 2 0 1 0 .01 0zM11 22.500V26h2.500v-1.800H16V26h2.500v-1.800h2.500v-1.700z" {...solid} />,
  /** a mast that sends */
  tower: <><path d="M16 11.500L9 29M16 11.500L23 29M11.800 22h8.400M13.700 17.300l6.500 4.700M18.300 17.300L11.800 22" strokeWidth="2.400" /><circle cx="16" cy="8.500" r="2.800" {...solid} /><path d="M10 14a8 8 0 0 1 0-11M22 14a8 8 0 0 0 0-11" strokeWidth="2.600" /></>,
  bot: <><path fillRule="evenodd" d="M7 10h18q2 0 2 2v13q0 2-2 2H7q-2 0-2-2V12q0-2 2-2zM11 14.500a2.400 2.400 0 1 0 .01 0zM21 14.500a2.400 2.400 0 1 0 .01 0zM10.500 21.500V24h11v-2.500z" {...solid} /><path d="M16 10V5.500M2.500 16v6M29.500 16v6" strokeWidth="2.600" /><circle cx="16" cy="4.500" r="2.300" {...solid} /></>,
  /** a skull: so many kills */
  kills: <path fillRule="evenodd" d="M16 3c7 0 11.500 4.500 11.500 11 0 4-1.700 6.500-4.500 8v6h-3.500v-3H17v3h-2v-3h-2.500v3H9v-6c-2.800-1.500-4.500-4-4.500-8C4.500 7.500 9 3 16 3zM11 11.500a3.200 3.200 0 1 0 .01 0zM21 11.500a3.200 3.200 0 1 0 .01 0zM16 17.500l-1.700 3.500h3.400z" {...solid} />,
  flag: <><path d="M8 3v26" strokeWidth="3" /><path d="M9.500 4.500q5-2.500 9 0t9 0v12q-5 2.500-9 0t-9 0z" {...solid} /></>,
  waves: <path d="M3 9.500q4.300-5 8.700 0t8.600 0 8.700 0M3 17.500q4.300-5 8.700 0t8.600 0 8.700 0M3 25.500q4.300-5 8.700 0t8.600 0 8.700 0" strokeWidth="3" />,
  gun: <path d="M2 10h20V8h2.500v2H30v4h-7l-1 4h-5l-2 8H8.500l2-8H7q-3 0-5-2z" {...solid} />,
  /** back into the fight */
  back: <><path d="M26.500 16A10.500 10.500 0 1 1 22 7.400" strokeWidth="3" /><path d="M19 11.500h8.500V3z" {...solid} /></>,
} satisfies Record<string, ReactNode>;
export type RuleId = keyof typeof RULES;
export function RuleIcon({ id, className = "size-7" }: { id: RuleId; className?: string }) {
  return <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{RULES[id]}</svg>;
}

/** So many people as are in one team. Two teams stand on both sides of a line, one team has a line around it. */
export function TeamIcon({ squad, className = "h-6" }: { squad: number; className?: string }) {
  const n = squad === 0 ? 4 : squad === ONE_TEAM ? 5 : squad, gap = squad === 0 ? 7 : 0, pad = squad === ONE_TEAM ? 5 : 1, w = n * 11 + gap + pad * 2;
  return (
    <svg viewBox={`0 0 ${w} 24`} className={`w-auto max-w-full ${className}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      {Array.from({ length: n }, (_, i) => { const x = pad + 5.5 + i * 11 + (i > 1 ? gap : 0); return <g key={i} {...solid}><circle cx={x} cy="7.500" r="3" /><path d={`M${x - 4.500} 20v-3.500a4.500 4.500 0 0 1 9 0V20z`} /></g>; })}
      {squad === 0 && <path d={`M${w / 2} 2v20`} />}
      {squad === ONE_TEAM && <rect x="1" y="1" width={w - 2} height="22" rx="4" />}
    </svg>
  );
}

/** One, two or three bars, as for a signal. */
export function LevelIcon({ level, className = "h-6 w-7" }: { level: number; className?: string }) {
  return <svg viewBox="0 0 28 24" className={`shrink-0 ${className}`} fill="currentColor" aria-hidden>{[0, 1, 2].map((i) => <rect key={i} x={2 + i * 9} y={14 - i * 6} width="6" height={8 + i * 6} opacity={i <= level ? 1 : 0.28} />)}</svg>;
}
