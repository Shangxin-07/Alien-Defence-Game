import { alive, Battle, BattleEvent, conscious, Unit, usesHeat } from "./battle";
import type { Opening } from "./opening";

export const topics = ["bleed","danger","contact","loss","panic","reload","heat","lost","reflex","injury"] as const;
export type Topic = typeof topics[number];
export interface Alert {
  key: Topic;
  line: string;
  action: string;
  select?: Unit;
}

// Capture short-lived events before the camera consumes the animation queue.
// Use only squad knowledge for targets and last sightings.
export function incidents(b: Battle, events: BattleEvent[], panicsBefore: number): Alert[] {
  if (b.outcome || b.side !== "human") return [];
  const found: Alert[] = [];
  const team = b.humans.filter(conscious);
  const hurt = b.humans.filter(u => alive(u) && u.wounds > 0).sort((a,b) => a.health/a.wounds - b.health/b.wounds)[0];
  const medic = team.filter(u => u.tools.some(t => t.tool.kind === "medkit" && t.uses > 0));
  if (hurt) {
    const carrier = medic.find(u => !b.previewHeal(u.id,hurt).reason) ?? medic.find(u => u.tu > 0) ?? medic[0];
    found.push({key:"bleed", line:hurt.name + " is losing " + hurt.wounds + " HP each turn.",
      action:carrier ? "Select " + carrier.name + ". Get beside the patient, choose Medikit and select them. You can treat yourself too."
        : "We have no usable medikit. Consider withdrawing before the next turn.", select:carrier});
  }
  if (b.rescue?.people.some(c => c.threatened && c.status !== "dead" && c.status !== "safe" && c.status !== "guided"))
    found.push({key:"danger",line:"Someone’s trapped next to an alien.",
      action:"Cycle the rescue counter for their report. Reach them or stop the alien before you end this turn."});
  const contact = b.aliens.some(a => conscious(a) && b.isSeen(a));
  if (contact) found.push({key:"contact",line:"There! Check who’s in the line of fire.",
    action:"Select a shooter. In movement mode, select the alien to check the shot and odds. Select again to fire, or press Esc to cancel."});
  const fallen = b.humans.find(u => !alive(u));
  if (fallen) found.push({key:"loss",line:"We’ve lost " + fallen.name + ".",
    action:"Check the team’s morale (MOR). Cover the survivors and consider withdrawing if we can’t hold."});
  if (b.tally.panics > panicsBefore) found.push({key:"panic",line:"Someone froze under fire.",
    action:"Panic costs a turn. Check the portraits for someone with TU left and cover the gap."});
  const empty = team.find(u => u.weapon && !usesHeat(u) && !u.ammo);
  if (empty) found.push({key:"reload",line:empty.name + " is out of rounds.",
    action:empty.clips ? "Choose Reload when you have enough TU. It uses one spare clip." : "No spare clips. Switch to another survivor or use a stun baton if equipped.",select:empty});
  const hot = team.find(u => usesHeat(u) && u.overheated);
  if (hot) found.push({key:"heat",line:hot.name + " needs time to cool the weapon.",
    action:"Switch shooters. Energy weapons cool each turn and come back online automatically."});
  if (!contact && b.aliens.some(a => b.lastSeen.has(a.id) && conscious(a)))
    found.push({key:"lost",line:"We’ve lost sight of it.",
      action:"Intel shows its last sighting. Right-click to face the approach. Keep TU for a shot."});
  if (events.some(e => e.kind === "shot" && e.reflex)) found.push({key:"reflex",line:"That was reflex fire.",
    action:"Moving in sight of an enemy can draw a shot. Leave TU for a Snap shot and a turn so we can react too."});
  const hit = team.find(u => !u.wounds && events.some(e => e.kind === "damage" && e.unit === u.id && !e.stun && e.amount > 0));
  if (hit) found.push({key:"injury",line:hit.name + " took a hit. No bleeding.",
    action:medic.length ? "Get behind cover. A medikit can restore lost HP." : "Get behind cover and have another survivor watch the approach."});
  return found;
}

export function firstAlert(o: Opening, alerts: Alert[]) {
  if (o.mode === "independent") return;
  return alerts.find(a => !o.encounters.includes(a.key));
}
