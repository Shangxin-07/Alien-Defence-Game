import { expect, it } from "vitest";
import { Campaign } from "../src/campaign/campaign";
import { LIAISON } from "../src/campaign/staff";
import { CITIES } from "../src/geoscape/cities";
import { emptyDeeds } from "../src/tactical/deeds";
import { appoint, syncAdvisers } from "../src/campaign/advisers";
import { closeness, connections, history, memory, share } from "../src/campaign/bonds";
import { decodeSave } from "../src/campaign/storage";
import { assignFaces, FACES } from "../src/tactical/portraits";

function shelter() {
  const c = new Campaign();
  c.startCity(CITIES[0]);
  c.enlist(["Anna","Ben"].map(name => ({ ...LIAISON, name, deeds: emptyDeeds() })));
  c.found(c.homeCity!,true);
  c.supplies.food = 100;
  c.rand = () => .99;
  return c;
}

it("counts shared experiences once in either direction and never invents past ties", () => {
  const c = shelter();
  const [a,b] = c.staff;
  expect(memory(c,a.id,"combat")).toContain(b.name);
  share(c,[b.id,a.id,b.id],"runs");
  const bond = connections(c,a.id)[0].bond;
  expect(bond).toBe(connections(c,b.id)[0].bond);
  expect(history(bond)).toBe("First night · 1 trip");
  expect(closeness(bond)).toBe("Trusted partners");
  const data = c.save();
  delete data.bonds;
  expect(decodeSave(JSON.stringify(data)).bonds).toEqual({});
});

it("records a completed scouting trip, then care back at base", () => {
  const c = shelter();
  const [a,b] = c.staff;
  c.startSearch([a.id,b.id],1,0);
  c.advanceDays(1);
  expect(connections(c,a.id)[0].bond.runs).toBe(1);
  b.health = 1;
  c.supplies.medicine = 5;
  c.advanceDays(1);
  expect(connections(c,a.id)[0].bond.care).toBe(1);
  expect(memory(c,b.id,"medical")).toContain(a.name);
});

it("counts staffed project shifts without credit for resting or idle research", () => {
  const c = shelter();
  const [a,b] = c.staff;
  b.job = "research";
  c.advanceDays(1);
  const bond = connections(c,a.id)[0].bond;
  expect(bond.shifts).toBe(0);
  c.setResearch(c.projects().find(p => !p.blocker)!.project.id);
  c.advanceDays(1);
  expect(bond.shifts).toBe(1);
  b.job = "rest";
  c.advanceDays(1);
  expect(bond.shifts).toBe(1);
});

it("retains a fallen partner's portrait and shared history through succession and reload", () => {
  const c = shelter();
  const [a,b] = c.staff;
  appoint(c,"combat",a.id);
  const run = c.startRun("sighting",[a.id,b.id],1);
  run.ambush = true;
  c.resolveAmbush({outcome:"fled", people:[{id:b.id,health:b.health}]});
  syncAdvisers(c);
  const copy = decodeSave(JSON.stringify(c.save()));
  expect(copy.advisers.posts.combat?.speaker).toBe(b.id);
  expect(copy.advisers.log.find(h => h.topic === "combat")?.message).toContain("first night");
  expect(copy.gone[0].portraitId).toBe(a.portraitId);
  expect(connections(copy,b.id)[0].bond).toMatchObject({fights:1,runs:0,firstNight:true});
  expect(memory(copy,b.id,"combat")).toContain(a.name);
});

it("honours saved faces even when assigned later and avoids retired faces", () => {
  const person = {id:1,name:"Ivy",gender:"female" as const,role:"Builder"};
  const saved = {...person,id:2,portraitId:12};
  const faces = assignFaces([person,saved]);
  expect(faces.get(2)).toBe(FACES[12]);
  expect(faces.get(1)).not.toBe(FACES[12]);
  expect(assignFaces([person],new Set([FACES[12]])).get(1)).not.toBe(FACES[12]);
  expect(assignFaces([{...person,portraitId:0}]).get(1)).toBe(FACES[0]);
});
