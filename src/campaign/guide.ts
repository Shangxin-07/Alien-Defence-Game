import { loadTour, Tour } from "./shelter";
import { opening, Opening } from "../tactical/opening";
import type { Campaign } from "./campaign";
import type { Topic } from "./advisers";
import { fitToWork } from "./staff";

export const destinations = {
  Build: "construction", Armoury: "Armoury", Staff: "Staff & research", Scavenge: "Scavenging",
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
  else if ((!c.homeCity || c.day >= 2 || c.guide.completed.includes("build")) && !c.research.active && c.researchRate() && c.projects().some(p => !p.blocker)) list.push({
    key: "project", topic: "research", to: "Staff", text: "Researchers are waiting for a project. Pick one or switch them to construction.",
  });
  if (available.some(p => p.perkOffer?.length)) list.push({
    key: "perk", topic: "building", to: "Staff", text: "Someone has a new perk to choose. Check the offers under People.",
  });
  return list;
}

export const lessons = {
  kit: { title: "Take stock", topic: "equipment", to: "Armoury",
    text: "Everyone eats one food a day, even away from home. Check the shelves and each person’s actual kit in Armoury. Give the first team a gun, matching ammunition and a medikit if we have one." },
  supplies: { title: "Empty cupboards", topic: "supplies", to: "Scavenge",
    text: "Pick a stocked site on the map. Try the supermarket for food or the health centre for medicine. Send a small team for one day, then advance time. Check what they bring back before sending anyone else." },
  build: { title: "Making a home", topic: "building", to: "Build",
    text: "Select Access point and click our front building on the surface. The conversion is free. Keep a fit builder home and use +1 day to move work along. Once it’s finished we can dig a shaft and fit stairs." },
  research: { title: "What we know", topic: "research", to: "Staff",
    text: "Give a fit survivor the research job and choose an available project. Look for progress per day. If you’re on your own, switch back to construction when you need to dig." },
  scout: { title: "Learn the streets", topic: "intelligence", to: "Scavenge",
    text: "Choose a neighbourhood and send one or two scouts for a day. Even if they find no new sites, check Threat reports on their return. Estimates go stale. City recovery lets us patrol and restore services." },
  respond: { title: "Someone needs us", topic: "combat", to: "Sightings",
    text: "Read the objective and compare travel time with the eight-hour window. Dispatch a team and advance time to see what they find. Bring people home if you can. Showing up matters even if we lose." },
  trust: { title: "Word gets around", topic: "community", to: "Trust",
    text: "Open Local trust and read the latest reports. Rescued neighbours may share supplies or offer to join us. Check Recruitment for volunteers and count the extra mouths. At 40 trust the government offers support." },
  plan: { title: "Tomorrow", topic: "supplies", to: "Scavenge",
    text: "Choose what to work on next. This opens the planning screen. You still decide who goes and when." },
} satisfies Record<string, Advice & { title: string }>;
export type Lesson = keyof typeof lessons;
export const order = Object.keys(lessons) as Lesson[];
export interface Guide {
  opening: Opening;
  tour: Tour;
  completed: Lesson[];
  paused: boolean;
  muted: boolean;
  dismissed: string[];
  day: number;
}
export function loadGuide(data?: Guide): Guide {
  return {
    opening: opening(data?.opening),
    tour: loadTour(data?.tour),
    completed: order.filter(k => Array.isArray(data?.completed) && data.completed.includes(k)),
    paused: data?.paused === true, muted: data?.muted === true,
    dismissed: Array.isArray(data?.dismissed) ? data.dismissed.filter(k => typeof k === "string").slice(-50) : [],
    day: data?.day ?? -1,
  };
}
export function complete(c: Campaign, step: Lesson) {
  if (!c.guide.completed.includes(step)) {
    c.guide.completed.push(step);
    c.guide.completed.sort((a,b) => order.indexOf(a) - order.indexOf(b));
  }
}
export function syncGuide(c: Campaign) {
  if (c.guide.day !== c.day) {
    c.guide.day = c.day;
    c.guide.dismissed = [];
  }
  if (c.research.done.length || (c.research.active && c.researchRate())) complete(c,"research");
  if (c.bases[0]?.layout.hasEntrance()) complete(c,"build");
}

export function underway(c: Campaign, key: Lesson) {
  return c.runs.some(r => key === "respond" ? !!r.call : key === "scout" ? !!r.search :
    key === "supplies" && r.place !== undefined);
}

export function nextLesson(c: Campaign) {
  if (!c.bases.length || c.guide.paused) return;
  const pending = (key: Lesson) => !c.guide.completed.includes(key);
  if (pending("respond") && c.openCalls.length) return "respond";
  return order.find(k => pending(k) && (k !== "trust" || !pending("respond")) &&
    (k !== "plan" || c.guide.completed.length === order.length - 1));
}

export function shelterReport(c: Campaign) {
  const start = c.prologue?.survivors;
  const first = start === undefined ? "" : start ? start + " made it through the first night. " :
    "A volunteer kept the shelter going. ";
  return first + "Today we have " + c.staff.length + " on the team, " + c.foodDays +
    " full day" + (c.foodDays === 1 ? "" : "s") + " of food, " + c.supplies.medicine +
    " medicine and " + c.trust + " local trust. " +
    (c.foodDays < 3 ? "Let’s get food before we take on anything else." :
      c.openCalls.length ? "There’s a call on the radio." : "We have a little time to work on the shelter.");
}

export function lessonAdvice(c: Campaign, key: Lesson) {
  const lesson = lessons[key];
  if (underway(c,key)) return { ...lesson, title: "Team out · advance time", text: "The team is out. Advance time from the city or use +1 day at the shelter. The clock stops if they run into trouble." };
  if (key === "respond" && !c.openCalls.length) return { ...lesson, title: "Keep the radio on", text:
    "Keep building and bringing in food. Use Radio & vehicles to wait up to one day at a time. Check rations between waits. The clock stops when someone calls." };
  if (key === "supplies" && !c.places.length) return { ...lesson, text:
    "We’ve stripped the known sites. Scout a neighbourhood first, then send a team to a new site." };
  if (key === "kit") return { ...lesson, text: c.foodDays + " full days of food · " + c.supplies.medicine + " medicine. " + lesson.text };
  return lesson;
}

export function priority(c: Campaign, list = warnings(c)) {
  if (!c.guide.muted) return list.find(w => !c.guide.dismissed.includes(w.key));
}
