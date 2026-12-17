import { expect, it } from "vitest";
import { Campaign } from "../src/campaign/campaign";
import { HOUR_MS, rollCall, TRAIL_HOURS } from "../src/campaign/sightings";
import { decodeSave } from "../src/campaign/storage";
import { missionTrust, standing } from "../src/campaign/trust";
import { CITIES } from "../src/geoscape/cities";
import { startPrologue } from "../src/tactical/prologue";
import { Battle } from "../src/tactical/battle";
import { TacMap } from "../src/tactical/map";

function setup() {
  const c = new Campaign();
  c.startCity(CITIES[0]);
  c.enlist([]);
  const b = c.found(CITIES[0], true);
  c.rand = () => .99;
  const call = { ...rollCall(1, b.id, c.time + HOUR_MS, c.rand), km: 10 };
  c.calls.push(call);
  return { c, call, team: [c.staff[0].id], deadline: call.at + TRAIL_HOURS * HOUR_MS };
}

it("stops a long wait at the first report and records a reachable missed call once across saves", () => {
  const { c, call, deadline } = setup();
  c.advanceDays(10, true);
  expect(c.time).toBe(call.at);
  expect(c.callNotice).toBe(call);
  expect(call.reachable).toBe(true);
  const copy = decodeSave(JSON.stringify(c.save()));
  copy.advanceTo(deadline, true);
  expect(copy.callNotice).toBeUndefined();
  copy.advanceTo(deadline + 1);
  expect(copy.trust).toBe(-2);
  expect(copy.trustLog).toHaveLength(1);
  copy.helpNeighbours();
  const again = decodeSave(JSON.stringify(copy.save()));
  expect(() => again.helpNeighbours()).toThrow();
  again.advanceDays(1);
  again.helpNeighbours();
  expect(standing(again.trust)).toBe("Unproven");
});

it("does not penalise an unreachable or unheard call", () => {
  const { c, deadline } = setup();
  c.staff[0].health = 1;
  c.advanceDays(1, true);
  c.advanceTo(deadline);
  expect(c.trustLog[0].delta).toBe(0);
  const other = setup();
  other.c.advanceTo(other.deadline);
  expect(other.c.trust).toBe(0);
});

it("records arrival before combat, credits a wipe and allows one team to triage", () => {
  const { c, call, team, deadline } = setup();
  c.calls.push({ ...call, id: 2 });
  c.advanceDays(1, true);
  c.rand = () => 0;
  c.respond(call.id, team, "foot");
  c.advanceTo(deadline);
  expect(c.ambush?.arrived).toBe(true);
  expect(c.calls[0].triaged).toBe(true);
  c.resolveAmbush({ outcome: "wiped", people: [] });
  expect(c.trust).toBe(1);
  expect(() => c.resolveAmbush({ outcome: "wiped", people: [] })).toThrow();
});

it("distinguishes a timely visit to a cold trail from a late arrival", () => {
  for (const late of [false, true]) {
    const { c, call, team, deadline } = setup();
    c.advanceTo(late ? deadline - HOUR_MS : call.at);
    c.respond(call.id, team, "foot");
    c.advanceTo(deadline + 4 * HOUR_MS);
    expect(c.trust).toBe(late ? 0 : 1);
    expect(c.trustLog).toHaveLength(1);
  }
});

it("counts every confirmed death, keeps rescue and response credit, and excludes token retreats", () => {
  expect(missionTrust({outcome:"fled", turns:1}, true).delta).toBe(0);
  expect(missionTrust({outcome:"fled", rescued:9, civilianDeaths:12}, true).delta).toBe(-2);
  expect(missionTrust({outcome:"captured", rescued:2, civilianDeaths:1}, true).delta).toBe(3);
  expect([-1,0,20,40].map(standing)).toEqual(["Distrusted","Unproven","Trusted","Proven"]);
});

it("blocks volunteers and gifts while distrusted and never pays twice on replay", () => {
  const { c } = setup();
  c.trust = -10;
  const r = { city: CITIES[0].name, outcome: "killed" as const, turns: 2, survivors: 1, rescued: 5, recovered: [] };
  c.recordPrologue(r);
  c.recordPrologue(r);
  expect(c.trust).toBe(-4);
  expect(c.candidates).toHaveLength(0);
  expect(c.trustLog).toHaveLength(1);
});

it("warns for a turn before a casualty, preserves losses on clearance and rewinds safely", () => {
  const p = startPrologue(CITIES[0], 3).battle;
  const h = { ...p.humans[0], x:1, y:2 };
  const a = { ...p.aliens[0], x:25, y:25 };
  const b = new Battle(new TacMap(30,30), [h,a]);
  b.rescue = { pickup:h, people:[{ x:24, y:25, injured:true, status:"sheltering" }] };
  if (a.mind) a.mind.state = "frozen";
  // A confirmed warning at the start of the human turn survives a checkpoint.
  b.rescue.people[0].threatened = true;
  const snap = b.snapshot();
  b.endTurn();
  expect(b.rescue.people[0].status).toBe("dead");
  b.aliens[0].health = 0;
  b.endTurn();
  expect(b.rescue.people[0].status).toBe("dead");
  b.restore(snap, 2);
  b.aliens[0].health = 0;
  b.endTurn();
  expect(b.rescue!.people[0].status).toBe("safe");
});
