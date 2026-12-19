export const tips = {
  reports: ["Find a civilian", "Paramedic", "#evacSite",
    "Select Evacuated to cycle reports and the turquoise pickup. A marker in darkness is a search area. Helping civilians is optional. Keep your team alive."],
  facing: ["Look before moving", "Police officer", "[data-mode=face]",
    "Right-click a tile or choose Turn and select it. The gold arc shows your facing. Each 45° costs 1 TU. You can only see ahead, up to 9 tiles in darkness. The hunter can see 20."],
  reserve: ["Keep a shot ready", "Army reservist", "#reserveMode",
    "Choose Snap under Save TU for. Each survivor has a separate time unit budget. Walking and turning will protect the shot. Tick +4 for a turn as well. Other actions can spend the reserve."],
  move: ["Move alongside", "Security guard", "#combatGrid",
    "Select a survivor, then a lit reachable tile. Hover for a route or tap twice on touch. Steps cost 4 TU, diagonals 6. Doors and rubble cost extra. Move whoever blocks the door first. Grid shows tile edges."],
  rescue: ["Help them home", "Paramedic", "#evacSite",
    "Move next to an amber diamond to help automatically. Turquoise means they’re heading to pickup each round. Killing or capturing the hunter saves everyone still alive. Withdrawal only saves those already evacuated."],
  danger: ["Civilian in danger", "Paramedic", "#evacSite",
    "Select Evacuated to find the threatened civilian. Get beside them or stop the nearby alien before ending this turn. Every civilian killed costs local trust."],
  cover: ["Protect the team", "Security guard", "#kneel",
    "Use the portraits to position everyone. Face likely approaches and kneel behind cover for 4 TU. Standing costs 8. Shots can break cover and hit friends. The star marks your leader."],
  end: ["Hand over the turn", "Army reservist", "#endTurn",
    "End turn gives the hunter a move. Unspent TU let you fire on reflex if you see it and react quickly enough. Leave room to turn. Everyone gets fresh TU next round."],
  contact: ["Contact", "Army reservist", "[data-mode=snap]",
    "Select a shooter. Click the alien to prepare a shot, check the line and odds, then click again to fire. Snap is quick, Aimed costs more and Auto fires three rounds. Or choose Stun beside it with a baton."],
  bleed: ["Stop the bleeding", "Paramedic", "[data-mode=heal]",
    "Select someone carrying a medikit. Move beside the wounded survivor, choose Medikit and select the patient. You can treat yourself too. Bleeding costs health each turn."],
  reload: ["Check ammunition", "Police officer", "#reload",
    "Reload spends TU and needs a spare clip. The first number is rounds loaded, the second is capacity. With no spare, switch survivors or use a baton at close range."],
  loss: ["Someone is down", "Paramedic", "#nextUnit",
    "Choose another conscious survivor. HP is health. MOR is morale. Losing friends hurts morale and panic can cost a turn. You can still withdraw and build a resistance with whoever gets out."],
  panic: ["Panic", "Police officer", "#nextUnit",
    "A panicked survivor loses this turn’s TU. Check the roster and cover them. Low morale makes panic more likely."],
  injury: ["Taking a hit", "Paramedic", "#unitStats",
    "HP shows remaining health. Move wounded survivors behind cover. A medikit can restore health. Bleeding costs HP every turn."],
  lost: ["Lost contact", "Security guard", "[data-mode=face]",
    "The last sighting marker is old information. Turn to check blind spots and cover the approach before advancing."],
  reflex: ["Reflex fire", "Army reservist", "#reserveMode",
    "Either side can fire during the other side’s turn. Sight, reactions and the fraction of TU left matter. Keep enough TU to turn and fire Snap."],
  heat: ["Overheated weapon", "Army reservist", "#nextUnit",
    "Energy weapons build heat instead of using clips. After a shutdown, wait for automatic cooling and use another shooter."],
  hunt: ["Search together", "Police officer", "#nextUnit",
    "Use Next unit to cycle survivors. Cover each other and watch the last sighting marker. The hunter can sense you through walls within 12 tiles. Gunfire reveals your position and the hunter heals slowly."],
  view: ["Read the battlefield", "Security guard", "#intel",
    "Intel shows sight and movement budgets. Colours indicate half TU or more, under half, or low. Reflex shows the minimum shot cost before turning. Route preview sets the delay before a path appears."],
  camera: ["Move the camera", "Army reservist", "",
    "Drag or use WASD to pan. Right-drag or Q/E rotates. Scroll, pinch or use +/− to zoom. Use ▲/▼ to inspect floors and take stairs or lifts to change level. C cycles action camera modes. Esc skips a camera sequence."],
  stats: ["Know your team", "Police officer", "#unitStats",
    "Accuracy affects shots, Reactions helps you fire first, Bravery helps resist panic, Melee helps with the baton and Armour absorbs damage. The star marks the leader. Losing them shakes the squad."],
  controls: ["Choose an action", "Army reservist", "#actions",
    "Choose a portrait to centre on a survivor. Select a weapon action and point at the target to preview costs and odds. Esc returns to movement. Sound toggles battlefield audio. The combat log records what happened."],
  retreat: ["Get out alive", "Police officer", "#abandon",
    "Press Run for it twice to leave with survivors. You give up the alien and its equipment. After the report, continue to establish a shelter or retry. Rescue earns trust and may bring help."],
} as const;
export type Tip = keyof typeof tips;
export const tipOrder = Object.keys(tips) as Tip[];
export interface Situation {
  danger: boolean; bleeding: boolean; contact: boolean; empty: boolean; fallen: boolean;
  turn: number; rescue: boolean;
}
export function suggest(s: Situation, seen: Set<Tip>): Tip {
  if (s.bleeding && !seen.has("bleed")) return "bleed";
  if (s.danger && !seen.has("danger")) return "danger";
  if (s.empty && !seen.has("reload")) return "reload";
  if (s.contact && !seen.has("contact")) return "contact";
  if (s.fallen && !seen.has("loss")) return "loss";
  const steps: Tip[] = ["reports","facing","reserve","move","rescue","cover","end"];
  return steps.find(k => !seen.has(k) && (s.rescue || (k !== "reports" && k !== "rescue")) &&
    (s.turn === 1 || !["cover","end"].includes(k))) ?? "hunt";
}
