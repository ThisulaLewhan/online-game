import { BOONS, BOON_IDS, BOSS_EVERY, PERKS, PERK_IDS } from "@dropzone/shared";

/** What to know before a night at the hospital, the first ones most of all. The lobby shows six of them, phones fewer. */
export const WAVE_GUIDE: [string, string][] = [
  ["Every hit earns points", "A kill pays more, a headshot 100, the knife 130. Spend them on the guns on the walls. The first ones hang in the court."],
  ["Board up the windows", "Zombies tear the boards off before they climb in. Stand at a window and press F or tap to nail them back on. That pays too."],
  ["Keep moving", "They always know where you are, except in smoke. Run in circles and let them bunch up behind you."],
  ["Open gates", "Five gates lead out of the court and between the areas. More room, better guns, but more windows as well."],
  ["Turn on the power", "The main switch is in the power house in the east. It is free, and brings back the lamps, the machines and the workbench."],
  ["Find the supply crate", "A beam of light stands over it. It gives any gun for 950 points, and moves after a while."],
  [`Wave ${BOSS_EVERY} brings the Warden`, `So does every fifth wave after it. It is large and hits hard. Whoever is still up gets 1,000 points when it falls.`],
  ["Stay together", "Help up whoever is down. Those who are out come back when the wave is over. When nobody is left standing, it ends."],
  ["Take what they drop", BOON_IDS.map((k) => BOONS[k].name).join(", ") + ". It works for everybody."],
  ["Use the machines", PERK_IDS.map((k) => `${PERKS[k].name}: ${PERKS[k].does.toLowerCase()}`).join(". ") + "."],
];
