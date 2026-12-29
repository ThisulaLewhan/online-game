import { SPIT_FAR, Z_LOSE } from "@dropzone/shared";

/** What to know before a night with zombies: what to do, and why. The first ones matter most: the lobby shows six of them, phones fewer, and How to play all. */
export const ZOMBIE_HOURS = "Zombies rise from 8 PM to 4 AM";
export const ZOMBIE_GUIDE: [string, string][] = [
  ["Crouch in the open", "They are everywhere, but do not hear somebody who sneaks. They see you only up to 5 m in front of them. The ear by your health shows how far you are heard. While you are low it turns into an eye and shows how close they must come to see you."],
  ["Kill from behind", "Sneak around one that has not noticed you, more than 5 m from its face, and press F or tap Silent kill. One stab with your knife, without a sound."],
  ["Knife one that attacks", "Close to it, F or the Knife button strikes. Two strikes kill any kind, and nobody hears it."],
  ["Chased? Break their sight", "Get behind a wall or house, or into tall grass or a bush, then crouch and move on. They search where they last saw you for 12 seconds. Grass does not help if they are closer than 12 m when you drop into it."],
  ["Throw smoke when caught", "Zombies lose whoever is inside it, even running. Leave on the far side, so the smoke stays between you."],
  ["Throw a stone", "They go to look where it lands, and it turns up to four that chase you away for 5 seconds. Each falls for it once in 12 seconds. You can carry five."],
  [`Get ${Z_LOSE} m away`, "Then they lose you and give up."],
  ["Do not camp on roofs", "They climb walls, and smell you after 45 seconds. Shoot a climber and it falls."],
  ["Rob the midnight crate", "Go in while its siren is silent. At 4 AM it burns."],
  ["Go inside, shut the door", "It takes six of them to break one."],
  ["Shoot only if you must", "A shot gives you away for 7 seconds, even lying in grass. Those within 40 m come straight for you, more come running, and new ones rise faster."],
  ["Fire a flare at night", "It calls a small supply drop to you, and everybody sees where. At sunrise it is worthless."],
  ["Shoot a parked car", "Its alarm draws them there, away from you."],
  ["Mind your lamp", "Zombies ignore light, but other players see it across the map."],
  ["Collect bullets by day", "More lie about in these matches. The sunrise kills the zombies."],
];

/** The kinds, most common first. Their pictures are made from the models in the game: `node scripts/render-previews.mjs <url> zombies`. */
export const ZOMBIE_KINDS: { id: string; name: string; look: string; does: string; tip: string; brief: string }[] = [
  { id: "hollow", name: "Hollow", look: "Gaunt, in torn clothes", does: "The most common kind, more than half of them. Wanders alone and runs once it has found you.", tip: "Go around it, or kill it silently from behind.", brief: "The most common. Go around it or stab it from behind." },
  { id: "screamer", name: "Screamer", look: "Thin and pale, with a jaw that hangs open", does: "Screams when it finds you. Up to 11 others within 75 m come running. It has the least health.", tip: "Shoot it first, before the scream is out.", brief: "Its scream calls up to 11 others. Shoot it first." },
  { id: "sleeper", name: "Sleeper", look: "Broad, lying face down", does: "Lies still on the ground, often in dark rooms, until steps come close. It has the most health.", tip: "Crouch past it, or kill it while it sleeps.", brief: "Lies in dark rooms. Crouch and it stays asleep." },
  { id: "climber", name: "Climber", look: "Low, on all fours, with long arms", does: "Goes up a wall more than twice as fast as the others and smells you on a roof first.", tip: "One hit on the wall knocks it down.", brief: "Fast up any wall. One hit knocks it down." },
  { id: "spitter", name: "Spitter", look: "Swollen, with a sick green belly", does: `Stops up to ${SPIT_FAR} m away and spits at the spot you are running to.`, tip: "Change direction when it leans back, or take cover.", brief: `Spits from ${SPIT_FAR} m at where you run. Change direction.` },
];

/** Who comes in zombie waves. Nobody sleeps there and nobody can hide, so other things matter. */
export const WAVE_KINDS: { id: string; name: string; brief: string }[] = [
  { id: "hollow", name: "Hollow", brief: "Slow at first. From wave 3 on, more and more of them run." },
  { id: "climber", name: "Climber", brief: "From wave 3. Low, on all fours and a little faster. Aim down." },
  { id: "spitter", name: "Spitter", brief: `From wave 4. Spits from ${SPIT_FAR} m at where you run. Change direction.` },
  { id: "screamer", name: "Screamer", brief: "From wave 6. Its scream makes the others faster. Shoot it first." },
  { id: "warden", name: "The Warden", brief: "Every fifth wave. Slow to fall and hits hard. Keep your distance." },
];
