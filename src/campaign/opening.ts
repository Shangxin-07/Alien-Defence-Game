import type { Campaign, PrologueRecord } from "./campaign";
import { AREAS, areaOf } from "./threat";
import { describeSupplies, isEmpty } from "./scavenge";
import { briefFor } from "../missions";

export function shelterStory(p: PrologueRecord | null) {
  switch (p?.outcome) {
    case "killed": return "You stopped the hunter. More could be coming. Your people need somewhere safe to organise the resistance.";
    case "captured": return "You brought one back alive. Get everyone off the streets and find somewhere secure to study what you captured.";
    case "wiped": return "Nobody from the first group made it home. A local volunteer is picking up the pieces. The resistance needs a safe place to start again.";
    case "fled": return "You escaped. You know they’re here. You need somewhere safe to organise and fight back.";
    default: return "You know they’re here. Before you can fight back, your people need somewhere safe to gather.";
  }
}
export const plans = {
  supplies: ["Scavenge", "Select a site to review supplies, choose a team and set the duration."],
  scout: ["Scout", "Select a neighbourhood. Scouts can gather evidence even if they find no supplies."],
  respond: ["Answer a call", "Select a report to compare travel times and choose responders."],
  recovery: ["City recovery", "Select a neighbourhood to check patrols, repairs and local services."],
};
export type Plan = keyof typeof plans;
export interface Choice { area: number; id: number; label: string; detail: string }
export function destinationsFor(c: Campaign, plan: Plan): Choice[] {
  if (!c.bases.length) return [];
  if (plan === "respond") return c.openCalls.map(call => ({
    area: areaOf(call), id: call.id, label: briefFor(call).name, detail: call.place,
  }));
  if (plan === "supplies") return c.places.filter(p => !isEmpty(p)).map(p => ({
    area: areaOf(p), id: p.id, label: p.name, detail: describeSupplies(p.stock) + " · " + c.assessment(areaOf(p)).label,
  }));
  return AREAS.map((_,i) => ({
    area: i, id: i, label: plan === "scout" ? "Scout area" : "Check service", detail: c.assessment(i).label,
  }));
}
