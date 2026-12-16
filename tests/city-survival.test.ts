import { expect, it } from "vitest";
import { Campaign, WALK_IN_TRUST } from "../src/campaign/campaign";
import { CITIES } from "../src/geoscape/cities";
import { decodeSave } from "../src/campaign/storage";

function city() {
  const c = new Campaign();
  c.startCity(CITIES[0]);
  return c;
}

const reload = (c: Campaign) => decodeSave(JSON.stringify(c.save()));
const win = { outcome: "killed" as const, city: CITIES[0].name, turns: 4, recovered: [], survivors: 2, rescued: 3 };

it("starts hard, pays no city grant and trades scrap at half construction value", () => {
  const c = city();
  expect(c.supplies).toMatchObject({ food: 16, medicine: 2, ammo: 1 });
  c.found(CITIES[0], true);
  c.advanceDays(60);
  expect(c.funds).toBe(0);
  c.supplies.scrap = 3;
  expect(() => c.sellScrap(4)).toThrow();
  expect(() => c.sellScrap(-1)).toThrow();
  c.sellScrap(2);
  expect(c.supplies.scrap).toBe(1);
  expect(c.funds).toBe(10000);
});

it("keeps difficulty on reload without refreshing supplies", () => {
  const c = new Campaign();
  c.startCity(CITIES[0], "desperate");
  c.supplies.food = 2;
  const loaded = reload(c);
  expect(loaded.searchChance).toBe(.22);
  expect(loaded.supplies.food).toBe(2);
  expect(() => loaded.startCity(CITIES[0], "supported")).toThrow();
});

it("credits each rescued civilian once and waits for a decision before adding a mouth", () => {
  const c = city();
  const rolls = [.4, .7, .1];
  c.rand = () => rolls.shift() ?? .5;
  c.recordPrologue(win);
  expect(c.trust).toBe(4);
  expect(c.supplies.food).toBe(19);
  expect(c.funds).toBe(15000);
  expect(c.candidates).toHaveLength(1);
  const copy = reload(c);
  copy.recordPrologue(win);
  expect(copy.trust).toBe(4);
  expect(copy.localAid).toContain("1 volunteer");
  expect(copy.candidates).toHaveLength(1);
  const base = copy.found(CITIES[0], true);
  expect(copy.mouths).toBe(0);
  expect(copy.accept(copy.candidates[0].id).base).toBe(base.id);
  expect(copy.mouths).toBe(1);
  expect(copy.pledges).toHaveLength(0);
});

it("carries rescue progress through a save and rewards evacuees on withdrawal", () => {
  const c = city();
  c.rand = () => .95;
  c.recordPrologue(win);
  c.enlist([]);
  c.found(CITIES[0], true);
  const copy = reload(c);
  copy.rand = () => .9;
  const p = copy.staff[0];
  const run = copy.startRun("homes", [p.id], 1);
  run.ambush = true;
  copy.resolveAmbush({ outcome: "fled", rescued: 2, people: [{id:p.id, health:p.health}] });
  expect(copy.trust).toBe(6);
  expect(copy.candidates[0].rescued).toBe(true);
  expect(copy.rescuesSinceVolunteer).toBe(0);
});

it("retires recruiter assignments and gates weekly approaches behind trust", () => {
  const c = city();
  c.enlist([]);
  c.found(CITIES[0], true);
  const id = c.staff[0].id;
  c.allocate(id, ["recruit"], "lock");
  expect(c.staff[0].locked).toBeFalsy();
  expect(() => c.startRecruiting([id], 1)).toThrow(/Rescue/);
  c.rand = () => .25;
  c.trust = WALK_IN_TRUST - 1;
  c.advanceDays(7);
  expect(c.candidates).toHaveLength(0);
  c.trust++;
  c.advanceDays(7);
  expect(c.candidates).toHaveLength(1);
  expect(c.candidates[0].wants).not.toBe("none");
});

it("allows a starving injured solo survivor to recover only until fit to scavenge", () => {
  const c = city();
  c.enlist([]);
  c.found(CITIES[0], true);
  const p = c.staff[0];
  p.health = Math.ceil(p.stats.health / 2) - 1;
  c.supplies.food = c.supplies.medicine = 0;
  c.advanceDays(1);
  expect(c.canScavenge(p)).toBe(true);
  expect(c.supplies.food).toBe(0);
  c.advanceDays(1);
  expect(p.hunger).toBe(1);
});
