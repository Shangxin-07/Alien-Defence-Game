import { expect, it } from "vitest";
import { Campaign } from "../src/campaign/campaign";
import { appoint, briefing, knowledge, roster, subjects, syncAdvisers, topics } from "../src/campaign/advisers";
import { decodeSave } from "../src/campaign/storage";
import { CITIES } from "../src/geoscape/cities";
import { assignFaces, FACES } from "../src/tactical/portraits";

function city() {
  const c = new Campaign();
  c.startCity(CITIES[0]);
  c.enlist([]);
  c.found(c.homeCity!, true);
  c.trust = 40;
  c.checkRecognition();
  c.recognitionPending = false;
  c.rand = () => .99;
  syncAdvisers(c);
  return c;
}

it("keeps every essential instruction even without a living or available speaker", () => {
  const c = new Campaign();
  for (const t of subjects) {
    expect(roster(c,t).speaker).toBeUndefined();
    expect(briefing(t).help).toBe(topics[t].help);
    expect(briefing(t).help.length).toBeGreaterThan(40);
  }
});

it("recognises a specialist and lets a veteran learn on the job", () => {
  const c = city();
  expect(c.advisers.log).toEqual([]);
  const nurse = c.hire("Nurse");
  syncAdvisers(c);
  expect(roster(c,"medical").lead).toBe(nurse);
  for (const t of ["medical","supplies","equipment"] as const) expect(knowledge(nurse,t).background).toBeGreaterThan(0);
  const veteran = c.staff[0];
  veteran.skills!.medicine = 35;
  veteran.record!.treatments = 30;
  syncAdvisers(c);
  expect(roster(c,"medical").lead).toBe(veteran);
  veteran.role = "Police officer";
  expect(knowledge(veteran,"combat").background).toBeGreaterThan(0);
  expect(knowledge(veteran,"building").background).toBeGreaterThan(0);
  veteran.voice = "Dry";
  const dry = briefing("combat",veteran);
  veteran.voice = "Practical";
  expect(briefing("combat",veteran).line).not.toBe(dry.line);
  expect(briefing("combat",veteran).help).toBe(dry.help);
});

it("preserves a chosen lead through temporary cover, recovery and a save", () => {
  const c = city();
  const [lead] = c.staff;
  const nurse = c.hire("Nurse");
  appoint(c,"medical",lead.id);
  lead.away = 1;
  syncAdvisers(c);
  expect(roster(c,"medical").speaker).toBe(nurse);
  nurse.health = 1;
  expect(roster(c,"medical").speaker).toBeUndefined();
  delete lead.away;
  nurse.health = nurse.stats.health;
  c.advisers.muted = true;
  const copy = decodeSave(JSON.stringify(c.save()));
  expect(copy.advisers).toEqual(c.advisers);
  expect(roster(copy,"medical").speaker?.id).toBe(lead.id);
  expect(copy.staff[1].voice).toBe(nurse.voice);
  expect(assignFaces([copy.staff[1]]).get(nurse.id)).toBe(FACES[nurse.portraitId!]);
  appoint(copy,"medical");
  expect(roster(copy,"medical").speaker?.id).toBe(nurse.id);
});

it("remembers a fallen lead even when their deputy was already speaking", () => {
  const c = city();
  const nurse = c.hire("Nurse");
  appoint(c,"medical",nurse.id);
  const run = c.startRun("sighting",[nurse.id],1);
  run.ambush = true;
  syncAdvisers(c);
  c.resolveAmbush({outcome:"wiped",people:[]});
  syncAdvisers(c);
  expect(c.advisers.posts.medical?.pinned).toBeUndefined();
  expect(c.advisers.posts.medical?.lead).toBe(c.staff[0].id);
  expect(c.advisers.log.find(h => h.topic === "medical")?.message).toContain(nurse.name + "’s notes");
  const count = c.advisers.unread;
  syncAdvisers(c);
  expect(c.advisers.unread).toBe(count);
});

it("upgrades older saves quietly and deterministically", () => {
  const data = city().save();
  delete data.advisers;
  delete data.staff![0].voice;
  delete data.staff![0].portraitId;
  const copy = decodeSave(JSON.stringify(data));
  expect(copy.staff[0].voice).toBeTruthy();
  expect(copy.staff[0].portraitId).toBeGreaterThanOrEqual(0);
  expect(copy.advisers.unread).toBe(0);
  expect(copy.staff[0].voice).toBe(decodeSave(JSON.stringify(data)).staff[0].voice);
});
