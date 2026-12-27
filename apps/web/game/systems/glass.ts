import type { PerspectiveCamera } from "three";

/** Where the rim of the scope sits this frame, in vmin. Written by the engine, read by the overlay without going through React. */
export const glass = { x: 0, y: 0, kick: 0 };

/** The zoom ring of a sniper scope: where it is turned to and where it has got to. Turned by the wheel, a key or a thumb. */
export const dial = { to: 4, at: 4 };

/** The camera while a match is on screen, for what is drawn over a place in the world. */
export const eye: { cam: PerspectiveCamera | null } = { cam: null };
