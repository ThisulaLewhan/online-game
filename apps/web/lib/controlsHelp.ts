type Row = [string, string];
export const KEYS: [string, Row[]][] = [
  ["On foot", [
    ["W A S D", "Move"], ["Shift", "Sprint, up from a crouch too. In a scope: hold breath"], ["Space", "Jump, climb over, swim up"], ["C", "Crouch on or off, dive in water"], ["Z", "Lie down or get up"],
    ["Left click", "Shoot"], ["Right click", "Aim"], ["Wheel or Q", "Zoom a sniper scope, 2x to 8x"], ["R", "Reload"], ["1 / 2", "Switch weapon, put a grenade away"],
    ["E", "Pick up"], ["F", "Doors, vehicles, revive, recall tower button, call for help. Near a zombie: knife"], ["G", "Take a grenade, smoke, stone or flare gun. Press again for the next. Then hold left click to aim, let go to throw. Right click cancels"], ["H", "Use med kit"], ["V", "Head lamp on or off, in matches with a night"], ["I", "Bag, to drop things or share bullets"], ["M", "Map: drag to move it, wheel to zoom"], ["Tab", "Scores"], ["K", "Show or hide the list of keys"], ["L", "Team deathmatch: change weapons for your next life"], ["Esc", "Menu"],
  ]],
  ["In a vehicle", [["W / S", "Accelerate, brake and reverse"], ["A / D", "Steer"], ["Space", "Handbrake"], ["X", "Change seat"], ["V", "Headlights, in matches with a night"], ["F", "Get out"], ["B", "Refuel, standing next to it with a fuel can"]]],
];

/** The same in a word or two, for the corner of the screen. */
export const HINTS: Record<"foot" | "driver" | "rider" | "air" | "watching", Row[]> = {
  foot: [
    ["W A S D", "Move"], ["Shift", "Sprint"], ["Space", "Jump"], ["C", "Crouch"], ["Z", "Lie down"], ["R", "Reload"], ["1 / 2", "Switch gun"], ["Q", "Scope zoom"], ["E", "Pick up"],
    ["F", "Use, doors"], ["H", "Heal"], ["G", "Grenades"], ["I", "Open bag"], ["M", "Map"], ["Tab", "Scores"], ["Esc", "Menu"],
  ],
  driver: [["W / S", "Drive, brake"], ["A / D", "Steer"], ["Space", "Handbrake"], ["X", "Change seat"], ["F", "Get out"]],
  rider: [["X", "Change seat"], ["F", "Get out"], ["M", "Map"]],
  air: [["Space", "Jump, open parachute"], ["W A S D", "Steer"], ["M", "Map"]],
  watching: [["A / D", "Watch someone else"], ["M", "Map"], ["Tab", "Scores"], ["Esc", "Menu"]],
};

export const TOUCH: [string, Row[]][] = [
  ["On foot", [
    ["Left thumb", "Walk inside the ring, push past it to run"], ["Push up to RUN, let go", "Keep running, also gets you up from a crouch. Touch the stick, aim or shoot to stop"], ["Drag right side", "Look"],
    ["Bullet", "Shoot, drag to track"], ["Crosshair", "Aim on or off"], ["2x to 8x", "Zoom a sniper scope: slide or tap"], ["Jumping figure", "Jump, swim up"], ["Low figure", "Crouch on or off, dive in water"], ["Flat figure", "Lie down or get up"], ["Cartridges with arrows", "Reload"],
    ["Gun pictures", "Switch weapon"], ["Box right of the guns", "Take a grenade, smoke, stone or flare gun. Tap again for the next. Then hold the shoot button to aim, let go to throw"], ["Box left of the guns", "Use med kit"], ["Item card", "Pick up"], ["Wide button", "Doors, vehicles, revive. Near a zombie: knife"], ["Lamp", "Head lamp or headlights, when it gets dark"], ["Backpack", "Bag, to drop things or share bullets"], ["Small map", "Open map: drag to move it, pinch to zoom"], ["Change weapons", "Team deathmatch: after a death, or in the menu"],
  ]],
  ["In a vehicle", [["Left thumb", "Steer"], ["Pedals", "Accelerate, brake and reverse"], ["Seat", "Change seat"], ["Wide button", "Get out"]]],
];
