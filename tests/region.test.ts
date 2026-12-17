import { expect, it } from "vitest";
import { Campaign, GRANT } from "../src/campaign/campaign";
import { decodeSave } from "../src/campaign/storage";
import { regionalTown, regionalHours, LOCAL_HOURS, RAPID_GRANT, REQUEST_DAYS } from "../src/campaign/region";
import { CITIES } from "../src/geoscape/cities";
import { blocAt, containing } from "../src/geoscape/blocs";

function city() {
  const c = new Campaign();
  c.random.state = 123;
  c.startCity(CITIES.find(city => city.name === "Perth")!);
  c.enlist([]);
  c.found(c.homeCity!, true);
  c.supplies.food = 500;
  c.rand = () => .99;
  return c;
}

function recognised() {
  const c = city();
  c.trust = 40;
  c.checkRecognition();
  c.recognitionPending = false;
  return c;
}

it("places a reachable relief site on land within each starting bloc", () => {
  for (const home of CITIES) {
    const town = regionalTown(home);
    expect(containing(town.lat, town.lon)?.id, home.name).toBe(blocAt(home.lat, home.lon)?.id);
    expect(regionalHours(home)).toBeGreaterThan(LOCAL_HOURS);
  }
});

it("opens the route after recognition, including in existing saves", () => {
  const c = city();
  expect(c.town).toBeUndefined();
  expect(() => c.sendExpedition(c.bases[0].id, [c.staff[0].id])).toThrow();
  const data = recognised().save();
  delete data.region;
  const restored = decodeSave(JSON.stringify(data));
  expect(restored.town).toEqual(regionalTown(c.homeCity!));
  expect(() => restored.found(restored.town!, true)).toThrow(/agreement/);
});

it("keeps an unsuccessful evacuation available for a retry tomorrow", () => {
  const c = recognised();
  const run = c.sendExpedition(c.bases[0].id, [c.staff[0].id]);
  c.advanceTo(run.arrive!);
  c.fleeAmbush();
  expect(c.region.agreement).toBe(false);
  expect(c.region.nextDay).toBe(c.day + 1);
  expect(c.expedition).toBeUndefined();
  c.advanceDays(1);
  expect(c.region.kind).toBe("evacuation");
  expect(c.checkExpedition(c.bases[0].id, [c.staff[0].id])).toBeFalsy();
});

it("saves the convoy, credits rescues separately, and supports a staffed regional base", () => {
  const original = recognised();
  const id = original.staff[0].id, hq = original.bases[0].id;
  const run = original.sendExpedition(hq, [id]);
  const c = decodeSave(JSON.stringify(original.save()));
  c.rand = () => .99;
  expect(c.checkExpedition(hq, [id])).toMatch(/already/);
  expect(() => c.transfer(id, hq)).toThrow(/deployed/);
  c.advanceTo(run.arrive!);
  expect(c.ambush?.call?.regional).toBe(true);
  expect(c.ambush?.area).toBeUndefined();
  expect(c.fightCity([id])).toEqual(c.town);
  const home = JSON.stringify(c.threat);
  const activity = c.region.threat.areas[0].activity;
  c.resolveAmbush({ outcome: "fled", rescued: 1, people: [{ id, health: 30 }] });
  expect(c.region.agreement).toBe(true);
  expect(c.region.threat.areas[0].activity).toBe(activity);
  expect(JSON.stringify(c.threat)).toBe(home);
  expect(c.funds).toBe(GRANT);
  c.funds = 0;
  expect(() => c.found(c.town!, true)).toThrow(/funds/);
  c.funds = GRANT;
  const branch = c.found(c.town!, true);
  expect(c.funds).toBe(GRANT - 600_000);
  expect(() => c.found(c.town!, true)).toThrow(/already/);
  expect(() => c.found(CITIES[1], true)).toThrow(/agreement/);
  c.transfer(id, branch.id);
  expect(c.canScavenge(c.staff.find(p => p.id === id)!)).toBe(false);
  const worker = c.hire("Nurse", branch.id);
  expect(worker.base).toBe(branch.id);
  const data = c.save();
  const copy = decodeSave(JSON.stringify(data));
  data.bases[1].lat += 1;
  expect(() => decodeSave(JSON.stringify(data))).toThrow(/regional/);
  copy.rand = () => .99;
  expect(copy.checkExpedition(branch.id, [worker.id])).toMatch(/Next/);
  copy.advanceDays(REQUEST_DAYS);
  expect(copy.checkExpedition(hq, [worker.id])).toBeTruthy();
  const next = copy.sendExpedition(branch.id, [worker.id]);
  expect(next.arrive! - copy.time).toBe(LOCAL_HOURS * 3600000);
  copy.advanceTo(next.arrive!);
  const funds = copy.funds;
  copy.resolveAmbush({ outcome: "killed", people: [{ id: worker.id, health: 30 }] });
  expect(copy.region.completed).toBe(2);
  expect(copy.funds).toBe(funds + RAPID_GRANT);
});
