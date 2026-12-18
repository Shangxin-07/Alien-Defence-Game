import type { Campaign } from "./campaign";

// Day is the number of midnights since the prologue. Calls are scheduled
// during the following 24 hours. Keep the second (evacuation) for week two.
export function cityCallChance(day: number, nextId: number) {
  if (day < 7) {
    if (nextId > 1) return 0;
    return day < 3 ? .04 : .08 * (day - 2);
  }
  return Math.min(.4, .32 + .01 * (day - 7));
}

export function streetPressure(day: number) {
  return Math.min(1, .4 + .1 * Math.max(0, day - 1));
}

// Introduce patrols after first-hand reconnaissance, or sooner if a
// neighbourhood starts recovering. Never consult hidden activity scores.
export function recoveryVisible(c: Campaign) {
  return !!c.homeCity && !!c.bases.length && (c.day >= 7 ||
    c.guide.completed.some(k => k === "scout" || k === "respond") ||
    c.recovery.some(r => r.calm || r.open || r.repaired || r.warning) ||
    c.runs.some(r => r.patrol));
}

export function deskOptions(c: Campaign) {
  const calls = c.openCalls.length;
  const established = c.day >= 2 || c.guide.completed.includes("supplies");
  return {
    calls,
    scout: established || !c.places.length || c.runs.some(r => r.search),
    staff: established || !c.builders(c.bases[0].id).length ||
      c.bases[0].layout.hasEntrance() || !!c.research.active || c.staff.some(p => p.perkOffer?.length),
    recovery: recoveryVisible(c),
  };
}
