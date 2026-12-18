import { cityCallChance } from "./firstWeek";
import { politicsDay, sponsors, SUPPORT } from "./politics";
import type { Campaign } from "./campaign";
import { missionFor } from "../missions";
import { nextRequest } from "./region";
import { rollCandidate } from "./recruit";
import { recoveryDay } from "./recovery";
import { activityDay, incidentArea } from "./threat";
import { RECOGNITION_TRUST, WALK_IN_TRUST } from "./trust";
import { CALL_CHANCE, rollCall } from "./sightings";
import { MARKET_EASE, Traded } from "./scavenge";

export const DAY_MS = 86_400_000;
export const GRANT = 1_000_000;
export const GRANT_DAYS = 30;

export function dailySimulation(c: Campaign, day: number, communityDay: () => void) {
  if (c.homeCity && c.bases.length && c.trust >= WALK_IN_TRUST && day % 7 === 0 && c.rand() < (c.trust >= RECOGNITION_TRUST ? .6 : .35)) {
    const visitor = rollCandidate(c.ids.candidate++, c.bases[0].id, day, c.rand);
    c.candidates.push(visitor);
    c.news.push(`${visitor.name} heard about your work and wants to join. Check Recruitment.`);
  }
  if (c.homeCity && c.bases.length) {
    activityDay(c.threat, day, c.trust);
    c.recovery.forEach((r, area) => {
      if (!c.runs.some(run => run.area === area && run.ambush))
        recoveryDay(area, r, c.threat.areas[area].activity, c.supplies, c.news);
    });
    communityDay();
    if (c.sponsored) {
      politicsDay(c, day);
      activityDay(c.region.threat, day, c.region.trust);
      if (day === c.region.nextDay) {
        c.region.kind = nextRequest(c.region);
        c.news.push(c.town!.name + " · Regional request available");
      }
    }
  }
  const chance = c.homeCity ? cityCallChance(day, c.ids.call) : CALL_CHANCE;
  if (c.bases.length && c.rand() < chance) {
    const base = c.bases[Math.floor(c.rand() * (c.homeCity ? 1 : c.bases.length))];
    const call = rollCall(c.ids.call++, base.id, c.time + c.rand() * DAY_MS, c.rand);
    if (c.homeCity) {
      call.area = incidentArea(c.threat, call.id);
      call.kind = missionFor(c.threat.seed, call.id);
    }
    c.calls.push(call);
  }
  for (const k of Object.keys(c.market) as Traded[]) c.market[k] = 1 + (c.market[k] - 1) * MARKET_EASE;
  const sinceGrant = day - (c.recognitionDay ?? 0);
  if ((!c.homeCity || c.sponsored) && sinceGrant > 0 && sinceGrant % GRANT_DAYS === 0) {
    c.funds += GRANT;
    const partners = sponsors(c) * SUPPORT;
    if (partners) {
      c.funds += partners;
      c.news.push("Liberation partners · +$" + partners.toLocaleString("en-US"));
    }
    c.news.push(`${c.sponsored ? "Local government" : "The council"} sends $${(GRANT / 1e6).toFixed(1)}M`);
  }
}
