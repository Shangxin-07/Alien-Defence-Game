import { expect, it } from "vitest";
import { Campaign } from "../src/campaign/campaign";
import { decodeSave } from "../src/campaign/storage";
import { newRecovery, recoveryDay, SERVICES } from "../src/campaign/recovery";
import { CITIES } from "../src/geoscape/cities";

function city() {
  const c = new Campaign();
  c.random.state = 111;
  c.startCity(CITIES[0]);
  c.enlist([]);
  c.found(CITIES[0], true);
  c.rand = () => .99;
  c.supplies.food = 500;
  c.supplies.scrap = 18;
  return c;
}

it("requires contact, sustained calm and affordable repairs even with perfect goodwill", () => {
  const c = city();
  c.trust = 100;
  c.threat.areas[2].activity = 0;
  c.advanceDays(3);
  expect(c.recovery[2].calm).toBe(0);
  c.startPatrol(2, [c.staff[0].id]);
  expect(() => c.startPatrol(2, [c.staff[0].id])).toThrow(/Already/);
  const copy = decodeSave(JSON.stringify(c.save()));
  copy.rand = () => .99;
  copy.advanceDays(2);
  expect(copy.recovery[2].calm).toBe(2);
  expect(copy.runs).toHaveLength(0);
  expect(copy.threat.areas[2].reports.some(r => r.source === "Patrol")).toBe(true);
  expect(() => copy.restoreService(2)).toThrow();
  copy.threat.areas[2].activity = 80;
  copy.advanceDays(1);
  expect(copy.recovery[2].calm).toBe(0);
  copy.threat.areas[2].activity = 0;
  copy.advanceDays(3);
  copy.supplies.scrap = 2;
  expect(() => copy.restoreService(2)).toThrow();
  copy.supplies.scrap = 4;
  copy.restoreService(2);
  expect(copy.openServices).toBe(1);
  expect(() => copy.restoreService(2)).toThrow();
  expect(copy.supplies.scrap).toBe(1);
});

it("credits evacuation without granting clearance, then lets a later victory establish contact", () => {
  const c = city();
  const id = c.staff[0].id;
  c.threat.areas[1].activity = 65;
  c.startPatrol(1, [id]);
  c.rand = () => 0;
  c.advanceDays(1);
  const before = c.threat.areas[1].activity;
  c.resolveAmbush({ outcome: "fled", rescued: 3, people: [{ id, health: 30 }] });
  expect(c.trust).toBeGreaterThan(0);
  expect(c.threat.areas[1].activity).toBeGreaterThan(before);
  expect(c.recovery[1].contacted).toBe(false);
  c.startPatrol(1, [id]).ambush = true;
  c.resolveAmbush({ outcome: "captured", people: [{ id, health: 30 }] });
  expect(c.recovery[1].contacted).toBe(true);
  expect(c.recovery[1].open).toBe(false);
});

it("warns before suspension, preserves work through reload and resumes without another repair", () => {
  const c = city();
  const r = c.recovery[2];
  r.contacted = true;
  const tick = (activity: number) => recoveryDay(2, r, activity, c.supplies, c.news);
  [35,35,35].forEach(tick);
  c.restoreService(2);
  [40,40,40,40,40,40,55].forEach(tick);
  expect(r).toMatchObject({ warning: true, open: true, worked: 6 });
  tick(60);
  expect(r.open).toBe(false);
  [10,10,10].forEach(tick);
  expect(r.open).toBe(true);
  const copy = decodeSave(JSON.stringify(c.save()));
  const medicine = copy.supplies.medicine;
  copy.rand = () => .99;
  copy.threat.areas[2].activity = 0;
  copy.advanceDays(2);
  expect(copy.supplies.medicine).toBe(medicine + 2);
  expect(copy.recovery[2]).toMatchObject({ worked: 1, deliveries: 1 });
  expect(copy.supplies.scrap).toBe(15);
});

it("keeps older saves playable and rejects invalid delivery counters", () => {
  const save = city().save();
  delete save.recovery;
  expect(decodeSave(JSON.stringify(save)).recovery).toEqual(newRecovery());
  save.recovery = newRecovery();
  save.recovery[0].worked = 7;
  expect(() => decodeSave(JSON.stringify(save))).toThrow();
});

it("lets every district contribute independently while the campaign stays local", () => {
  const c = city();
  SERVICES.forEach((s, i) => {
    const r = c.recovery[i];
    r.contacted = true;
    const tick = () => recoveryDay(i, r, 10, c.supplies, c.news);
    for (let d = 0; d < 3; d++) tick();
    c.restoreService(i);
    const before = c.supplies[s.supply];
    for (let d = 0; d < 7; d++) tick();
    expect(c.supplies[s.supply]).toBe(before + s.quantity);
  });
  expect(c.openServices).toBe(6);
  expect(c.homeCity?.name).toBe(CITIES[0].name);
  expect(c.bases).toHaveLength(1);
});
