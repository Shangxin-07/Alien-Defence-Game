import { mulberry32 } from "./tactical/random";

export const DEPARTURE = 8;
export const CROWD = 12;
export const MISSIONS = {
  sighting: { name: "Sighting", objective: "Follow the trail and clear any aliens you find." },
  evacuation: { name: "Last bus out", objective: `Overwhelming force · About ${CROWD} civilians. Guide them to the turquoise pickup. Return within three tiles by the end of turn ${DEPARTURE}. No kills required.` },
  investigation: { name: "Investigation", objective: "Trace a lone scout. Even a cold trail provides intelligence on this area and the next neighbourhood." },
  infestation: { name: "Infestation", objective: "Clear a dug-in pack of four. Victory sharply reduces activity here. Leaving the pack unchecked increases it." },
  raid: { name: "Command raid", objective: "Disable the leader with the crest. Withdraw with the relay to disrupt local activity, or clear the whole squad for full salvage." },
};
export type MissionKind = keyof typeof MISSIONS;
export const briefFor = (call: { kind?: MissionKind }) => MISSIONS[call.kind ?? "sighting"];
export const fixedSite = (call: { kind?: MissionKind }) => call.kind === "evacuation" || call.kind === "infestation";

/** Ease in with a sighting and a rescue, then shuffle a bag without consuming campaign rolls. */
export function missionFor(seed: number, id: number): MissionKind {
  if (id === 1) return "sighting";
  if (id === 2) return "evacuation";
  const bag: MissionKind[] = ["investigation", "sighting", "raid", "infestation", "evacuation", "sighting"];
  const rand = mulberry32(seed + Math.floor((id - 3) / bag.length));
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag[(id - 3) % bag.length];
}
