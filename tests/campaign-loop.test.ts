import { expect, it } from "vitest";
import { Campaign } from "../src/campaign/campaign";
import { decodeSave } from "../src/campaign/storage";
import { rollCall } from "../src/campaign/sightings";
import { kitAfter, noKit } from "../src/campaign/armoury";
import { playOut } from "../src/tactical/autoplay";
import { alive } from "../src/tactical/battle";
import { mulberry32 } from "../src/tactical/random";
import { battleSpoils, prologueCity, roleArmour, SPOILS, startAmbush, startPrologue } from "../src/tactical/prologue";

const reload = (c: Campaign) => decodeSave(JSON.stringify(c.save()));

it("takes a squad through the opening, a base, a saved encounter and the next day", () => {
  const seed = 7;
  const rand = mulberry32(seed);
  const city = prologueCity(seed);
  const first = startPrologue(city, seed).battle;
  playOut(first, "aggressive", rand);
  const survivors = first.humans.filter(alive);
  let c = new Campaign();
  c.homeCity = city;
  c.rand = rand;
  c.recordPrologue({ city: city.name, outcome: first.outcome!, recovered: SPOILS[first.outcome!],
    survivors: survivors.length, turns: first.turn });
  c.enlist(survivors.map(u => ({
    name: u.name, role: u.role, ...u.profile, stats: { ...u.stats, armour: 0 },
    health: u.health, aptitude: 1, build: 1, deeds: u.deeds,
    kit: { ...kitAfter(noKit(), u), armour: roleArmour(u.role) },
  })));
  const base = c.found(city, true);
  c.open(base).place("accessPoint", 0, 3, 3);
  c.settle(base);
  c.setResearch("debrief");
  c.advanceDays(1);
  c = reload(c);
  const team = c.staff.filter(p => c.canScavenge(p));
  expect(team.length).toBeGreaterThan(0);
  const call = { ...rollCall(c.ids.call++, base.id, c.time, rand), km: 2 };
  c.calls.push(call);
  c.respond(call.id, team.map(p => p.id), "foot");
  c.rand = () => 0;
  c.advanceDays(1);
  c = reload(c);
  expect(c.ambush?.call?.id).toBe(call.id);
  const fight = startAmbush(city, seed, team, call.place, { caller: call.caller, place: call.place, hours: 0.4 }).battle;
  playOut(fight, "cautious", rand);
  c.resolveAmbush({
    outcome: fight.outcome!, recovered: battleSpoils(fight, fight.outcome!, rand),
    people: fight.humans.filter(alive).map(u => ({ id: u.id, health: u.health })),
  });
  c = reload(c);
  c.rand = rand;
  c.advanceDays(1);
  expect(c.day).toBe(2);
  expect(c.runs).toHaveLength(0);
  expect(c.staff.length).toBeGreaterThan(0);
  expect(c.staff.every(p => !p.away)).toBe(true);
}, 15000);
