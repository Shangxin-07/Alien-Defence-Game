import { expect, it } from "vitest";
import { Campaign } from "../src/campaign/campaign";
import { CITIES } from "../src/geoscape/cities";
import { decodeSave } from "../src/campaign/storage";
import { AREAS, activityDay, assess, createThreat, incident, incidentArea, observe } from "../src/campaign/threat";
import { HOUR_MS, rollCall, TRAIL_HOURS } from "../src/campaign/sightings";

function city() {
  const c = new Campaign();
  c.random.state = 111;
  c.startCity(CITIES[0]);
  c.enlist([]);
  c.found(CITIES[0], true);
  return c;
}

it("keeps the map unknown until there is evidence, even at very high trust", () => {
  const c = city();
  c.trust = 500;
  expect(c.assessment(0).label).toBe("Unknown");
  const before = c.random.state;
  observe(c.threat, 0, "Scouts", 0, c.trust);
  const report = c.assessment(0);
  expect(report.label).toMatch(/Likely|–/);
  incident(c.threat, 0, 90);
  expect(c.assessment(0)).toEqual(report);
  expect(c.random.state).toBe(before);
});

it("lets trust unlock witness information and trends without erasing direct observations", () => {
  const s = createThreat(10);
  observe(s, 0, "Witness", 1, 19);
  expect(s.areas[0].reports).toHaveLength(0);
  observe(s, 0, "Scouts", 1, -10);
  observe(s, 0, "Witness", 2, 20);
  const reports = s.areas[0].reports;
  expect(reports.map(r => r.source)).toEqual(["Witness", "Scouts"]);
  expect(assess(reports, 2, 20).trend).toBe("");
  expect(assess(reports, 2, 40).trend).toBeTruthy();
  expect(assess(reports, 6, 40).stale).toBe(true);
  expect(assess(reports, 12, 40).label).toBe("Unknown");
  expect(reports).toHaveLength(2);
});

it("reduces confidence with conflicting evidence and never reports certainty", () => {
  const first = { day: 6, estimate: 48, source: "Scouts" as const, error: 7 };
  const other = { ...first, day: 5 };
  expect(assess([first, other], 6, 40).confidence).toBe("High");
  const conflict = assess([first, { ...other, estimate: 80 }], 6, 40);
  expect(conflict.conflict).toBe(true);
  expect(conflict.confidence).toBe("Low");
  expect(conflict.trend).toBe("");
});

it("changes unobserved areas independently of trust and favours hot areas for calls", () => {
  const a = createThreat(9), b = createThreat(9);
  const original = a.areas.map(x => x.activity);
  for (let d = 1; d <= 6; d++) {
    activityDay(a, d, 0);
    activityDay(b, d, 40);
  }
  expect(a.areas.map(x => x.activity)).not.toEqual(original);
  expect(a.areas.map(x => x.activity)).toEqual(b.areas.map(x => x.activity));
  expect(a.areas.every(x => !x.reports.length)).toBe(true);
  expect(b.areas.every(x => x.reports.length)).toBe(true);
  a.areas.forEach((x,i) => x.activity = i ? 0 : 100);
  expect(Array.from({length: 200}, (_,i) => incidentArea(a, i)).filter(x => x === 0).length).toBeGreaterThan(100);
});

it("scouts the requested neighbourhood through a reload even if no supplies are found", () => {
  const c = city();
  expect(() => c.startSearch([c.staff[0].id], 1, 99)).toThrow();
  c.startSearch([c.staff[0].id], 1, 4);
  const copy = decodeSave(JSON.stringify(c.save()));
  copy.rand = () => .99;
  copy.advanceDays(1);
  expect(copy.places).toHaveLength(6);
  expect(copy.threat.areas[4].reports[0].source).toBe("Scouts");
  expect(copy.assessment(3).label).toBe("Unknown");
  expect(decodeSave(JSON.stringify(copy.save())).threat).toEqual(copy.threat);
});

it("only reveals scheduled calls when heard and never leaks a missed call's hidden escalation", () => {
  const c = city();
  c.trust = 20;
  const call = { ...rollCall(9, 1, c.time + HOUR_MS, () => .5), area: 2 };
  c.calls.push(call);
  expect(c.assessment(2).label).toBe("Unknown");
  c.advanceDays(1, true);
  const estimate = c.assessment(2);
  const before = c.threat.areas[2].activity;
  c.advanceTo(call.at + HOUR_MS * TRAIL_HOURS);
  expect(c.threat.areas[2].activity).toBeGreaterThan(before);
  expect(c.assessment(2)).toEqual(estimate);
});

it("applies clearance to the incident neighbourhood once, leaving others untouched", () => {
  const c = city();
  const run = c.startRun(4, [c.staff[0].id], 1);
  run.ambush = true;
  const before = c.threat.areas.map(a => a.activity);
  c.resolveAmbush({ outcome:"killed", people:[{ id:c.staff[0].id, health:20 }] });
  expect(c.threat.areas[3].activity).toBeLessThan(before[3]);
  expect(c.threat.areas[3].reports[0].source).toBe("Battle");
  expect(c.threat.areas[0].activity).toBe(before[0]);
});

it("loads pre-intelligence saves without inventing observations", () => {
  const c = city();
  const save = c.save();
  delete save.threat;
  const copy = decodeSave(JSON.stringify(save));
  expect(copy.threat.areas).toHaveLength(AREAS.length);
  expect(copy.threat.areas.every(x => !x.reports.length)).toBe(true);
});
