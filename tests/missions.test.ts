import { expect, it } from "vitest";
import { Campaign } from "../src/campaign/campaign";
import { HOUR_MS, rollCall, TRAIL_HOURS } from "../src/campaign/sightings";
import { decodeSave } from "../src/campaign/storage";
import { CITIES } from "../src/geoscape/cities";
import { CROWD, DEPARTURE, MissionKind, missionFor } from "../src/missions";
import { startAmbush } from "../src/tactical/prologue";
import { playOut } from "../src/tactical/autoplay";
import { dist } from "../src/tactical/map";

function setup(kind: MissionKind) {
  const c = new Campaign();
  c.random.state = 21;
  c.startCity(CITIES[0]);
  c.enlist([]);
  const base = c.found(CITIES[0], true);
  c.rand = () => .99;
  const call = { ...rollCall(2, base.id, c.time + HOUR_MS, c.rand), kind, area: 2, km: 10 };
  c.calls.push(call);
  c.advanceDays(1, true);
  c.threat.areas[2].activity = 60;
  return { c, call, id: c.staff[0].id };
}

function convoy(seed = 22) {
  const { c, call } = setup("evacuation");
  return startAmbush(CITIES[0], seed, Array.from({length: 4}, (_, i) => ({...c.staff[0], id: i + 1})), "street", { ...call, hours: 2 }).battle;
}

it("provides the whole rotation and fixes the objective through dispatch and reload", () => {
  expect(new Set(Array.from({length: 8}, (_, i) => missionFor(33, i + 1))).size).toBe(5);
  const { c, call, id } = setup("evacuation");
  c.respond(call.id, [id], "foot");
  const copy = decodeSave(JSON.stringify(c.save()));
  copy.rand = () => .999;
  copy.advanceDays(1);
  expect(copy.ambush?.call?.kind).toBe("evacuation");
  copy.resolveAmbush({ outcome: "fled", people: [{ id, health: 20 }], rescued: 4, civilianDeaths: 2 });
  expect(copy.trust).toBe(3);
  expect(copy.threat.areas[2].activity).toBe(60);
  expect(copy.recovery[2].contacted).toBe(false);
  expect(() => copy.resolveAmbush({ outcome: "wiped", people: [] })).toThrow();
});

it("honours boarded civilians and every death even when the rescue team is lost", () => {
  const { c, call, id } = setup("evacuation");
  c.respond(call.id, [id], "foot");
  c.advanceDays(1);
  c.resolveAmbush({ outcome: "wiped", people: [], rescued: 3, civilianDeaths: 8 });
  expect(c.trust).toBe(-4);
  expect(c.threat.areas[2].activity).toBe(60);
});

it("prevents dispatch after the last possible arrival", () => {
  const { c, call, id } = setup("evacuation");
  c.advanceTo(call.at + (TRAIL_HOURS - 2) * HOUR_MS);
  expect(c.checkResponse(call.id, [id], "foot")).toMatch(/late/);
});

it("places a nearby group and distinct overwhelming opposition", () => {
  for (let seed = 1; seed <= 15; seed++) {
    const b = convoy(seed);
    expect(b.aliens).toHaveLength(6);
    expect(new Set(b.aliens.map(a => [a.x,a.y,a.z].join())).size).toBe(6);
    expect(b.rescue!.people).toHaveLength(CROWD);
    expect(b.rescue!.people.some(p => dist(p,b.rescue!.pickup) <= 5)).toBe(true);
  }
});

it("continues after every alien falls and only boards guided civilians before departure", () => {
  const b = convoy();
  b.aliens.forEach(a => a.health = 0);
  b.endTurn();
  expect(b.outcome).toBeNull();
  expect(b.rescue!.people.every(c => c.status !== "safe")).toBe(true);
  const copy = b.fork(31);
  expect(copy.rescue!.departure).toBe(DEPARTURE);
  copy.turn = DEPARTURE;
  Object.assign(copy.rescue!.people[0], copy.rescue!.pickup, { status: "guided" });
  copy.endTurn();
  expect(copy.outcome).toBe("fled");
  expect(copy.rescue!.people.filter(c => c.status === "safe")).toHaveLength(1);
  expect(b.rescue!.people[0].status).not.toBe("safe");
});

it("extracts early without counting people still moving or returning distant rescuers", () => {
  const b = convoy();
  b.rescue!.people[1].status = "guided";
  b.rescue!.people[0].status = "safe";
  const u = b.humans[1];
  u.x += 8;
  b.abandon();
  expect(b.returnsHome(u)).toBe(false);
  expect(b.returnsHome(b.humans[0])).toBe(true);
  expect(b.rescue!.people.filter(c => c.status === "safe")).toHaveLength(1);
});

it("uses rescue priorities even with aggressive autoplay", () => {
  const b = convoy();
  b.aliens.forEach(a => a.health = 0);
  playOut(b, "aggressive", () => .6);
  expect(b.turn).toBeLessThanOrEqual(DEPARTURE);
  expect(b.rescue!.people.some(c => c.status === "safe")).toBe(true);
  expect(b.humans.every(u => b.returnsHome(u))).toBe(true);
});

it("extracts with civilians before the deadline when live opposition closes in", () => {
  const b = convoy(9);
  playOut(b, "cautious", () => .5);
  expect(b.turn).toBeLessThan(DEPARTURE);
  expect(b.rescue!.people.some(c => c.status === "safe")).toBe(true);
  expect(b.humans.some(u => b.returnsHome(u))).toBe(true);
  expect(b.aliens.some(a => a.health > 0)).toBe(true);
});

it("investigates both neighbourhoods after a cold trail", () => {
  const { c, call, id } = setup("investigation");
  c.respond(call.id, [id], "foot");
  c.advanceTo(call.at + 3 * HOUR_MS);
  expect(c.ambush).toBeUndefined();
  for (const i of [2,3]) expect(c.threat.areas[i].reports.some(r => r.source === "Investigation")).toBe(true);
});

it("disrupts command without credit for full clearance", () => {
  const { c, call, id } = setup("raid");
  c.rand = () => 0;
  c.respond(call.id, [id], "foot");
  c.advanceDays(1);
  c.resolveAmbush({ outcome: "fled", commanderDown: true, turns: 3, people: [{id, health: 20}] });
  expect(c.supplies.cells).toBe(1);
  expect(c.threat.areas[2].activity).toBe(48);
  expect(c.recovery[2].contacted).toBe(false);
  expect(c.trust).toBe(1);
});

it("makes clearing a fixed infestation count more than an ordinary fight", () => {
  const { c, call, id } = setup("infestation");
  c.respond(call.id, [id], "foot");
  c.advanceDays(1);
  c.resolveAmbush({ outcome: "killed", people: [{id, health: 20}] });
  expect(c.threat.areas[2].activity).toBe(25);
  expect(c.recovery[2].contacted).toBe(true);
});
