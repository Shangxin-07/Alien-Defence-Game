import type { Campaign } from "./campaign";
import { isEmpty } from "./scavenge";

export const stages = ["kit","build","supplies","return","report"] as const;
export type Stage = typeof stages[number];
export interface Tour {
  active: boolean;
  skipped: Stage[];
  haul?: string;
}

export function loadTour(data?: Tour): Tour {
  return {
    active: data?.active === true,
    skipped: stages.filter(k => Array.isArray(data?.skipped) && data.skipped.includes(k)),
    haul: typeof data?.haul === "string" ? data.haul : undefined,
  };
}

// Read real milestones, including actions taken outside the walkthrough.
// A skip never earns credit on the First Week checklist.
export function shelterStage(c: Campaign): Stage | undefined {
  const g = c.guide, home = c.bases[0];
  if (!home || !c.homeCity || g.paused || !g.tour.active || c.ambush || c.recognitionPending || c.openCalls.length) return;
  const pending = (k:Stage) => !g.tour.skipped.includes(k);
  const out = c.runs.some(r => r.place !== undefined);
  const supplied = g.completed.includes("supplies");
  if (out && !supplied && pending("return")) return "return";
  if (!g.completed.includes("kit") && pending("kit")) return "kit";
  if (!home.layout.hasEntrance() && pending("build")) return "build";
  if (!out && !supplied && pending("supplies")) return "supplies";
  return "report";
}

export function foodSite(c: Campaign) {
  return c.places.filter(p => !isEmpty(p)).sort((a,b) => b.stock.food - a.stock.food)[0];
}

export function shiftReport(c: Campaign) {
  const base = c.bases[0];
  const access = [...base.layout.items.values()].find(it => it.type === "accessPoint");
  const work = !access ? "The front building is still untouched." : !access.workLeft ? "The access point is ready." :
    !c.builders(base.id).length ? "Access work needs a fit builder at home." : "The access point is under construction.";
  const food = c.supplies.food + " food in stores for " + c.mouths + (c.mouths === 1 ? " person." : " people.");
  const haul = c.guide.tour.haul;
  return (haul ? haul + ". " : "") + food + " " + work;
}
