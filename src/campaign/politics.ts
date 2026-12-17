import type { Campaign, AmbushResult } from "./campaign";
import { byCountry, COUNTRIES, Country, homeCountry } from "../geoscape/countries";
import { distanceKm } from "../geoscape/geo";
import { hashText } from "../tactical/random";
import { MISSIONS, MissionKind } from "../missions";
import { dispatch } from "./dispatch";
import { resolveMission } from "./missionResolution";
import { missionTrust, signed, WALK_IN_TRUST } from "./trust";
import type { Run } from "./scavenge";

export const STATES = [
  ["Unknown", "#8A929C", "?"],
  ["Occupied", "#CF4545", "×"],
  ["Contested", "#F28B32", "!"],
  ["Resisting", "#E8CE4D", "▲"],
  ["Secured", "#46AA70", "◆"],
  ["Liberated", "#458BE4", "★"],
] as const;
export const STALE = 10;
export const SUPPORT = 50000;
export interface CountryRecord {
  control: number;
  seen: number;
  day: number;
  evidence: string;
  trust: number;
  invitation: number;
  aidDay?: number;
  victories: number;
  cleared: boolean;
  credited: boolean;
}
export interface Politics {
  records: Record<string, CountryRecord>;
  survey?: { id: string; due: number };
  serial: number;
}
export const newPolitics = (): Politics => ({ records: {}, serial: 0 });
export const stale = (r: CountryRecord, day: number) => r.seen !== 5 && day - r.day >= STALE;
export const operation = (r: CountryRecord): MissionKind =>
  r.seen === 1 ? "evacuation" : r.seen === 2 ? "raid" : r.seen === 3 ? "infestation" : "investigation";
export const nationalRun = (c: Campaign) => c.runs.find(r => r.call?.country);
export const domestic = (c: Campaign, land: Country) => homeCountry(c.homeCity!) === land;
export const sponsors = (c: Campaign) => Object.entries(c.politics.records)
  .filter(([id,r]) => r.credited && !domestic(c, byCountry.get(id)!)).length;

export function surveyBlock(c: Campaign, land: Country) {
  if (!c.town) return "Government backing required";
  if (c.politics.survey) return "Survey under way";
  if (nationalRun(c)?.call?.country === land.id) return "Await the field report";
  if (c.politics.records[land.id]?.seen === 5) return "Liberation confirmed";
  return "";
}

export function scout(c: Campaign, land: Country) {
  const reason = surveyBlock(c, land);
  if (reason) throw Error(reason);
  c.politics.survey = { id: land.id, due: c.day + 1 };
}

function report(r: CountryRecord, day: number, evidence: string) {
  r.day = day;
  r.seen = r.control;
  r.evidence = evidence;
}

export function sendAid(c: Campaign, land: Country) {
  const r = c.politics.records[land.id];
  if (!c.town || !r || r.trust >= 0 || domestic(c,land) || r.aidDay === c.day || r.seen === 5)
    throw Error("Relief unavailable");
  if (c.supplies.food < 5) throw Error("Requires five food");
  c.supplies.food -= 5;
  r.trust = Math.min(0, r.trust + 2);
  r.aidDay = c.day;
  c.news.push(land.name + " · Relief delivered through local partners · Trust " + r.trust);
}

export function verificationBlock(c: Campaign, land: Country) {
  if (!domestic(c, land)) return c.politics.records[land.id].trust < 0 ? "Restore partner trust with relief before handover." : "";
  if (!c.bases[1]) return "Establish the regional base to sustain national coverage.";
  if (!c.openServices) return "Reopen a home city service for civilian handover.";
  return "";
}

export function politicsDay(c: Campaign, day: number) {
  const p = c.politics;
  const survey = p.survey;
  // Local setbacks remain invisible until new evidence arrives.
  for (const [id,r] of Object.entries(p.records)) {
    if (!r.cleared && r.control > 1 && r.control < 5 && stale(r, day) &&
        day - r.day === 20 && nationalRun(c)?.call?.country !== id) r.control--;
  }
  if (survey && day >= survey.due) {
    const land = byCountry.get(survey.id)!;
    const roll = hashText(c.threat.seed + "/" + land.id) % 12;
    const initial = domestic(c, land) ? 2 : roll === 11 ? 5 : 1 + Math.floor(roll / 3);
    const r = p.records[land.id] ??= {
      control: initial, seen: 0, day, trust: 0, evidence: "", invitation: 0,
      victories: 0, cleared: false, credited: false,
    };
    if (r.cleared && !verificationBlock(c, land)) {
      r.control = 5;
      r.credited = true;
    }
    report(r, day, r.credited ? "Local command confirms handover and functioning services" :
      r.control === 5 ? "Local forces independently confirmed clearance" :
      r.cleared ? verificationBlock(c, land) : "Civilian testimony corroborated by local observers");
    delete p.survey;
    c.news.push(land.name + " · " + STATES[r.seen][0] + " · " + r.evidence);
    if (COUNTRIES.every(x => p.records[x.id]?.seen === 5)) c.news.push("Earth liberated · All countries verified");
  }
}

export function entryBlock(c: Campaign, land: Country) {
  if (!c.town) return "Government backing required";
  const r = c.politics.records[land.id];
  if (!r) return "Scout from outside the border to establish need.";
  if (r.seen === 5) return "Local forces hold the country.";
  if (r.cleared) return verificationBlock(c, land) || "Survey again for independent confirmation.";
  if (stale(r, c.day)) return "Refresh stale intelligence before deploying.";
  if (c.politics.survey?.id === land.id) return "Survey under way";
  if (!domestic(c, land)) {
    if (r.trust < 0) return "Entry suspended. Deliver relief through local partners to restore trust.";
    if (c.trust < WALK_IN_TRUST) return "Restore home trust to " + WALK_IN_TRUST + " for foreign entry.";
    if (!c.region.agreement) return "Prove your team in the regional evacuation first.";
  }
  return "";
}

export function invited(c: Campaign, land: Country) {
  const r = c.politics.records[land.id];
  return domestic(c, land) || !!r && r.trust >= 0 && c.trust >= WALK_IN_TRUST && (r.victories > 0 || r.invitation > c.day);
}

export function negotiate(c: Campaign, land: Country) {
  const reason = entryBlock(c, land);
  if (reason || invited(c, land)) throw Error(reason || "Already authorised");
  c.politics.records[land.id].invitation = c.day + 3;
}

export function travelTime(c: Campaign, land: Country, base: number) {
  const km = distanceKm(c.bases.find(b => b.id === base)!, land.site);
  return Math.ceil(2 + km / 450);
}
export function checkNational(c: Campaign, land: Country, base: number, team: number[]) {
  const reason = entryBlock(c, land);
  if (reason) return reason;
  if (!invited(c, land)) return "Request a limited invitation.";
  if (nationalRun(c)) return "One joint operation at a time";
  if (!c.bases.some(b => b.id === base)) return "Select a base";
  return c.checkRun("sighting", team, 1, undefined, base);
}

export function sendNational(c: Campaign, land: Country, base: number, team: number[]) {
  const reason = checkNational(c, land, base, team);
  if (reason) throw Error(reason);
  const r = c.politics.records[land.id];
  const run = dispatch(c, {
    country: land.id, id: -(++c.politics.serial), base, kind: operation(r), at: c.time, heard: true,
    km: Math.round(distanceKm(c.bases.find(b => b.id === base)!, land.site)),
    caller: land.name + " liaison", place: "in " + land.name,
  }, team, undefined, travelTime(c, land, base));
  r.invitation = 0;
  return run;
}

export function nationalResult(c: Campaign, run: Run, result?: AmbushResult) {
  const id = run.call?.country;
  if (!id) return;
  const r = c.politics.records[id];
  const kind = operation(r);
  const { success, rescued } = resolveMission(kind, result);
  const delta = result ? missionTrust(result, true).delta : 0;
  r.trust += delta;
  if (success) {
    r.victories++;
    if (r.control === 4) r.cleared = true;
    else r.control++;
  } else if (kind !== "evacuation") r.control = Math.max(1, r.control - 1);
  const outcome = kind === "evacuation" ? rescued + " evacuated" : success ? "Objective achieved" : "Objective lost";
  report(r, c.day, MISSIONS[kind].name + " · " + outcome + " · Trust " + signed(delta));
  c.news.push(byCountry.get(id)!.name + " · " + r.evidence + " · " + STATES[r.seen][0]);
}

export function validatePolitics(c: Campaign) {
  const { records, survey, serial } = c.politics;
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (!valid(serial) || !records || Array.isArray(records) || typeof records !== "object" ||
      (!c.town && (serial || survey || Object.keys(records).length)) ||
      (survey && (!byCountry.has(survey.id) || survey.due !== c.day + 1))) throw Error("Invalid political map");
  for (const [id,r] of Object.entries(records)) {
    if (!byCountry.has(id) || ![r.control, r.seen].every(n => valid(n) && n >= 1 && n <= 5) ||
        (r.aidDay !== undefined && (!valid(r.aidDay) || r.aidDay > c.day)) ||
        !valid(r.day) || r.day > c.day || !valid(r.invitation) || !valid(r.victories) ||
        typeof r.evidence !== "string" || !Number.isSafeInteger(r.trust) ||
        typeof r.credited !== "boolean" || typeof r.cleared !== "boolean" ||
        (r.credited && (!r.cleared || !r.victories || r.seen !== 5)) ||
        (r.cleared && r.control < 4) || (r.control === 5) !== (r.seen === 5)) throw Error("Invalid country report");
  }
  if (c.runs.filter(r => r.call?.country).length > 1 || c.calls.some(x => x.country)) throw Error("Invalid national dispatch");
  const run = nationalRun(c);
  if (run?.call) {
    const r = records[run.call.country!];
    if (!r || survey?.id === run.call.country || !byCountry.has(run.call.country!) || r.seen === 5 || r.cleared || run.call.regional ||
        run.site !== "sighting" || run.area !== undefined || !Number.isFinite(run.arrive) ||
        !serial || run.call.id !== -serial || run.call.kind !== operation(r) || (run.arrived && !run.ambush))
      throw Error("Invalid national deployment");
  }
}
