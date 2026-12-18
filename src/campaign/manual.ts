import { tipOrder, tips } from "../tactical/coach";
import { subjects, topics, Topic } from "./advisers";

interface Page { topic: Topic; title: string; body: string }
const pages: Page[] = [
  { topic: "building", title: "First shelter and operations",
    body: "After the prologue, establish your free base. Open Operations to select an activity. Choose a location on the paused city map, then check the team before sending anyone. To dig underground, convert your front building to an access point, then build a shaft and fit stairs." },
  { topic: "supplies", title: "First Week · Food, work and the radio",
    body: "Allow one food per person per day, including families and teams away. A short supermarket run can buy time for construction. In Staff & research, keep a fit builder home. Use +1 day in the shelter to advance work. Trips get riskier through the first week. Radio & vehicles changes to Sightings when a call arrives. Select the call to plan a response." },
  { topic: "community", title: "First Week · City recovery",
    body: "Return from scouting or a call to introduce patrols. City recovery also opens when a neighbourhood begins to recover or a week passes. Patrol to make contact. After three quiet days, spend three scrap to restore a service. Protect it if residents report danger." },
  ...tipOrder.map(key => ({ topic: key === "bleed" ? "medical" as const : "combat" as const, title: "First night · " + tips[key][0], body: tips[key][3] })),
  ...subjects.map(topic => ({ topic, title: topics[topic].title, body: topics[topic].help })),
  { topic: "combat", title: "Turning, time units and reaction fire",
    body: "Right-click to turn. Each 45° costs 1 TU. A straight step costs 4 TU and a diagonal 6, with extra costs for obstacles. Kneeling costs 4 and standing 8. Use the shot reserve before moving. Remaining TU and reactions decide who can interrupt enemy activity." },
  { topic: "combat", title: "Vision, night fighting and cover",
    body: "Watch your 90° field of view. You see 20 tiles in daylight, 14 at dawn or dusk and 9 at night. Street lights help. Aliens see 20 even in darkness. Keep friendly units out of firing lanes. Kneel close behind cover to reduce exposure." },
  { topic: "medical", title: "Bleeding and recovery",
    body: "Bleeding costs one health per turn until treated with a medikit. At base, fed patients recover daily. Medicine and a skilled nurse speed healing. People below half health cannot work." },
  { topic: "combat", title: "Last bus out · Civilian evacuation",
    body: "Move beside civilians and allow time for boarding. Get conscious rescuers onto turquoise pickup tiles by the end of turn eight. Extract team leaves immediately. Everyone aboard counts even if the team is lost." },
  { topic: "combat", title: "Investigations, infestations and command raids",
    body: "Arrive within eight hours on an investigation to collect reports. Infestations bring four aliens and can spread if left alone. On a raid, kill the crested leader for the option to extract the relay. Clear the whole site to help reopen services." },
  { topic: "community", title: "Trust and recruitment",
    body: "Each rescue, clearance and genuine response earns trust. A civilian killed by an alien costs one. Ignoring a reachable call costs two. Rescued people can volunteer. Below zero trust, relay shelter requests to recover. At 20 trust, applicants can approach you. At 40, government funding opens paid hiring." },
  { topic: "community", title: "Community service and donations",
    body: "In Local trust, open Community service. A worker can earn two trust for one day of service. Five food earns one trust or two medicine earns two. Set reserves before automating surplus donations. A new emergency can interrupt the work." },
  { topic: "building", title: "City recovery and repairs",
    body: "Win a fight or finish a quiet patrol to make contact. Keep activity low for three days, then spend three scrap to restore the service. The kitchen supplies food and the clinic supplies medicine. Services deliver every seven working days." },
  { topic: "intelligence", title: "Threat reports and scouting",
    body: "Search a neighbourhood to gather evidence even if no supplies turn up. Reports go stale after four days and become unknown after ten. Use fresh reports and recent trends together. Even the best estimate has uncertainty." },
  { topic: "diplomacy", title: "Government funding and regional expansion",
    body: "At 40 trust the city offers $1 million immediately and every 30 days. Use Regional operations to help the nearby town. Its agreement opens a second base for $600,000. Keep a team available for home calls." },
  { topic: "diplomacy", title: "Political map and liberation",
    body: "Survey countries to reveal conditions. For foreign missions, secure a regional agreement and maintain 20 home trust. Dispatch within three days of an invitation. Survey again to confirm liberation. At home you also need the regional base and an operating city service." },
  { topic: "community", title: "Relationships and shared memories",
    body: "Open Staff & research and expand Relationships under a survivor. Shared battles, trips, shifts on active projects and medical care bring people closer. Team lists show trusted partners. Departed survivors remain in their friends’ records." },
  { topic: "community", title: "Advisers, deputies and field notes",
    body: "Open Survivor advisers to choose a lead or leave selection on Automatic. Skills, experience, background, perks and assignments count. Deputies cover absences. Field notes keep instructions available if everyone is away." },
];

export function searchManual(query: string) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return pages.filter(page => {
    const text = [topics[page.topic].title, page.title, page.body].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  });
}
