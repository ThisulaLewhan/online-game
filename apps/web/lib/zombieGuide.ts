import { Z_LOSE } from "@dropzone/shared";

/** What to know before a night with zombies: what to do, and why. The first ones matter most: the lobby shows six of them, phones fewer, and How to play all. */
export const ZOMBIE_HOURS = "Zombies rise from 8 PM to 4 AM";
export const ZOMBIE_GUIDE: [string, string][] = [
  ["Crouch or lie down", "They hear steps, but not somebody who sneaks."],
  ["Go inside, shut the door", "It takes six of them to break one."],
  [`Get ${Z_LOSE} m away`, "Then they lose you and give up."],
  ["Shoot only if you must", "Shots, engines and explosions call them from far away."],
  ["Watch for the midnight crate", "It shines, holds rare things, and its siren gathers them."],
  ["Shoot a parked car", "Its alarm draws them there, away from you."],
  ["Mind your lamp", "Zombies ignore light, but other players see it across the map."],
  ["Collect bullets by day", "More lie about in these matches. The sunrise kills the zombies."],
];
