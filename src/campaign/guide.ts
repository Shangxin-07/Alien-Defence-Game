import type { Campaign } from "./campaign";
import type { Topic } from "./advisers";
import { fitToWork } from "./staff";

export const destinations = {
  Armoury: "Armoury", Staff: "Staff & research", Scavenge: "Scavenging",
  Sightings: "Sightings", Recruit: "Recruitment", Trust: "Local trust", Threat: "Threat reports",
};
export type Destination = keyof typeof destinations;
export interface Advice {
  topic: Topic;
  text: string;
  to: Destination;
  call?: number;
}
interface Warning extends Advice { key: string }

export function warnings(c: Campaign): Warning[] {
  if (!c.bases.length) return [];
  const list: Warning[] = [];
  for (const call of c.openCalls) list.push({
    key: "call-" + call.id, topic: "combat", to: "Sightings", call: call.id,
    text: call.place + (call.kind === "evacuation" ? " · Get civilians aboard and reach the bus before it leaves." : " · Check travel time before the trail goes cold."),
  });
  if (c.foodDays < 3) list.push({
    key: c.foodDays ? "food" : "hunger", topic: "supplies", to: "Scavenge",
    text: (c.foodDays ? c.foodDays + " full day" + (c.foodDays === 1 ? "" : "s") + " of food left." : "We can’t feed everyone for a full day.") +
      (c.sponsored ? " Check government supplies." : " Check food stocks at nearby sites."),
  });
  const wounded = c.staff.filter(p => !p.away && p.health < p.stats.health);
  if (wounded.length && !c.supplies.medicine) list.push({
    key: "medicine", topic: "medical", to: "Scavenge",
    text: "No medicine left for the wounded. Look for a site with medical supplies.",
  });
  const available = c.staff.filter(p => !p.away && fitToWork(p));
  const unarmed = available.find(p => c.kitWarnings(p).some(w => /No gun|No ammo/.test(w)));
  if (unarmed) list.push({key: "kit", topic: "equipment", to: "Armoury",
    text: unarmed.name + " needs a weapon or ammunition. Check their kit before dispatch."});
  const offer = c.candidates.find(p => p.until === c.day);
  if (offer) list.push({key: "offer-" + offer.id, topic: "community", to: "Recruit",
    text: offer.name + " is only waiting until the end of today. Check our food before deciding."});
  if (c.staff.length && c.research.active && !c.researchRate()) list.push({
    key: "stalled", topic: "research", to: "Staff", text: "Research has stopped. Assign a fit researcher or wait for the team to return.",
  });
  else if (!c.research.active && c.researchRate() && c.projects().some(p => !p.blocker)) list.push({
    key: "project", topic: "research", to: "Staff", text: "Researchers are waiting for a project. Pick one or switch them to construction.",
  });
  if (available.some(p => p.perkOffer?.length)) list.push({
    key: "perk", topic: "building", to: "Staff", text: "Someone has a new perk to choose. Check the offers under People.",
  });
  return list;
}

export const lessons = {
  kit: { title: "Check the team", topic: "equipment", to: "Armoury",
    text: "Open Armoury and compare requests with actual equipment. Check weapons, clips and medikits before anyone heads out." },
  research: { title: "Start research", topic: "research", to: "Staff",
    text: "Pick an available project and assign a fit survivor to research. Check for progress per day. Keep someone on construction if you can." },
  supplies: { title: "Bring in supplies", topic: "supplies", to: "Scavenge",
    text: "Select a stocked site, choose a team and send a short supply run. Leave someone behind to answer calls. Advance time to bring the team home." },
  scout: { title: "Scout a neighbourhood", topic: "intelligence", to: "Scavenge",
    text: "Choose a neighbourhood on the map, then send one or two scouts. Check Threat reports when they return." },
  respond: { title: "Answer a call", topic: "combat", to: "Sightings",
    text: "With no calls, use Wait in Sightings or close it and advance the city clock. Compare the objective and travel times, then dispatch a team. Keep TU for a shot when moving." },
  trust: { title: "Check local support", topic: "community", to: "Trust",
    text: "Open Local trust to review reports. Check Community service for ways to earn trust between calls. At 40 trust the government offers support." },
} satisfies Record<string, Advice & { title: string }>;
export type Lesson = keyof typeof lessons;
export const order = Object.keys(lessons) as Lesson[];
export interface Guide {
  completed: Lesson[];
  paused: boolean;
  muted: boolean;
  dismissed: string[];
  day: number;
}
export function loadGuide(data?: Guide): Guide {
  return {
    completed: order.filter(k => Array.isArray(data?.completed) && data.completed.includes(k)),
    paused: data?.paused === true, muted: data?.muted === true,
    dismissed: Array.isArray(data?.dismissed) ? data.dismissed.filter(k => typeof k === "string").slice(-50) : [],
    day: data?.day ?? -1,
  };
}
export function complete(c: Campaign, step: Lesson) {
  if (!c.guide.completed.includes(step)) c.guide.completed.push(step);
}
export function syncGuide(c: Campaign) {
  if (c.guide.day !== c.day) {
    c.guide.day = c.day;
    c.guide.dismissed = [];
  }
  if (c.research.done.length || (c.research.active && c.researchRate())) complete(c,"research");
  const people = [...c.staff, ...c.gone];
  if (c.runs.some(r => r.place !== undefined) || people.some(p => p.record?.found)) complete(c,"supplies");
  if (c.runs.some(r => r.search) || people.some(p => p.record?.placesFound)) complete(c,"scout");
  if (people.some(p => p.record?.calls)) complete(c,"respond");
}
export function nextLesson(c: Campaign) {
  if (!c.bases.length || c.guide.paused) return;
  return order.find(k => !c.guide.completed.includes(k));
}
export function priority(c: Campaign, list = warnings(c)) {
  if (!c.guide.muted) return list.find(w => !c.guide.dismissed.includes(w.key));
}
