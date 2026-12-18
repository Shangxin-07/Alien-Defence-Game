import { expect, it } from "vitest";
import { cityCallChance, deskOptions, recoveryVisible, streetPressure } from "../src/campaign/firstWeek";
import { cleanChance, dayRisk } from "../src/campaign/scavenge";
import { lessonAdvice, order, shelterReport, underway } from "../src/campaign/guide";
import { Campaign } from "../src/campaign/campaign";
import { complete, loadGuide, nextLesson, priority, syncGuide, warnings } from "../src/campaign/guide";
import { searchManual } from "../src/campaign/manual";
import { subjects, topics } from "../src/campaign/advisers";
import { decodeSave } from "../src/campaign/storage";
import { rollCall } from "../src/campaign/sightings";
import { CITIES } from "../src/geoscape/cities";

function city() {
  const c = new Campaign();
  c.startCity(CITIES[0]);
  c.enlist([]);
  c.found(c.homeCity!, true);
  syncGuide(c);
  return c;
}

it("keeps advice available from field notes without disclosing future calls", () => {
  const c = city();
  c.staff[0].away = 1;
  c.supplies.food = 0;
  c.calls.push(rollCall(123,1,c.time+1,()=>.5));
  expect(priority(c)?.key).toBe("hunger");
  c.calls[0].at = c.time;
  expect(priority(c)).toMatchObject({to:"Sightings", call:123});
  c.guide.dismissed.push("call-123");
  expect(priority(c)?.key).toBe("hunger");
  c.calls.push(rollCall(124,1,c.time,()=>.5));
  expect(priority(c)?.call).toBe(124);
  c.guide.muted = true;
  expect(priority(c)).toBeUndefined();
  expect(warnings(c).some(w => w.key === "hunger")).toBe(true);
});

it("resurfaces worsening shortages and clears resolved warnings", () => {
  const c = city();
  c.supplies.food = c.mouths * 2;
  expect(priority(c)?.key).toBe("food");
  c.guide.dismissed.push("food");
  c.supplies.food = 0;
  expect(priority(c)?.key).toBe("hunger");
  c.supplies.food = 100;
  c.supplies.medicine = 0;
  c.staff[0].health--;
  expect(priority(c)?.key).toBe("medicine");
  c.supplies.medicine = 1;
  expect(warnings(c).some(w => ["food","hunger","medicine"].includes(w.key))).toBe(false);
  c.time += 86400000;
  syncGuide(c);
  expect(c.guide.dismissed).toEqual([]);
});

it("tracks research only with workers and notices a stall", () => {
  const c = city();
  const project = c.projects().find(p => !p.blocker)!.project;
  c.staff[0].job = "construction";
  c.setResearch(project.id);
  syncGuide(c);
  expect(warnings(c).some(w => w.key === "stalled")).toBe(true);
  expect(c.guide.completed).not.toContain("research");
  c.staff[0].job = "research";
  syncGuide(c);
  expect(c.guide.completed).toContain("research");
  expect(warnings(c).some(w => w.key === "stalled")).toBe(false);
});

it("distinguishes scouting, scavenging and answering a call", () => {
  for (const step of ["scout","supplies","respond"] as const) {
    const c = city();
    const team = [c.staff[0].id];
    if (step === "scout") c.startSearch(team,1,0);
    if (step === "supplies") c.startRun(c.places[0].id,team,1);
    if (step === "respond") {
      c.calls.push(rollCall(999,c.bases[0].id,c.time,()=>.1));
      c.respond(999,team,"foot");
    }
    syncGuide(c);
    expect(c.guide.completed).toEqual([]);
    expect(underway(c,step)).toBe(true);
    c.rand = () => step === "respond" ? 0 : .99;
    c.advanceDays(1);
    if (step === "respond") c.fleeAmbush();
    syncGuide(c);
    expect(c.guide.completed).toEqual([step]);
    expect(decodeSave(JSON.stringify(c.save())).guide.completed).toEqual([step]);
  }
});

it("saves progress, temporary dismissals and settings independently of handover alerts", () => {
  const c = city();
  expect(nextLesson(c)).toBe("kit");
  complete(c,"kit");
  complete(c,"kit");
  expect(nextLesson(c)).toBe("supplies");
  c.guide.paused = true;
  c.guide.muted = true;
  c.guide.dismissed.push("food");
  const copy = decodeSave(JSON.stringify(c.save()));
  expect(copy.guide).toEqual(c.guide);
  expect(copy.advisers.muted).toBe(false);
  expect(nextLesson(copy)).toBeUndefined();
  copy.guide.paused = false;
  expect(nextLesson(copy)).toBe("supplies");
  const old = c.save();
  delete old.guide;
  expect(decodeSave(JSON.stringify(old)).guide.completed).toEqual([]);
  expect(loadGuide().completed).toEqual([]);
});

it("makes every essential tip searchable from the start without advisers", () => {
  const c = new Campaign();
  expect(warnings(c)).toEqual([]);
  expect(nextLesson(c)).toBeUndefined();
  const entries = searchManual("");
  for (const t of subjects) expect(entries.some(p => p.body === topics[t].help)).toBe(true);
  expect(searchManual("  REACTION   tu ").length).toBeGreaterThan(0);
  expect(searchManual("bleeding")[0].topic).toBe("medical");
  expect(searchManual("nonsense")).toEqual([]);
});

it("introduces activities from visible events and keeps future calls private", () => {
  const c = city();
  expect(deskOptions(c)).toMatchObject({ calls: 0, scout: false, recovery: false });
  const before = lessonAdvice(c,"respond");
  c.calls.push(rollCall(1,c.bases[0].id,c.time+1,()=>.5));
  expect(deskOptions(c).calls).toBe(0);
  expect(lessonAdvice(c,"respond")).toEqual(before);
  c.time++;
  expect(deskOptions(c).calls).toBe(1);
  expect(lessonAdvice(c,"respond")).not.toEqual(before);
  expect(nextLesson(c)).toBe("respond");
  c.calls.length = 0;
  expect(nextLesson(c)).toBe("kit");
  const b = c.bases[0];
  c.open(b).place("accessPoint",0,3,3);
  c.settle(b);
  syncGuide(c);
  expect(c.guide.completed).toContain("build");
  expect(deskOptions(c).staff).toBe(true);
  complete(c,"supplies");
  expect(deskOptions(c).scout).toBe(true);
  c.recovery[0].contacted = true;
  c.recovery[0].calm = 1;
  expect(recoveryVisible(c)).toBe(true);
  c.recovery[0].calm = 0;
  complete(c,"scout");
  expect(recoveryVisible(c)).toBe(true);
  for (const key of order) if (key !== "plan") complete(c,key);
  expect(nextLesson(c)).toBe("plan");
  expect(shelterReport(c)).toContain(c.foodDays + " full");
  complete(c,"plan");
  expect(nextLesson(decodeSave(JSON.stringify(c.save())))).toBeUndefined();
});

it("allows a quiet week and saves evacuations for week two", () => {
  const quiet = city();
  quiet.rand = () => .99;
  quiet.advanceDays(7,true);
  expect(quiet.callNotice).toBeUndefined();
  expect(recoveryVisible(quiet)).toBe(true);
  for (const roll of [.01, .30]) {
    const c = city();
    c.rand = () => roll;
    c.advanceDays(7,true);
    expect(c.callNotice?.kind).toBe("sighting");
    expect(c.day).toBe(roll === .30 ? 6 : 1);
    c.advanceDays(6-c.day);
    expect(c.ids.call).toBe(2);
    c.rand = () => .1;
    c.advanceDays(2,true);
    expect(c.callNotice?.kind).toBe("evacuation");
    expect(recoveryVisible(c)).toBe(true);
  }
  expect(cityCallChance(14,3)).toBeGreaterThan(cityCallChance(7,3));
});

it("prices a trip across the end of the quiet week one day at a time", () => {
  const risk = dayRisk("homes",2);
  expect(streetPressure(1)).toBeCloseTo(.4);
  expect(cleanChance("homes",2,3,1,5)).toBeCloseTo((1 - risk * .9) * (1-risk) ** 2);
  expect(cleanChance("homes",2,2,1,8)).toBeCloseTo(cleanChance("homes",2,2));
});

it("guides a lone volunteer through an empty search, a retreat and tomorrow’s plan", () => {
  const c = city();
  const team = [c.staff[0].id];
  c.rand = () => .99;
  complete(c,"kit");
  c.startRun(c.places.find(p => p.kind === "grocery")!.id,team,1);
  c.advanceDays(1,true);
  expect(nextLesson(c)).toBe("build");
  const b = c.bases[0];
  c.open(b).place("accessPoint",0,3,3);
  c.settle(b);
  syncGuide(c);
  expect(nextLesson(c)).toBe("research");
  c.setJob(team[0],"research");
  c.setResearch(c.projects().find(p => !p.blocker)!.project.id);
  syncGuide(c);
  expect(nextLesson(c)).toBe("scout");
  const known = c.places.length;
  c.startSearch(team,1,0);
  c.advanceDays(1,true);
  expect(c.places).toHaveLength(known);
  expect(nextLesson(c)).toBe("respond");
  expect(lessonAdvice(c,"respond").title).toMatch(/radio/);
  c.rand = () => .01;
  c.advanceDays(2,true);
  c.respond(c.callNotice!.id,team,"foot");
  c.advanceDays(1,true);
  expect(c.ambush).toBeDefined();
  expect(c.guide.completed).not.toContain("respond");
  c.fleeAmbush();
  expect(nextLesson(c)).toBe("trust");
  complete(c,"trust");
  expect(nextLesson(c)).toBe("plan");
  complete(c,"plan");
  const restored = decodeSave(JSON.stringify(c.save()));
  expect(restored.guide.completed).toEqual(order);
  expect(nextLesson(restored)).toBeUndefined();
});
