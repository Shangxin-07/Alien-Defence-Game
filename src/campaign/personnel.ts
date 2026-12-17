import type { Campaign } from "./campaign";
import type { Person } from "./staff";
import { BROKEN_PENALTY, HIRE_COST, HIRE_ROLES, KEPT_BONUS, rollCandidate } from "./recruit";
import { Run, emptySupplies } from "./scavenge";
import { HOUR_MS } from "./sightings";

export function transfer(c: Campaign, personId: number, baseId: number): void {
  const p = c.staff.find((x) => x.id === personId);
  if (!p || !c.bases.some((b) => b.id === baseId)) throw new Error("No such person or base");
  if (p.away) throw new Error("Cannot transfer a deployed worker");
  if (p.base === baseId) return;
  if (c.homeCity && c.town) {
    const destination = c.bases.find(b => b.id === baseId)!;
    const run: Run = {
      id: c.ids.run++, site: "sighting", team: [p.id], daysLeft: 1, loot: emptySupplies(),
      transferTo: destination.id, where: destination.name,
      arrive: c.time + c.regionalETA(c.bases[0].id) * HOUR_MS,
    };
    p.away = run.id;
    c.runs.push(run);
  } else p.base = baseId;
  for (const b of c.bases) b.layout.setCrew(c.builders(b.id));
}

export function keepPromises(c: Campaign, day: number) {
  for (const pl of [...c.pledges]) {
    const p = c.staff.find(p => p.id === pl.person);
    if (!p) {
      c.pledges.splice(c.pledges.indexOf(pl), 1);
      continue;
    }
    let kept = false;
    if (pl.wants === "medicine" && c.supplies.medicine >= pl.amount) {
      c.supplies.medicine -= pl.amount;
      kept = true;
    } else if (pl.wants === "revenge") kept = c.kills > (pl.kills ?? 0);
    else if (pl.wants === "bed") {
      const beds = c.bases.find(b => b.id === p.base)?.layout.stats().capacity.crew ?? 0;
      // Staff order gives each resident a distinct bed, including those out on missions.
      kept = c.staff.filter(person => person.base === p.base).indexOf(p) < beds;
    }
    if (kept) {
      p.loyalty = Math.min(100, (p.loyalty ?? 100) + KEPT_BONUS);
      c.rec(p).kept++;
      c.news.push(`Promise kept to ${p.name}`);
    } else if (day > pl.due) {
      p.loyalty = Math.max(0, (p.loyalty ?? 100) - BROKEN_PENALTY);
      c.rec(p).broken++;
      c.news.push(`Promise broken: ${p.name} was told ${pl.wants === "medicine" ? "there'd be medicine" : pl.wants === "bed" ? "there'd be a bed" : "they'd get their revenge"}`);
    } else continue;
    c.pledges.splice(c.pledges.indexOf(pl), 1);
  }
}

export function hire(c: Campaign, role: string, baseId = c.bases[0]?.id): Person {
  if (!c.sponsored || !c.bases.length) throw new Error("Government backing required");
  if (!c.bases.some(b => b.id === baseId)) throw new Error("Unknown base");
  if (!HIRE_ROLES.includes(role)) throw new Error("Unknown trade");
  if (c.funds < HIRE_COST) throw new Error("Not enough funds");
  const candidate = rollCandidate(c.ids.candidate++, baseId, c.day, c.rand, role);
  c.candidates.push({ ...candidate, wants: "none", amount: 0, hired: true });
  c.funds -= HIRE_COST;
  return c.accept(candidate.id);
}
