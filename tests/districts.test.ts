import { describe, expect, it } from "vitest";
import { Scene, Vector3 } from "three";
import { DISTRICTS, District, districtFor } from "../src/tactical/district";
import { buildCity, CITY_STYLES } from "../src/tactical/cityMap";
import { Battle } from "../src/tactical/battle";
import { Motion } from "../src/tactical/motion";
import { TacMap } from "../src/tactical/map";
import { appearance, figure, furniture, furnitureAt } from "../src/tactical/models";
import { retreat, returnRoute, withinHelp } from "../src/tactical/rescue";
import { prologueCity, startPrologue } from "../src/tactical/prologue";
import { TacticalView } from "../src/tactical/view";

describe("mission districts", () => {
  it("matches campaign locations and keeps unnamed sightings deterministic", () => {
    expect(districtFor("Supermarkets", 2)).toBe("market");
    expect(districtFor("Pharmacies and clinics", 3)).toBe("hospital");
    expect(districtFor("Garage", 5)).toBe("works");
    expect(districtFor("Station Road", 711)).toBe(districtFor("Station Road", 711));
  });

  for (const kind of Object.keys(DISTRICTS) as District[]) it("connects and furnishes " + kind, () => {
    const props = new Set<string>();
    for (const seed of [1,7,42,2026,33577]) {
      const { map, alienStart, humanStart } = buildCity(seed,CITY_STYLES.temperate,kind);
      expect(map.cutOff(alienStart)).toHaveLength(0);
      expect(humanStart).toHaveLength(4);
      expect(map.clone().district).toBe(kind);
      map.look.forEach((look,i) => {
        if (!look) return;
        const prop = furnitureAt(map,i);
        if (prop) props.add(prop);
      });
    }
    expect(props.has(DISTRICTS[kind].prop)).toBe(true);
    const model = furniture(DISTRICTS[kind].prop);
    model.computeBoundingBox();
    expect(model.boundingBox!.max.y).toBeGreaterThan(.3);
    model.dispose();
  });
});

it.each(["killed", "captured", "fled"] as const)("resolves civilian safety when the outcome is %s", outcome => {
  const { battle } = startPrologue(prologueCity(3), 3);
  const statuses = ["sheltering", "fleeing", "guided", "safe"] as const;
  battle.rescue = {
    pickup: { x: 1, y: 1 },
    people: statuses.map((status, i) => ({ status, x: 4 + i, y: 4, injured: i === 0 })),
  };
  if (outcome === "fled") battle.abandon();
  else {
    const alien = battle.aliens[0];
    if (outcome === "killed") alien.health = 0;
    else alien.stun = alien.health + 100;
    battle.endTurn();
  }
  expect(battle.outcome).toBe(outcome);
  expect(battle.rescue.people.map(c => c.status)).toEqual(outcome === "fled" ? statuses : statuses.map(() => "safe"));
});

it("helps a survivor on approach, evacuates and restores the original position on rewind", () => {
  const p = startPrologue(prologueCity(3),3);
  const h = {...p.battle.humans[0], x:1, y:2};
  const a = {...p.battle.aliens[0], x:28, y:28};
  const b = new Battle(new TacMap(30,30),[h,a]);
  b.rescue = {pickup:{x:1,y:2}, people:[{x:4,y:2,injured:true,status:"sheltering"}]};
  const snap = b.snapshot();
  b.move(h.id,{x:3,y:2});
  expect(b.rescue.people[0].status).toBe("guided");
  const fork = b.fork(22);
  expect(fork.endTurn().some(e => e.kind === "civilian" && e.safe)).toBe(true);
  expect(fork.rescue!.people[0].status).toBe("safe");
  expect(b.rescue.people[0].status).toBe("guided");
  b.restore(snap,2);
  expect(b.rescue.people[0]).toMatchObject({x:4,y:2,status:"sheltering"});
  expect(b.units).toHaveLength(2);
});

it("keeps evacuees behind solid corners and prevents escape through a closed door", () => {
  const map = new TacMap(7,5);
  const person = {x:2,y:2,injured:false,status:"sheltering" as const};
  const next = retreat(map, person, {x:1,y:2}, []);
  expect(next?.x).toBe(3);
  for (let y=0; y<5; y++) map.thing[map.idx(3,y)] = "wall";
  map.thing[map.idx(3,2)] = "door";
  expect(returnRoute(map,person,{x:5,y:2})).toHaveLength(0);
  expect(withinHelp(map,person,{x:3,y:3})).toBe(false);
  map.thing[map.idx(3,2)] = "open";
  expect(returnRoute(map,person,{x:5,y:2})).toHaveLength(3);
});

it("uses stable faces, shows armour and keeps the limp and glance cosmetic", () => {
  const p = startPrologue(prologueCity(10),10);
  const h = p.battle.humans[0];
  expect(appearance(h.name)).toEqual(appearance(h.name));
  expect(appearance("Jo")).not.toEqual(appearance("Rae"));
  const body = figure(null,"#657587",false,h);
  const plain = figure(null,"#657587",false,{...h,worn:null});
  expect(body.attributes.position.count).toBeGreaterThan(plain.attributes.position.count);
  body.dispose();
  plain.dispose();
  const injured = new Motion(null,0), healthy = new Motion(null,0);
  injured.condition(.45,20,true);
  injured.update(.1,.25);
  healthy.update(.1,.25);
  expect(injured.torso.position.y).toBeLessThan(healthy.torso.position.y);
  const facing = h.facing;
  const view = new TacticalView(new Scene());
  view.build(p.battle.map,p.style,p.lights);
  view.addUnit(h,"#445566");
  view.sync(p.battle);
  view.notice({...h,x:h.x+1});
  view.update(.15,new Vector3(6,10,6));
  expect(h.facing).toBe(facing);
  expect(view.root.getObjectByName("head")).toBeDefined();
  view.clearUnits();
  expect(view.root.getObjectByName("survivor")).toBeUndefined();
});

it("marks a report without revealing an unseen civilian and clears the marker", () => {
  const p = startPrologue(prologueCity(3),3,"hospital");
  const b = p.battle;
  const world = new TacticalView(new Scene());
  world.build(b.map,p.style,p.lights);
  b.visible.fill(0);
  world.sync(b);
  const survivor = world.root.getObjectByName("survivor")!.parent!;
  expect(survivor.visible).toBe(false);
  world.markReport(b.rescue!.people[0]);
  const marker = world.root.getObjectByName("civilian-report")!;
  expect(marker.visible).toBe(true);
  expect(survivor.visible).toBe(false);
  world.update(4.1,new Vector3(3,10,5));
  expect(marker.visible).toBe(false);
});

it("keeps the pavement passable and bends diagonal steps around the lamp", () => {
  const map = new TacMap(8,8);
  const lamp = {x:2,y:2};
  map.ground[map.idx(2,2)] = "pavement";
  const view = new TacticalView(new Scene());
  view.build(map,CITY_STYLES.temperate,[lamp],"night");
  const pole = view.root.getObjectByName("streetlamp")!.position;
  const center = view.world(lamp);
  expect(pole.x - center.x).toBeCloseTo(.5);
  expect(pole.z - center.z).toBeCloseTo(.5);
  expect(map.walkable(2,2)).toBe(true);
  const c = {x:1,y:2,injured:false,status:"guided" as const};
  expect(returnRoute(map,c,{x:3,y:2})).toContainEqual(expect.objectContaining(lamp));
  const b = new Battle(map,[]);
  b.rescue = {pickup:{x:5,y:5},people:[{...c,x:2}]};
  view.sync(b);
  const person = view.root.getObjectByName("survivor")!.parent!;
  expect(person.position.distanceTo(pole)).toBeCloseTo(Math.SQRT1_2);
  view.civilianStep({kind:"civilian",index:0,to:{x:3,y:3},visible:true,safe:false});
  const camera = new Vector3(0,10,10);
  for (let i=0; i<10; i++) {
    view.update(.014,camera);
    expect(person.position.distanceTo(pole)).toBeGreaterThan(.4);
  }
  expect(person.position.distanceTo(view.world({x:3,y:3}))).toBeLessThan(.001);
});
