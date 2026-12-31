# DropZone

A private shooter for up to ten friends with seven game modes, five islands for battle royale, five small arenas and a hospital full of zombies, played in the browser on a computer, phone or tablet. No accounts and no database.

- `apps/web`: Next.js site and the 3D client
- `apps/server`: Colyseus game server. It decides movement, hits, loot, the zone and the result
- `packages/shared`: maps, physics, weapons and message types used by both

## Run it locally

Needs Node 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. The game server runs on port 2567.

**On a phone:** connect it to the same Wi-Fi and open `http://<your computer's IP>:3000`. If it cannot connect, allow Node through the computer's firewall on ports 3000 and 2567. Full screen, rotation lock and the share sheet may be unavailable over plain `http`; they work on the deployed `https` site.

## Game modes

The host picks the mode and its rules in the lobby. The server checks and applies them. Every mode except Zombie waves can be played solo, as duo, trio or squad, in teams of 5 to 8, or in two teams of any size.

| Mode | Maps | Wins | Ends |
| --- | --- | --- | --- |
| Classic royale | The five islands | Last team standing. With One team everybody plays together against the zone and the zombies, and wins if somebody is alive when the final circle closes. Teammates can revive each other | Last team. The zone closes over 15, 20 or 25 minutes, on the extra large map over 20, 25 or 30 |
| Team deathmatch | All five arenas | Higher score. Everyone chooses their weapons. Two teams have a base each, smaller teams and solo players start anywhere | Timer or team kill target |
| Hold the zone | All five arenas | Everyone chooses their weapons. First side to the point target. Every second a side holds the zone alone, it wins a point and the others lose one. After 25 points the zone moves | Point target, no clock |
| Gun game | All five arenas | First to get a kill with every one of the 13 guns on the list, for their team too if they have one | List finished, optional timer |
| Snipers only | All five arenas | Most kills with a Kar98k | Timer or kill target |
| Survival | All five arenas | Everyone chooses their weapons. Most kills | Timer or kill target |
| Zombie waves | Greywater Hospital | Alone or all together against the dead, who get more and tougher every wave | Nobody left standing, or 10, 20 or 30 waves survived |

Every kill is shown to everybody at the top right for six seconds: who did it, a picture of the weapon, a mark for a headshot, and who fell.

**Bots** fill the empty places in every mode except Zombie waves. The host picks how many and Easy, Normal or Hard in the lobby, which says what each level is like. Arenas and One team take up to 9, any other Classic royale up to 50 on top of the 10 people. They walk, reload, heal, throw grenades, revive team mates and hold the zone. In Classic royale they jump from the plane, search houses for equipment, leave for the next circle in time, fight zombies, and call dead team mates back at a tower. Those in a team with a person jump after them, stay close, leave them what lies beside them, and ride along when they drive. They climb ladders, go through windows and over low walls, jump down from upper floors, and keep watch from roofs. A pistol is only for the first minutes: they look for a bigger gun and leave the pistol for it. Later they trade the gun they need least for one that suits their pair better, and in a fight they hold the one that fits the distance. They do not drive themselves or open air drops. Walls, smoke, tall grass, bushes and the leaves of trees hide a player from them, and deep forest limits how far they see. They remember who they lost sight of and search the places that person can have got to, except those a bot of their side has already looked at. In a fight they weigh the places around them by their health, ammunition, company and opponents, so they take cover, look around corners, come from the side or push. Better ones with a long range rifle also keep watch from a house or a hill with something at their back, wait a few seconds for a surer shot at somebody far away, change places after shooting, use smoke in the open and leave early for the next circle. A shot that hits or passes close tells them which way it came from, but not exactly how far: they get something solid between them and the shooter first, and look out for them after that if their gun reaches. At night they carry a light, which others see from far away, and Normal and Hard bots put it out when somebody is near. In the dark they see what a person sees: hardly anything beyond twenty metres, except a light, a shot, or whoever a lamp falls on. In a team they switch it as the person does. Among zombies those two walk softly, go around the ones that have not noticed them, use the knife on one or two, run from a crowd, and do not shoot at strangers far away, since every shot calls more of them. For a long way they take a vehicle that stands nearby, wait for bots of their team, and get out at the end. When a person of their team creeps or lies in wait they do the same: they stay quiet, find a hiding place of their own nearby and hold their fire until that person shoots, somebody has noticed them or walks right up to them. When the person lies down they lie down too, in grass close by if there is any. They aim as a hand does: they see where somebody was a moment ago, follow a steady runner, shoot past one who turns around, and correct in separate small movements while the gun kicks. How late, how far off and how steady that is depends on the level. They hear running from 18 m and walking from 7 m, but no crouched steps. They know only what they see or hear, and have the same guns and health as a player. Their names start with Bot, and in an arena one of them leaves when a friend joins a full room. The code is in `apps/server/src/bots` and is only loaded by the server when a room asks for bots; the page has nothing extra to download.

Any mode can be started alone. Everywhere except in Classic royale and Zombie waves a player comes back 4 seconds after a death, with a short protection that ends when they shoot, and health returns by itself 6 seconds after the last hit, except in Snipers only, where only med kits heal. There they lie inside houses, in other rooms each time, and new ones come every 30 seconds for those that were taken. A tie on kills goes to fewer deaths, then more damage. If those match too, it is a draw.

In Snipers only everyone starts every life with a Kar98k, 30 bullets, a light vest and a light helmet, and never carries more than 30 bullets for it. Whoever falls leaves their bullets on the ground for a minute. One AWM lies in the middle of the map, once per match, with 20 bullets of its own that nothing refills. It drops where its owner falls and is gone when it is empty. A hit in the head ends it in spite of the helmet.

Team deathmatch, Hold the zone and Survival open with a choice of a main gun and a sidearm, with your last choice already picked. There are 20 seconds for it, and the match starts 3 seconds after everyone here has pressed Ready. Press `L` during the match, or Change weapons on a phone after a death or in the menu, to choose again for your next life.

**Zombie waves** is the mode to play alone. Everyone starts in the court of a walled hospital with a pistol and 500 points. A hit pays 10 points, a kill 60, a headshot 100 and the knife 130. The dead tear the boards off twelve windows and climb in; `F` at a window nails them back on. Points buy guns, bullets, grenades and armour from the walls, open five gates to the other areas, and pay for four machines that each give one lasting advantage. The main switch in the power house turns on the lamps, three of the machines and the workbench, which makes the gun in your hand better twice. A supply crate under a beam of light gives a random gun and moves after a few uses. Some zombies leave something behind that helps everybody for 30 seconds or at once. Every fifth wave brings the Warden. The dead always know where everybody is, but smoke hides whoever stands in it. Whoever is knocked out comes back when the wave is over. Nothing about a match is saved.

Rules live in `packages/shared/src/modes.ts` and `waves.ts`, guns in `packages/shared/src/weapons.ts`.

Aim assist pulls the view slightly toward an opponent who is almost under the crosshair while you aim or shoot. Each player can turn it off in Settings.

## Maps

The host picks the map in the lobby. Everyone sees the choice, and each browser loads only the chosen map.

The islands are for Classic royale and come in two sizes, chosen next to a small picture of the map in the lobby. Large (L) is about 1500 m across; Small (S) is about 500 to 600 m, for quick matches. All large maps, and the small Green Valley, have a deep river with two long bridges. No two have the same outline, and each ends in beaches and open sea.

Military Island has a third size, which is the default: Extra large (XL), 3000 m from north to south, about 2400 m wide and 30 minutes. It is the large map stretched to 1.44 times its size, with one more big island to the north and two more bridges to reach it. Small villages of six houses stand all over it.

A match on it starts at 2 PM and ends at 11 AM the next day. It is fully dark from 8 PM to 4 AM, about 11 of the 30 minutes (shorter matches scale with it), and nothing beyond about 170 m can be made out then unless it is lit. Everyone sees the same light, because it follows the clock of the room, and the time is shown under the small map. When it gets dark the houses and street lamps light up by themselves, one after the other. `V`, or the lamp button on a phone, turns your head lamp on and off, and the headlights while you drive. Nobody has to pick one up, and everyone else can see it. The rules for the time of day are in `packages/shared/src/day.ts`, the colours in `apps/web/game/world/day.ts`. The small and large sizes have the same night only while zombies are switched on. All other matches stay in daylight.

Lamps in houses and on streets can be shot out, or broken by a grenade. They stay dark for everyone until the next match. Bridges have street lamps on both sides in turn, close enough that their light meets.

The host can switch on **Zombies at night** for Military Island in all three sizes. On S and L the match then runs from 2 PM into the next morning too, squeezed into its 15, 20 or 25 minutes. It is off by default. They rise one by one from 8 PM to 4 AM, on open ground of every kind, at least 26 m apart and out of sight, up to 28 around each player and 170 in all (130 on L, 70 on S). A hollow one has 100 health where a player has 250. There are five kinds, all dark against the night: hollow ones; screamers, thin with a gaping jaw, whose scream calls up to 11 others from 75 m; sleepers, curled up on the ground or in rooms, which wake only from steps very close by; climbers, on all fours, twice as fast up a wall; and spitters, swollen, which keep their distance and spit where you are heading. Each wanders alone, stops and looks around. When one finds somebody, up to four others within 25 m come along, and afterwards they spread out again. They find their way around walls and through open doors (`apps/server/src/systems/way.ts`). They hear running from 40 m, walking from 18 m, slow steps from 8 m, and nothing of a player who crouches or lies down. Shots carry 100 m, engines 220 m and explosions 320 m, but only the nearest 8 to 14 come to look. An idle zombie sees a standing player from 20 m, a crouched one from 5 m and a lying one from 2 m. A low player is only seen in front of it, up to 60 degrees to either side, so its back and sides are safe to sneak up on. They give up on anybody more than 40 m away. There are three more ways to shake them off. **Break their sight**: behind a wall, a house or a shut door, or in tall grass or a bush, crouch or lie down. They run to where they last saw you, search around there and give up 12 seconds after they lost sight. In the grass they notice you from 1.6 m when you lie and 3 m when you crouch, but a zombie within 12 m that sees you drop into it keeps its eyes on you. **A shot undoes all of it** for 7 seconds: the eight nearest within 40 m go straight for the shooter, however low they lie, up to 14 more come running, and new ones rise faster. Whoever only crouches in the open stays seen, and standing up within 11 m of them gives you away. **Smoke**: they lose whoever is inside it within a second, even somebody who runs, and do not see through it. **A stone** turns up to four that chase somebody and hear it land (45 m) away for 5 seconds, except those within 4 m of that player, and each falls for one only every 12 seconds. The screen darkens from the edges to the beat of your heart while you are hunted, fast while they see you and slower while they search. Nothing tells you that they gave up. Light does not attract them. Somebody on a roof or a tower is not out of reach: zombies that notice them climb the wall, and after 45 seconds up there the nearest ones smell them, however still they lie. A shot knocks a climber down. The rules for this are in `apps/server/src/systems/zombies.ts`; buildings need nothing special. In these matches every player has a knife (`F`): one stab from behind silently kills a zombie that has noticed nobody, and up close from any other side two strikes, 0.6 seconds apart, kill any kind. A stone also lures the nearest idle ones to where it lands. An ear next to the health bar shows how far the player is heard, 100 m for 7 seconds after a shot. While they crouch or lie it turns into an eye and shows how close a zombie must come to see them. They cannot climb through windows, and a shut door holds until six or more pound on it. The sunrise kills them all. While they are switched on the lobby is a moonlit night with zombies behind the players and shows a survival guide with a picture and details of each kind and, on a second tab, how to survive (`apps/web/lib/zombieGuide.ts`, also in How to play), and a warning comes at 7 PM. About four houses in ten are dark inside from the start. Bodies stay until the match is over, for everyone. Stones lie outside in these matches: single ones in woods and fields, three or four together at the foot of rocks. You can carry five. These matches have about twice the ammunition. One usual supply drop comes before dark and none at night. At midnight a crate of its own comes down inside the next circle. It carries a white light seen from far away. Its siren wails for 20 seconds and rests for 30; it gathers the 12 nearest zombies within 260 m, and they wander off while it is silent. At 4 AM the crate burns with whatever is left in it. It holds three rare finds, a flare gun, a med kit and a grenade. The results screen counts the zombies each player killed. At night a shot or an explosion is seen from across the map, as head lamps are. The server decides everything about them (`apps/server/src/systems/zombies.ts`); browsers get their positions ten times a second and draw them all in one call (`apps/web/game/characters/zombies.ts`).

Between the towns there are about sixty small places to find on a large map, among them an old temple with a stair to its top, an amphitheatre, an underground bunker, a crashed plane, caves, ruins, standing stones, fields and lone houses. Zoom in on the map to see their names.

Eight very large places stand only once on a large map, most of them near the coast: a military base, a shipyard with a freighter to walk through, a container yard, a nuclear plant, a school, a prison, a city and an airport. Each has its own buildings, a road to its gate, more loot than anywhere else and two or three rare finds. The extra large map has the same eight, spread over its islands. A small map has room for one or two of them. They are built in `packages/shared/src/landmarks.ts`, and the map generator looks for level ground for them. Woods, meadows of two kinds of tall grass and three kinds of bushes fill the rest.

| Map | Setting | Plays like |
| --- | --- | --- |
| Military Island | Coast, base and radar hill | A bit of everything |
| Green Valley | Farms, river, forest | Tall grass and hedges to hide in |
| Desert Outpost | Sand, mud-brick town, mesas | Long shots, little to hide behind |
| Urban Warfare | Abandoned city | Streets, ruins and rooms at close range |
| Mountain Base | Snowy summit | Whoever holds the top sees everything |

The arenas are 50 to 170 m long, walled in, and the same from both ends, so neither side has the better start.

| Arena | Setting | Plays like |
| --- | --- | --- |
| Freight Yard | Containers around a warehouse | Lanes, corners and two floors |
| Temple Ruins | Overgrown temple | Fight for the platform in the middle |
| Old Library | Reading hall with a gallery | Close range on two levels |
| Market Town | Houses around a square | Doors, windows and stalls |
| Dry Gulch | Desert valley with lookouts, huts, ruins and tall grass | Long shots from cover to cover |

Greywater Hospital belongs to Zombie waves alone: a court with a fountain, a chapel with its graveyard, two wards and a power house on a small island, always at night.

The maps are generated by code: islands in `packages/shared/src/maps.ts`, the north island is joined on in `isle.ts`, arenas in `arenas.ts`, the hospital in `ward.ts`, buildings in `buildings.ts`, colours and light in `apps/web/game/world/themes.ts`.

## Buildings, vehicles and explosives

`F` opens and closes doors, gets in and out of vehicles, and revives. A door also opens when you walk into it, and no door closes by itself. The leaf of an open door is solid: go through the doorway, not through the door. Each door opens to the side where it leaves the way free. Wooden doors break under fire and explosions. Walk into a ladder to climb it, walk off the roof at its top to climb down, and crouch to slide.

| Vehicle | Seats | Notes |
| --- | --- | --- |
| Jeep | 4 | Toughest, slowest |
| Buggy | 2 | |
| Motorcycle | 2 | Fastest, breaks first |

`W` `S` accelerate and brake, `A` `D` steer, `Space` is the handbrake, `X` changes seat. The driver cannot shoot, passengers can. Driving uses fuel, and a full tank lasts for about a minute of full throttle; stand next to a vehicle with a fuel can and press `B` to refuel. Vehicles drive through wooden fences and other light things and lose a little speed. A damaged vehicle smokes, burns, and explodes with whoever is inside. Shooting a parked jeep or buggy sets off its alarm for 15 seconds, with the horn and, at night, blinking headlights. The noise draws zombies within 180 m; getting in or wrecking it ends it.

`G` takes a throwable in hand instead of the gun, and each further press the next one: frag grenade, smoke, stone, flare gun, then the gun again. Hold fire to aim along the arc and let go to throw; right click cancels. `1` or `2` goes back to a gun. Everyone sees what you hold and when you are about to throw. A small orange grenade icon appears when a frag grenade lands close to you. It does not tell where. Fuel cans lying on the ground explode when shot. In matches with a night a few hidden spots also hold a **flare gun**, good for one shot, picked and fired the same way, under open sky, and only in the dark: from 8 PM until sunrise, when unused ones become worthless. It calls a small supply drop (one rare find, a med kit and a smoke grenade) close to the shooter. The flare hangs over the shooter for 20 seconds, lights the ground about 75 m around, and is seen from the whole map. On a computer the keys are listed small in the lower right corner; `K` hides or shows them. `I` opens the bag, where the number row drops items; on a phone every line has a Drop button. In Gun game and Snipers only the guns stay with you. Bullets drop a box at a time (30 of 5.56, 20 of 7.62, 35 of 9 mm, 14 of .50, 8 shells); a teammate whose gun they fit picks them up by walking over them.

In Classic royale with teams, a player who runs out of health is knocked down first. They crawl and lose health until a teammate revives them, which takes five seconds. Solo matches, the arena modes and Zombie waves have no knockdown. In Zombie waves only a bought second wind gets somebody up again.

**Recall towers** stand in every royale that is played in teams, unless the host switches them off: 2 on the small maps, 3 on the large ones and 5 on the extra large one, 64 m tall and at least 370 m apart. On the extra large map one of them is near the middle. The map shows each as a small red dot named Recall. One press of `F` on the button at the foot brings one dead team mate back under a parachute near that tower, with full health and nothing in their hands or bag. If several are dead, the one who died first returns. Their old loot stays where they died. The tower then blinks bright red with a siren for 30 seconds, for everybody to see. Each tower works once in a match, for one player and one team. The map does not tell which are used up. A team of which nobody is left alive is out for good.

Items lie inside buildings only, apart from stones and a few hidden finds. At night they glint in the light of your own lamp. Walking over something useful picks it up: bullets for the guns you carry, a better vest or helmet, med kits, grenades, and a gun if a hand is free. Everything else, and anything you dropped yourself, takes `E` or a tap. You can carry 4 med kits, 3 frag grenades, 3 smoke grenades, 1 fuel can, and 300 5.56, 200 7.62, 300 9 mm, 84 .50 and 80 shells.

The small map is at the top left with your team, and then everyone else, listed under it. `M` opens the full map: drag to move it, turn the wheel to zoom. `W` `A` `S` `D` still walk while it is open. Vehicles are not marked on it.

In a team everyone has a number and a colour. They are the same for the whole team, on both maps, over the heads, in the list and on the marks. Team mates have a white edge on the map, and wait at the rim of the small map when they are further away. Click or tap a place on the full map to mark it: the whole team sees the mark, on the maps and in the world, with the distance to it. In solo modes a mark is yours alone.

The edge of the safe zone is a blue wall in the world and a blue line on the map; white shows where it closes next. Outside it the screen turns blue and an arrow points back. Click or tap the full map to mark a place: a dotted line and a pin lead there, and teammates see it too. The first white circle appears about halfway through the first wait, not at the start.

Royale matches start in a plane that crosses the map on a new line every time. `Space` jumps out, holding `W` glides, and `Space` again opens the parachute early. Whoever stays aboard is put out at the end of the line. The zone's clock starts after that.

In a team, `F` (or the button on a phone) takes the lead of the jump. The others then leave the plane beside the leader and open their parachutes at the same moment. Anyone can take the lead instead, jump alone, or steer for themselves on the way down.

Elite vests, elite helmets, the AWM sniper rifle and the M249 only lie in hidden spots (tall grass, roofs with a ladder and tight corners indoors) and in air drops.

A plane drops a crate once or twice in the middle of every royale, once in a blitz, at a random open place inside the next circle. The map does not show it: listen for the plane, and look for the 200 m column of pale red smoke that rises for one minute once the crate has landed. Each crate holds three rare finds (elite vest, elite helmet, AWM, M249 or ghillie suit) and bullets for the gun. Nothing from a crate is picked up by walking over it. Ghillie suits only come this way, at least one per match. A suit takes the colours of the map it is worn on, white above the snow line, and hides its wearer from the red crosshair and the aim help beyond 8 m while they crouch or lie. Timing and contents are in `packages/shared/src/drops.ts` and `apps/server/src/systems/loot.ts`.

After a match everyone still in the room stands on a stage with the winners in front. The buttons there, or the keys `1` to `6`, make your soldier dance, cheer, flip, flex, salute or clap for all to see.

Recoil climbs the same way every time and drifts sideways in long bursts, so pull down and fire in bursts. Crouching takes 30% off it and lying down 70%. With zombies about, a player can carry twice the bullets of every calibre. After about 28 seconds of running a player gets tired and runs 10% slower until they rest or walk. A thin line under the health bar shows how much is left.

Items, vehicles and the path of the safe zone are different every match. Vehicles stand beside roads and streets, well apart. The server decides all of it, and also checks that an item is on the same floor and not behind a wall before anyone can take it.

Vehicle data lives in `packages/shared/src/vehicles.ts`, explosives in `explosives.ts`.

## Moving and fighting

Deep water is for swimming. `C` dives, `Space` comes up. You can hold your breath for 20 seconds, then you lose health until you surface. Nobody can shoot, throw, reload or heal while swimming, and crossing a river on a large map takes 20 seconds or more. Bridges are quicker and easier to watch. Vehicles do not float.

`C` crouches and `Z` lies down. Both are toggles, and Space gets you up again. Lower is slower, steadier and a smaller target. Jump at a low wall or an open window to climb over it.

Tall grass hides you lying down and bushes hide you crouching: opponents further than 8 m away get no red crosshair and no aim assist on you. They can still see and hit you. Where leaves or grass cover your own soldier, you see its outline; nobody else gets one and the plants stay solid.

Everybody picks their character in the lobby, beside the room code: one of ten, each as a man or a woman, with clothes, skin and hair of their own. The choice is remembered, everyone in the room sees it, and it changes looks only: height, speed and hit areas are the same.

Players have 250 health, which the screen shows as 100; damage and healing on screen use the same scale. A vest protects the body, a helmet the head, and both wear out. The server works out all damage.

## Aiming and scopes

| Sight | Zoom | Found on |
| --- | --- | --- |
| Iron sights | 1.35x | Pistols, AKM, UZI, shotguns |
| Red dot | 1.5x | M416, M249 |
| Holographic | 1.7x | SCAR-L, MP5 |
| 4x | 4x | SKS |
| Zoom scope | 2x to 8x | Kar98k, AWM |

Every weapon has one sight. The scope of the two sniper rifles zooms: turn the mouse wheel while aiming, or press `Q` for the next of 2x, 4x, 6x and 8x. Toward the top the scope pulls a little further than its number, so 8x shows things ten times larger. Settings can reverse the wheel or turn it off, set a separate sensitivity for scopes, and move the view for low-power sights back over the shoulder.

Scopes of 4x and more sway slightly with breathing, less when crouched or lying down. Hold `Shift` while aiming to hold your breath for about four seconds. Shots always go where the reticle points. Sights change only your own view, never damage or accuracy.

## Phones and tablets

The game picks touch controls and lighter graphics by itself when a finger is the main pointer.

| Control | Action |
| --- | --- |
| Left thumb | Move. Inside the ring is walking, past it running. Push up to RUN to keep running after letting go. Crouched or lying down you stay low until you push up to RUN |
| Drag anywhere else | Look around |
| Bullet (right or left) | Shoot. Drag from the right one to track a target |
| Crosshair | Aim on or off, or while held (Settings) |
| 2x to 8x | Zoom a sniper scope. Slide up or down, or tap for the next step |
| Lungs | Hold your breath in a scope of 4x or more |
| Cartridges with arrows | Reload |
| Gun pictures at the bottom | Switch weapon. The box shows the bullets in the magazine, the ones you carry and their calibre |
| Box left of the guns | Use a med kit |
| Box right of the guns | Takes a grenade, smoke, stone or flare gun in hand. Tap again for the next. Then hold the shoot button to aim and let go to throw |
| Wide button | Doors, vehicles, revive |
| Pedals, seat | Accelerate, brake and handbrake, change seat, in a vehicle |
| Backpack | Drop items |
| Low figure, flat figure | Crouch, lie down. Tap again to get up |
| Item card | Pick up the nearest item |
| Small map | Open the full map. Drag to move it, pinch to zoom |
| Jump, crouch in water | Come up, dive |

**Customize controls** in Settings, also reachable from the menu during a match, moves, resizes and fades everything on the play screen, the map, guns, health and menu included, and switches between right- and left-handed. Each part can go up to the edge of the glass. Dropped on another part or on the aim point, it slides to the nearest free place. Layouts are saved on the device; Reset followed by Save brings back the defaults.

Android Chrome goes full screen and landscape when you ready up. iPhone Safari does not allow either, so turn the phone yourself: matches are played in landscape only, and use Share, Add to Home Screen to lose the browser bars. The back gesture opens the menu instead of leaving the match.

Settings has a 30 fps option that saves battery. If a phone cannot hold 60 at the lowest resolution, the game settles at 30 by itself.

## Deploy

The site and the game server are two deployments. Vercel hosts only the site: a match needs one long-running process with open sockets.

### 1. Game server

**Railway:** New Project, Deploy from GitHub repo, pick this repository. `railway.json` and the `Dockerfile` do the rest. Then Settings, Networking, Generate Domain.

**Render:** New, Blueprint, pick this repository. `render.yaml` sets it up.

Open `https://<server address>/health`. It should answer `{"ok":true,...}`.

Keep it at one instance. Rooms live in that process's memory.

### 2. Site

On Vercel: Add New, Project, pick this repository.

1. Set **Root Directory** to `apps/web`.
2. Add the environment variable `NEXT_PUBLIC_GAME_SERVER_URL` with the server's `https://` address.
3. Deploy.

The variable is built into the page. After changing it, redeploy.

Search engines and link previews need the site's public address. On Vercel it is found automatically. Set `NEXT_PUBLIC_SITE_URL` (for example `https://your-domain.com`) if you host the site elsewhere or want another address in search results. `/how-to-play` is a plain page with the modes, maps and controls that search engines can read. Room links are kept out of search results.

## Limits

- The site and the server must come from the same version. After an update deploy both; the page says so when they differ.
- Restarting or redeploying the server ends every open room.
- Render's free service sleeps when idle, so the first visit after a while can take about a minute to connect.
- Room codes are five letters. A room stays open for 15 minutes after the last player has left it.
- Leaving a match leads back to the lobby of the same room, and `Rejoin match` there goes back in. Whoever joins the room meanwhile waits in the lobby for the next match, and the host can end a match nobody is in any more.
- Someone who drops out can also rejoin from the main menu or the invite link, in the same browser. In the respawn modes this works until the match ends, and score and team are kept. In Classic royale it works for the first 5 minutes of the match, and the character stays where it was meanwhile. A lost connection is also restored by itself for 45 seconds at any time.
- A respawn match with nobody left to fight waits 2 minutes for somebody to return, then it ends.

## Check a change

```bash
npm run typecheck
npm test
npm run build
```

The pictures of maps, game modes and items are taken in the game. After changing how something looks, start a local copy and run `node scripts/render-previews.mjs http://localhost:3000`. It needs Playwright, which is not part of this project; the script explains how to point to it.

Add `?debug` to the address to expose `window.__dz` for inspecting a running client.

## Credits

Ground and building textures: [Poly Haven](https://polyhaven.com), CC0. Everything else, including models and sounds, is generated by code in this repository.
