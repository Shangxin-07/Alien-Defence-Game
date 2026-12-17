import { expect, it } from "vitest";
import { Campaign, GRANT, CROP_DAYS } from "../src/campaign/campaign";
import { BaseLayout } from "../src/base/layout";
import { RoomId } from "../src/base/rooms";
import { decodeSave } from "../src/campaign/storage";
import { CITIES } from "../src/geoscape/cities";
import { rollCall } from "../src/campaign/sightings";

function city() {
  const c = new Campaign();
  c.random.state = 123;
  c.startCity(CITIES[0]);
  c.enlist([]);
  c.found(CITIES[0], true);
  c.rand = () => .99;
  c.supplies.food = 200;
  c.supplies.medicine = 12;
  Object.assign(c.recovery[0], { contacted: true, calm: 3 });
  c.threat.areas[0].activity = 0;
  return c;
}

function reload(c: Campaign) {
  const copy = decodeSave(JSON.stringify(c.save()));
  copy.rand = () => .99;
  return copy;
}

it("can rebuild trust from below zero to recognition without combat, donations or repaired services", () => {
  const c = city();
  c.trust = -2;
  for (let i = 0; i < 21; i++) {
    c.threat.areas[0].activity = 0;
    c.startRun("community", [c.staff[0].id], 1, 0);
    c.advanceDays(3, true);
  }
  expect(c.trust).toBe(40);
  expect(c.recognitionPending).toBe(true);
  expect(c.funds).toBe(GRANT);
  expect(c.openServices).toBe(0);
  expect(c.kills).toBe(0);
});

it("takes a worker away for one day, persists and enforces the citywide cooldown", () => {
  const c = city();
  const team = [c.staff[0].id];
  expect(() => c.startRun("community", team, 1, 1)).toThrow();
  c.startRun("community", team, 1, 0);
  const copy = reload(c);
  expect(copy.canScavenge(copy.staff[0])).toBe(false);
  expect(copy.project?.area).toBe(0);
  copy.advanceDays(1);
  expect(copy.canScavenge(copy.staff[0])).toBe(true);
  expect(copy.trust).toBe(2);
  expect(reload(copy).checkRun("community", team, 1, 0)).toMatch(/2d/);
});

it("blocks unresolved calls and cancels unsafe work without losing the worker", () => {
  const c = city();
  c.calls.push({ ...rollCall(5,1,c.time,c.rand), area: 0 });
  expect(c.communityReady(0)).toBe(false);
  c.calls.pop();
  c.startRun("community", [c.staff[0].id], 1, 0);
  c.threat.areas[0].activity = 90;
  c.advanceDays(1);
  expect(c.trust).toBe(0);
  expect(c.project).toBeUndefined();
  expect(c.staff[0].away).toBeUndefined();
  expect(() => c.donate(0,"food")).toThrow();
});

it("keeps rations for families and protects medical promises and wounded people", () => {
  const c = city();
  c.staff[0].dependants = 2;
  c.supplies.food = 25;
  expect(() => c.donate(0,"food")).toThrow();
  c.supplies.food++;
  c.donate(0,"food");
  expect(c.foodDays).toBe(7);
  c.pledges.push({person: c.staff[0].id, wants:"medicine", amount:4, due:5});
  c.supplies.medicine = 10;
  expect(() => c.donate(0,"medicine")).toThrow();
  c.supplies.medicine = 20;
  c.staff[0].health = 1;
  expect(() => c.donate(0,"medicine")).toThrow();
  expect(c.trust).toBe(1);
});

it("shares a weekly limit between manual and automatic donations in all neighbourhoods", () => {
  const c = city();
  Object.assign(c.recovery[2], {contacted:true, calm:3, open:true, repaired:true, worked:6});
  c.threat.areas[2].activity = 0;
  c.community.medicine.auto = true;
  c.donate(0,"medicine");
  const copy = reload(c);
  copy.advanceDays(1);
  expect(copy.supplies.medicine).toBe(12);
  expect(copy.trust).toBe(2);
  expect(() => copy.donate(2,"medicine")).toThrow();
  copy.advanceDays(6);
  expect(copy.trust).toBe(4);
  expect(copy.supplies.medicine).toBe(10);
  expect(copy.trustLog[0].detail).toMatch(/Auto-donated/);
});

it("ignores stockpiles and bought goods, then donates net harvest after feeding the base", () => {
  const c = city();
  c.community.food.auto = true;
  c.funds = 1_000_000;
  c.buy("food", 10);
  c.advanceDays(1);
  expect(c.trust).toBe(0);
  const b = BaseLayout.starter("remote");
  const put = (type: RoomId, level: number, x: number, y: number) => b.place(type, level, x, y, false, { free: true, instant: true });
  put("tunnel", 0, 4, 3);
  for (const type of ["shaft","stairs","lift"] as const) put(type, 1, 4, 4);
  for (const [x,y] of [[4,3],[4,5],[3,4],[5,4]]) put("tunnel",1,x,y);
  put("generator",1,5,2);
  const farm = put("hydroponics",1,2,5);
  c.bases[0].layout = b;
  c.crops[c.bases[0].id + ":" + farm.uid] = CROP_DAYS;
  const food = c.supplies.food;
  c.advanceDays(1);
  expect(c.community.food.surplus).toBe(4);
  expect(c.trust).toBe(0);
  c.advanceDays(1);
  expect(c.trust).toBe(1);
  expect(c.supplies.food).toBe(food + 8 - 5);
});

it("keeps older saves opt-in and rejects broken reserve settings", () => {
  const save = city().save();
  delete save.community;
  const restored = decodeSave(JSON.stringify(save));
  expect(restored.community.food.auto).toBe(false);
  expect(restored.community.medicine.auto).toBe(false);
  restored.community.food.reserve = -1;
  expect(() => reload(restored)).toThrow();
});
