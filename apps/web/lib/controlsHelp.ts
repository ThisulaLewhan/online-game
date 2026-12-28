type Row = [string, string];
export const KEYS: [string, Row[]][] = [
  ["On foot", [
    ["W A S D", "Move"], ["Shift", "Sprint, up from a crouch too. In a scope: hold breath"], ["Space", "Jump, climb over, swim up"], ["C", "Crouch on or off, dive in water"], ["Z", "Lie down or get up"],
    ["Left click", "Shoot"], ["Right click", "Aim"], ["Wheel or Q", "Zoom a sniper scope, 2x to 8x"], ["R", "Reload"], ["1 / 2", "Switch weapon"],
    ["E", "Pick up"], ["F", "Doors, vehicles, revive, call for help"], ["Hold G", "Frag grenade, let go to throw"], ["Hold T", "Smoke grenade, let go to throw"], ["H", "Use med kit"], ["N", "Flare gun, once you have found one"], ["V", "Head lamp on or off, on the extra large map"], ["I", "Bag, to drop things or share bullets"], ["M", "Map: drag to move it, wheel to zoom"], ["Tab", "Scores"], ["K", "Show or hide the list of keys"], ["L", "Team deathmatch: change weapons for your next life"], ["Esc", "Menu"],
  ]],
  ["In a vehicle", [["W / S", "Accelerate, brake and reverse"], ["A / D", "Steer"], ["Space", "Handbrake"], ["X", "Change seat"], ["V", "Headlights, on the extra large map"], ["F", "Get out"], ["B", "Refuel, standing next to it with a fuel can"]]],
];

/** The same in a word or two, for the corner of the screen. */
export const HINTS: Record<"foot" | "driver" | "rider", Row[]> = {
  foot: [
    ["W A S D", "Move"], ["Shift", "Sprint"], ["Space", "Jump"], ["C", "Crouch"], ["Z", "Lie down"], ["R", "Reload"], ["1 / 2", "Switch gun"], ["Q", "Scope zoom"], ["E", "Pick up"],
    ["F", "Use, doors"], ["H", "Heal"], ["G", "Frag, hold"], ["T", "Smoke, hold"], ["I", "Open bag"], ["M", "Map"], ["Tab", "Scores"], ["Esc", "Menu"], ["K", "Hide keys"],
  ],
  driver: [["W / S", "Drive, brake"], ["A / D", "Steer"], ["Space", "Handbrake"], ["X", "Change seat"], ["F", "Get out"], ["K", "Hide keys"]],
  rider: [["X", "Change seat"], ["F", "Get out"], ["M", "Map"], ["K", "Hide keys"]],
};

export const TOUCH: [string, Row[]][] = [
  ["On foot", [
    ["Left thumb", "Move, push up to sprint"], ["Push up to RUN, let go", "Keep running. Touch the stick, aim or shoot to stop"], ["Drag right side", "Look"],
    ["Bullet", "Shoot, drag to track"], ["Crosshair", "Aim on or off"], ["2x to 8x", "Zoom a sniper scope: slide or tap"], ["Jumping figure", "Jump, swim up"], ["Low figure", "Crouch on or off, dive in water"], ["Flat figure", "Lie down or get up"], ["Magazine", "Reload"],
    ["Weapon boxes", "Switch weapon"], ["Grenades", "Hold to aim, let go to throw"], ["Med box", "Use med kit"], ["Flare", "Flare gun, once you have found one"], ["Item card", "Pick up"], ["Wide button", "Doors, vehicles, revive"], ["Lamp", "Head lamp or headlights, when it gets dark"], ["Backpack", "Bag, to drop things or share bullets"], ["Small map", "Open map: drag to move it, pinch to zoom"], ["Change weapons", "Team deathmatch: after a death, or in the menu"],
  ]],
  ["In a vehicle", [["Left thumb", "Steer"], ["Pedals", "Accelerate, brake and reverse"], ["Seat", "Change seat"], ["Wide button", "Get out"]]],
];
