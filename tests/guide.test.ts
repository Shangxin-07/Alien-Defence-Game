import { expect, it } from "vitest";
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
  for (const step of ["scout","supplies","respond"]) {
    const c = city();
    const team = [c.staff[0].id];
    if (step === "scout") c.startSearch(team,1,0);
    if (step === "supplies") c.startRun(c.places[0].id,team,1);
    if (step === "respond") {
      c.calls.push(rollCall(999,c.bases[0].id,c.time,()=>.1));
      c.respond(999,team,"foot");
    }
    syncGuide(c);
    expect(c.guide.completed).toEqual([step]);
  }
});

it("saves progress, temporary dismissals and settings independently of handover alerts", () => {
  const c = city();
  expect(nextLesson(c)).toBe("kit");
  complete(c,"kit");
  complete(c,"kit");
  expect(nextLesson(c)).toBe("research");
  c.guide.paused = true;
  c.guide.muted = true;
  c.guide.dismissed.push("food");
  const copy = decodeSave(JSON.stringify(c.save()));
  expect(copy.guide).toEqual(c.guide);
  expect(copy.advisers.muted).toBe(false);
  expect(nextLesson(copy)).toBeUndefined();
  copy.guide.paused = false;
  expect(nextLesson(copy)).toBe("research");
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
