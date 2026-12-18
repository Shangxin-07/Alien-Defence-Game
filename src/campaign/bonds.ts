import type { Campaign } from "./campaign";
import type { Topic } from "./advisers";

export interface Bond {
  firstNight: boolean;
  fights: number;
  runs: number;
  shifts: number;
  care: number;
  since: number;
}
export type Bonds = Record<string, Bond>;
const key = (a: number, b: number) => a < b ? a + "/" + b : b + "/" + a;
export const strength = (b: Bond) => (b.firstNight ? 3 : 0) + 3*b.fights + 2*b.runs + b.shifts + 2*b.care;
export function closeness(b: Bond) {
  const score = strength(b);
  return score >= 18 ? "Close friends" : score >= 9 ? "Friends" : score >= 4 ? "Trusted partners" : "Acquaintances";
}

// One shared history per pair. No random draws or changes to fighting stats.
export function share(c: Campaign, ids: number[], event: Exclude<keyof Bond, "since">) {
  const group = [...new Set(ids)];
  for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
    const b = c.bonds[key(group[i],group[j])] ??= {
      firstNight: false, fights: 0, runs: 0, shifts: 0, care: 0, since: c.day,
    };
    if (event === "firstNight") b.firstNight = true;
    else b[event]++;
  }
}

export function sharedShifts(c: Campaign) {
  for (const base of c.bases) {
    if (base.layout.stats().building) share(c,c.builders(base.id).map(p => p.id),"shifts");
    if (c.research.active) share(c,c.staff.filter(p => p.base === base.id && c.researchBy(p) > 0).map(p => p.id),"shifts");
  }
}

export function connections(c: Campaign, id: number, people = [...c.staff,...c.gone]) {
  return people.flatMap(person => {
    const bond = c.bonds[key(id,person.id)];
    return bond ? [{ person, bond }] : [];
  }).sort((a,b) => strength(b.bond) - strength(a.bond) || a.person.id-b.person.id);
}

export function history(b: Bond) {
  const count = (n: number, unit: string) => n ? n + " " + unit + (n === 1 ? "" : "s") : "";
  return [b.firstNight && "First night", count(b.fights,"battle"),count(b.runs,"trip"),
    count(b.shifts,"shift"),count(b.care,"treatment")].filter(Boolean).join(" · ");
}

export function farewell(c: Campaign, speaker: number, lost: {id: number; name: string}) {
  const b = c.bonds[key(speaker,lost.id)];
  if (b?.firstNight) return "We were there together the first night. I’ll keep " + lost.name + "’s notes up to date.";
  if (b && strength(b) >= 9) return "I never thought I’d be sitting in " + lost.name + "’s chair. Give me a minute.";
  return "I found " + lost.name + "’s notes. I’ll take it from here.";
}

export function memory(c: Campaign, id: number, topic: Topic) {
  for (const {person:p, bond:b} of connections(c,id)) {
    if ("died" in p && p.died && (topic === "combat" || topic === "community") && strength(b) >= 4) return "I still catch myself listening for " + p.name + " on the radio.";
    if ("died" in p) continue;
    if (topic === "medical" && b.care) return p.name + " and I have spent enough time in the infirmary to know what those supplies mean.";
    if (topic === "combat" && (b.fights || b.firstNight)) return b.firstNight ?
      p.name + " and I made it through that first night together. We still check each other’s blind spots." :
      "I’ve been under fire with " + p.name + ". I know who I want watching my back.";
    if ((topic === "scouting" || topic === "supplies") && b.runs) return "Ask " + p.name + " about our first trip out. We counted every last tin.";
    if ((topic === "building" || topic === "research") && b.shifts >= 4) return "After all those shifts with " + p.name + ", we barely need to talk to get things done.";
  }
  return "";
}

export function loadBonds(c: Campaign, data?: Bonds): Bonds {
  const ids = new Set([...c.staff, ...c.gone].map(p => p.id).filter(id => id > 0));
  const result: Bonds = {};
  for (const [k,b] of Object.entries(data ?? {})) {
    const [a,d] = k.split("/").map(Number);
    if (!ids.has(a) || !ids.has(d) || a >= d || k !== key(a,d) || !b || typeof b.firstNight !== "boolean") continue;
    if (![b.since,b.shifts,b.fights,b.care,b.runs].every(n => Number.isSafeInteger(n) && n >= 0) || b.since > c.day) continue;
    result[k] = b;
  }
  return result;
}
