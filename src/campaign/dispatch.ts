import { dutyClash, dutyOf } from "./allocation";
import { MAX_RUN_DAYS, MAX_TEAM, Run, SiteId, emptySupplies, placeless } from "./scavenge";
import { AREAS, areaOf } from "./threat";
import type { Campaign } from "./campaign";
import { Call, HOUR_MS, Travel, travelHours, tripFuel } from "./sightings";

/** Commit a checked response before deciding which other calls are now unreachable. */
export function dispatch(c: Campaign, call: Call, team: number[], by?: Travel, hours?: number) {
  const run = c.startRun("sighting", team, 1, undefined, call.regional || call.country ? call.base : undefined);
  run.call = call;
  if (!call.country && !call.regional && c.homeCity) run.area = areaOf(call);
  for (const id of run.team) c.rec(c.staff.find(p => p.id === id)!).calls++;
  run.where = call.regional ? c.town!.name + " relief convoy" : call.place;
  run.by = by;
  run.arrive = c.time + (hours ?? (by ? travelHours(call.km, by) : c.regionalETA(call.base))) * HOUR_MS;
  if (by === "car") {
    const car = c.freeCar!;
    car.away = run.id;
    run.vehicle = car.id;
    c.supplies.fuel -= tripFuel(call.km);
  }
  for (const other of c.openCalls) if (other.reachable && !c.canReach(other)) other.triaged = true;
  return run;
}

export function checkRun(c: Campaign, where: number | SiteId, team: number[], days: number, area?: number, base?: number): string | null {
  if (where === "community") {
    if (area === undefined || !c.communityReady(area)) return "Choose a safe neighbourhood";
    if (c.project) return "Community work underway";
    if (c.day < c.community.nextProject) return "Next project in " + (c.community.nextProject - c.day) + "d";
    if (team.length !== 1 || days !== 1) return "Choose one worker for one day";
  }
  if (!c.bases.length) return "You need a base to go out from";
  if (c.homeCity && where === "streets") return "Rescue civilians to find volunteers";
  if (!placeless(where) && !c.findPlace(where)) return "Nobody knows a place like that any more";
  if (!team.length) return "Pick who goes";
  if (new Set(team).size !== team.length) return "Choose each person only once";
  if (team.length > MAX_TEAM) return `No more than ${MAX_TEAM} on a run`;
  if (!Number.isInteger(days) || days < 1 || days > MAX_RUN_DAYS) return `Runs last 1 to ${MAX_RUN_DAYS} days`;
  for (const id of team) {
    const p = c.staff.find((x) => x.id === id);
    if (!p || !c.canScavenge(p, base)) return `${p?.name ?? "Someone"} can't go`;
    const clash = dutyClash(p, dutyOf(c.findPlace(where)?.kind ?? (where as SiteId)));
    if (clash?.locked) return clash.text;
  }
  return null;
}

export function startRun(c: Campaign, where: number | SiteId, team: number[], days: number, area?: number, base?: number): Run {
  const reason = c.checkRun(where, team, days, area, base);
  if (reason) throw new Error(reason);
  // Everyone takes what they asked for before they go.
  c.quartermaster();
  const place = placeless(where) ? undefined : c.findPlace(where)!;
  const site = place?.kind ?? (where as SiteId);
  const run: Run = { id: c.ids.run++, site, team: [...team], daysLeft: days, loot: emptySupplies() };
  if (place) {
    run.place = place.id;
    run.where = place.name;
  }
  if (site === "community" && area !== undefined) {
    run.area = area;
    run.where = AREAS[area] + " · Community service";
  }
  if (place && c.homeCity) run.area = areaOf(place);
  for (const id of run.team) c.staff.find(p => p.id === id)!.away = run.id;
  c.runs.push(run);
  for (const base of c.bases) base.layout.setCrew(c.builders(base.id));
  return run;
}
