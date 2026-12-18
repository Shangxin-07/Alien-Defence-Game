import { expect, it } from "vitest";
import { Campaign } from "../src/campaign/campaign";
import { CITIES } from "../src/geoscape/cities";
import { destinationsFor, plans, Plan, shelterStory } from "../src/campaign/opening";
import { AREAS } from "../src/campaign/threat";
import { emptySupplies } from "../src/campaign/scavenge";
import { rollCall, HOUR_MS } from "../src/campaign/sightings";
import { decodeSave } from "../src/campaign/storage";
import { suggest, tips, tipOrder, Tip } from "../src/tactical/coach";
import { searchManual } from "../src/campaign/manual";

const quiet = { turn: 1, danger: false, bleeding: false, contact: false, empty: false, fallen: false, rescue: true };

it("adapts to non-linear play and prioritises a casualty or contact", () => {
  const seen = new Set<Tip>();
  expect(suggest(quiet,seen)).toBe("reports");
  seen.add("reports");
  seen.add("reserve");
  expect(suggest(quiet,seen)).toBe("facing");
  expect(suggest({...quiet,contact:true},seen)).toBe("contact");
  expect(suggest({...quiet,bleeding:true,contact:true},seen)).toBe("bleed");
  expect(suggest({...quiet,danger:true},seen)).toBe("danger");
  seen.add("facing");
  expect(suggest(quiet,seen)).toBe("move");
  expect(suggest(quiet,new Set(tipOrder))).toBe("hunt");
  for (const k of tipOrder) expect(searchManual(tips[k][0]).some(page => page.body === tips[k][3])).toBe(true);
});

function opening() {
  const c = new Campaign();
  c.startCity(CITIES[0]);
  c.recordPrologue({outcome:"fled",city:CITIES[0].name,recovered:[],survivors:1,turns:2});
  c.enlist([]);
  return c;
}

it("holds city operations until the free shelter is established, including across a reload", () => {
  const c = decodeSave(JSON.stringify(opening().save()));
  expect(shelterStory(c.prologue)).toContain("You escaped");
  expect(shelterStory({...c.prologue!,outcome:"wiped"})).toContain("volunteer");
  for (const p of Object.keys(plans) as Plan[]) expect(destinationsFor(c,p)).toEqual([]);
  expect(c.checkRun("search",[c.staff[0].id],1)).toMatch(/base/);
  const funds = c.funds;
  c.found(c.homeCity!,true);
  expect(c.funds).toBe(funds);
  for (const p of ["scout","recovery"] as const) expect(destinationsFor(c,p).map(x => x.id)).toEqual(AREAS.map((_,i) => i));
});

it("lists only stocked sites and visible calls without committing a team or revealing future reports", () => {
  const c = opening();
  c.found(c.homeCity!,true);
  const depleted = c.places[0];
  depleted.stock = emptySupplies();
  const sites = destinationsFor(c,"supplies");
  expect(sites.length).toBeGreaterThan(0);
  expect(sites.some(s => s.id === depleted.id)).toBe(false);
  c.calls.push(rollCall(111,1,c.time + HOUR_MS,()=>.4));
  expect(destinationsFor(c,"respond")).toEqual([]);
  const start = c.time;
  c.advanceDays(1,true);
  expect(c.time).toBe(start+HOUR_MS);
  expect(destinationsFor(c,"respond").map(x => x.id)).toEqual([111]);
  expect(c.runs).toHaveLength(0);
});
