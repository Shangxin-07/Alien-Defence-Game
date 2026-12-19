import { expect, it } from "vitest";
import { firstAlert, incidents } from "../src/tactical/alerts";
import { opening, speaker } from "../src/tactical/opening";
import { guidedPrologue } from "../src/tactical/prologue";
import { CITIES } from "../src/geoscape/cities";
import { Campaign } from "../src/campaign/campaign";
import { decodeSave } from "../src/campaign/storage";

const fight = () => guidedPrologue(CITIES[0],23).battle;

it("prioritises a bleed and finds a usable kit, even when the paramedic is lost", () => {
  const b = fight();
  const [patient,backup,,medic] = b.humans;
  patient.wounds = 2;
  patient.health -= 6;
  b.rescue!.people[0].threatened = true;
  expect(incidents(b,[],0)[0].select).toBe(medic);
  medic.health = 0;
  expect(speaker(b,"Paramedic")).not.toBe(medic);
  expect(incidents(b,[],0)[0].select).toBeUndefined();
  backup.tools = medic.tools;
  const a = incidents(b,[],0);
  expect(a[0].select).toBe(backup);
  expect(a.map(x=>x.key)).toEqual(["bleed","danger","loss"]);
  expect(firstAlert(opening({encounters:["bleed"]}),a)?.key).toBe("danger");
  expect(firstAlert(opening({mode:"independent"}),a)).toBeUndefined();
  expect(firstAlert(opening({mode:"advisory"}),a)?.key).toBe("bleed");
});

it("distinguishes a sighting from a last known position", () => {
  const b = fight(), state = b.snapshot(), id = b.aliens[0].id;
  expect(incidents(b,[],0)).toEqual([]);
  state.inView = [id];
  state.lastSeen = [[id,{x:4,y:4}]];
  b.restore(state,1);
  expect(incidents(b,[],0).map(a=>a.key)).toEqual(["contact"]);
  state.inView = [];
  b.restore(state,1);
  expect(incidents(b,[],0).map(a=>a.key)).toEqual(["lost"]);
  b.abandon();
  expect(incidents(b,[],0)).toEqual([]);
});

it("uses actual damage, panic and reaction events and excludes ordinary shots", () => {
  const b = fight(), u = b.humans[0];
  const shot = {kind:"shot" as const, unit:u.id, from:u, to:u, seen:true, hit:null, plasma:false};
  expect(incidents(b,[shot],0)).toEqual([]);
  b.tally.panics++;
  const found = incidents(b,[{...shot,reflex:true},{kind:"damage",unit:u.id,amount:1,dead:false,out:false,stun:false}],0);
  expect(found.map(a=>a.key)).toEqual(["panic","reflex","injury"]);
  expect(incidents(b,[],1)).toEqual([]);
});

it("never recommends reloading an energy weapon", () => {
  const b = fight(), u = b.humans[0];
  u.ammo = 0;
  u.clips = 0;
  expect(incidents(b,[],0)[0].action).toContain("No spare");
  u.clips = 1;
  expect(incidents(b,[],0)[0].action).toContain("Reload");
  u.weapon = {...u.weapon!, heat:{shot:35,cool:35}};
  expect(incidents(b,[],0)).toEqual([]);
  u.overheated = true;
  expect(incidents(b,[],0)[0].key).toBe("heat");
});

it("remembers advice in order across campaign saves and accepts older checkpoints", () => {
  const c = new Campaign();
  c.startCity(CITIES[0]);
  c.guide.opening.encounters.push("reflex","contact","reflex");
  expect(decodeSave(JSON.stringify(c.save())).guide.opening.encounters).toEqual(["reflex","contact"]);
  expect(opening({mode:"guided"}).encounters).toEqual([]);
});
