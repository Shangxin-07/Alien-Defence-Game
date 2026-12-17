import { expect, it } from "vitest";
import { Campaign, GRANT, GRANT_DAYS } from "../src/campaign/campaign";
import { HIRE_COST } from "../src/campaign/recruit";
import { rollCall } from "../src/campaign/sightings";
import { decodeSave } from "../src/campaign/storage";
import { RECOGNITION_TRUST } from "../src/campaign/trust";
import { CITIES } from "../src/geoscape/cities";

function city() {
  const c = new Campaign();
  c.startCity(CITIES.find(city => city.name === "Perth")!);
  c.enlist([]);
  c.found(c.homeCity!, true);
  c.supplies.food = 500;
  c.rand = () => .99;
  c.trust = RECOGNITION_TRUST - 1;
  return c;
}

it("funds an evacuation at Proven with zero services, no clearance and continuing danger", () => {
  const c = city();
  const id = c.staff[0].id;
  const run = c.startRun("sighting", [id], 1);
  run.area = 1;
  run.call = { ...rollCall(1, 1, c.time, c.rand), kind: "evacuation", area: 1 };
  run.ambush = true;
  c.threat.areas[1].activity = 85;
  c.resolveAmbush({ outcome: "fled", rescued: 2, civilianDeaths: 2, people: [{ id, health: 25 }] });
  expect(c.trust).toBe(RECOGNITION_TRUST);
  expect(c.openServices).toBe(0);
  expect(c.threat.areas[1].activity).toBe(85);
  expect(c.recognitionPending).toBe(true);
  expect(c.funds).toBe(GRANT);
  expect(c.survey(CITIES[1], true).reason).toMatch(/agreement/);
});

it("keeps an entirely restored city unfunded below the trust threshold", () => {
  const c = city();
  c.supplies.scrap = 18;
  c.recovery.forEach((r, i) => {
    r.contacted = true;
    r.calm = 3;
    c.restoreService(i);
  });
  c.checkRecognition();
  expect(c.openServices).toBe(6);
  expect(c.sponsored).toBe(false);
  expect(c.funds).toBe(0);
  expect(() => c.hire("Builder")).toThrow();
});

it("pays on recognition and its anniversaries, once across saves and trust changes", () => {
  const c = city();
  c.advanceDays(9);
  c.coldTrail(rollCall(1, 1, c.time, c.rand), false);
  expect(c.recognitionDay).toBe(9);
  const copy = decodeSave(JSON.stringify(c.save()));
  copy.rand = () => .99;
  expect(copy.recognitionPending).toBe(true);
  copy.recognitionPending = false;
  const missed = { ...rollCall(2, 1, copy.time, copy.rand), reachable: true };
  copy.missedCall(missed);
  expect(copy.sponsored).toBe(true);
  copy.coldTrail(missed, false);
  copy.coldTrail(missed, false);
  copy.advanceDays(GRANT_DAYS - 1);
  expect(copy.funds).toBe(GRANT);
  expect(copy.nextGrant).toBe(1);
  copy.advanceDays(1);
  const next = decodeSave(JSON.stringify(copy.save()));
  expect(next.funds).toBe(GRANT * 2);
  expect(next.nextGrant).toBe(GRANT_DAYS);
  expect(next.recognitionPending).toBe(false);
});

it("recognises older high-trust saves and supports stable purchasing and direct hiring", () => {
  const save = city().save();
  save.trust = 50;
  const c = decodeSave(JSON.stringify(save));
  expect(c.funds).toBe(GRANT);
  c.market.food = 8;
  const price = c.buyCost("food", 10);
  c.buy("food", 10);
  expect(c.buyCost("food", 10)).toBe(price);
  const p = c.hire("Nurse");
  expect(p.role).toBe("Nurse");
  expect(p.base).toBe(c.bases[0].id);
  expect(c.pledges).toHaveLength(0);
  expect(c.funds).toBe(GRANT - price - HIRE_COST);
  c.funds = 0;
  expect(() => c.hire("Nurse")).toThrow();
  expect(decodeSave(JSON.stringify(c.save())).funds).toBe(0);
});
