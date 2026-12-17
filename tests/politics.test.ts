import { expect, it } from "vitest";
import { Campaign, GRANT } from "../src/campaign/campaign";
import { decodeSave } from "../src/campaign/storage";
import { COUNTRIES, Country, countryAt, homeCountry } from "../src/geoscape/countries";
import { CITIES } from "../src/geoscape/cities";
import { BLOCS } from "../src/geoscape/blocs";
import { scout, sendAid, negotiate, sendNational, entryBlock, invited, stale, sponsors, SUPPORT } from "../src/campaign/politics";

const city = CITIES.find(x => x.name === "Perth")!;
const home = homeCountry(city);
const foreign = COUNTRIES.find(x => x.name === "Japan")!;
function ready() {
  const c = new Campaign();
  c.startCity(city);
  c.enlist([]);
  c.found(city,true);
  c.rand = () => .99;
  c.supplies.food = 1000;
  return c;
}
function backed() {
  const c = ready();
  c.trust = 40;
  c.checkRecognition();
  c.recognitionPending = false;
  c.region.agreement = true;
  c.region.attempts = c.region.completed = 1;
  return c;
}
function assess(c: Campaign, land: Country, level: number) {
  scout(c,land);
  c.advanceDays(1);
  const r = c.politics.records[land.id];
  r.control = r.seen = level;
  return r;
}
function dispatch(c: Campaign, land = foreign) {
  const run = sendNational(c,land,c.bases[0].id,[c.staff[0].id]);
  c.advanceTo(run.arrive!);
  expect(c.fightCity(run.team)).toEqual(land.site);
  expect(c.ambush?.area).toBeUndefined();
}
function clear(c: Campaign) {
  c.resolveAmbush({ outcome:"killed", people:[{id:c.staff[0].id,health:30}] });
}
it("maps every jurisdiction and starting city, including small states and islands", () => {
  expect(COUNTRIES.length).toBeGreaterThan(200);
  expect(new Set(COUNTRIES.map(x => x.id)).size).toBe(COUNTRIES.length);
  for (const land of COUNTRIES) {
    expect(countryAt(land.site)?.id,land.name).toBe(land.id);
    expect(BLOCS.some(b => b.id === land.bloc)).toBe(true);
  }
  for (const start of CITIES) expect(homeCountry(start)).toBeDefined();
  expect(home.name).toBe("Australia");
  expect(countryAt({lat:-42.88,lon:147.3})).toBe(home);
  expect(countryAt({lat:0,lon:-30})).toBeUndefined();
});
it("keeps pre-recognition and older campaigns grey and saves a pending survey", () => {
  const c = ready();
  expect(() => scout(c,home)).toThrow();
  const old = backed().save();
  delete old.politics;
  const copy = decodeSave(JSON.stringify(old));
  expect(copy.politics.records).toEqual({});
  scout(copy,home);
  expect(() => scout(copy,foreign)).toThrow();
  const next = decodeSave(JSON.stringify(copy.save()));
  next.advanceDays(1);
  expect(next.politics.records[home.id].seen).toBe(2);
  expect(next.politics.records[foreign.id]).toBeUndefined();
});
it("requires evidence, regional results, reputation and a valid invitation, even after a reload", () => {
  const c = backed();
  expect(() => negotiate(c,foreign)).toThrow();
  assess(c,foreign,2);
  c.region.agreement = false;
  expect(() => negotiate(c,foreign)).toThrow(/regional/);
  c.region.agreement = true;
  c.trust = -1;
  expect(() => negotiate(c,foreign)).toThrow(/trust/);
  c.trust = 40;
  negotiate(c,foreign);
  c.advanceDays(3);
  expect(invited(c,foreign)).toBe(false);
  negotiate(c,foreign);
  const run = sendNational(c,foreign,c.bases[0].id,[c.staff[0].id]);
  const copy = decodeSave(JSON.stringify(c.save()));
  copy.rand = () => .99;
  copy.advanceTo(run.arrive!);
  expect(copy.ambush?.area).toBeUndefined();
  expect(copy.fightCity(run.team)).toEqual(foreign.site);
  copy.fleeAmbush();
  expect(copy.trust).toBe(40);
  expect(copy.politics.records[foreign.id].seen).toBe(1);
  expect(invited(copy,foreign)).toBe(false);
});
it("retains a stale assessment until fresh evidence arrives", () => {
  const c = backed();
  const r = assess(c,foreign,3);
  c.advanceDays(20);
  expect(stale(r,c.day)).toBe(true);
  expect(r.control).toBe(2);
  expect(r.seen).toBe(3);
  expect(entryBlock(c,foreign)).toMatch(/stale/);
  scout(c,foreign);
  c.advanceDays(1);
  expect(r.seen).toBe(2);
});
it("earns a partner through a rescue, raid, stronghold, last lead and handover", () => {
  const c = backed();
  const r = assess(c,foreign,1);
  negotiate(c,foreign);
  dispatch(c);
  c.resolveAmbush({outcome:"fled",rescued:3,people:[{id:c.staff[0].id,health:30}]});
  expect(r.seen).toBe(2);
  expect(invited(c,foreign)).toBe(true);
  expect(c.trust).toBe(40);
  expect(c.region.trust).toBe(0);
  dispatch(c);
  c.resolveAmbush({outcome:"fled",commanderDown:true,people:[{id:c.staff[0].id,health:30}]});
  expect(r.seen).toBe(3);
  dispatch(c); clear(c);
  expect(r.seen).toBe(4);
  dispatch(c); clear(c);
  expect(r.seen).toBe(4);
  expect(sponsors(c)).toBe(0);
  scout(c,foreign);
  c.advanceDays(1);
  expect(r.seen).toBe(5);
  expect(sponsors(c)).toBe(1);
  expect(() => scout(c,foreign)).toThrow();
  const before = c.funds;
  c.advanceDays(c.nextGrant);
  expect(c.funds-before).toBe(GRANT+SUPPORT);
  expect(sponsors(decodeSave(JSON.stringify(c.save())))).toBe(1);
});
it("does not pay for independent liberation or bypass home recovery", () => {
  const c = backed();
  assess(c,foreign,5);
  expect(sponsors(c)).toBe(0);
  expect(() => negotiate(c,foreign)).toThrow();
  const r = assess(c,home,4);
  dispatch(c,home); clear(c);
  scout(c,home); c.advanceDays(1);
  expect(r.seen).toBe(4);
  expect(entryBlock(c,home)).toMatch(/regional base/);
  c.found(c.town!,true);
  expect(entryBlock(c,home)).toMatch(/service/);
  Object.assign(c.recovery[0],{contacted:true,repaired:true,open:true,calm:3});
  c.threat.areas[0].activity = 0;
  scout(c,home); c.advanceDays(1);
  expect(r.seen).toBe(5);
  expect(sponsors(c)).toBe(0);
});

it("suspends foreign entry after civilian losses and allows aid without a deployment", () => {
  const c = backed();
  const r = assess(c,foreign,1);
  negotiate(c,foreign);
  dispatch(c);
  c.resolveAmbush({outcome:"fled",rescued:1,civilianDeaths:6,people:[{id:c.staff[0].id,health:30}]});
  expect(r.trust).toBe(-4);
  expect(entryBlock(c,foreign)).toMatch(/suspended/);
  expect(() => sendNational(c,foreign,c.bases[0].id,[c.staff[0].id])).toThrow();
  const food = c.supplies.food;
  sendAid(c,foreign);
  expect(c.supplies.food).toBe(food-5);
  expect(() => sendAid(c,foreign)).toThrow();
  c.advanceDays(1);
  sendAid(c,foreign);
  expect(r.trust).toBe(0);
  expect(invited(c,foreign)).toBe(true);
});
it("rejects invalid political saves and recognises a fully verified planet", () => {
  const c = backed();
  const r = assess(c,foreign,4);
  for (const x of COUNTRIES) c.politics.records[x.id] = {...r,control:5,seen:5};
  c.politics.records[foreign.id] = {...r,cleared:true,victories:1};
  scout(c,foreign);
  c.advanceDays(1);
  expect(c.news.join(" ")).toContain("Earth liberated");
  const data = c.save();
  data.politics!.records[foreign.id].seen = 6;
  expect(() => decodeSave(JSON.stringify(data))).toThrow(/country/);
});
