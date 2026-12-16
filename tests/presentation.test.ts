import { describe, it, expect } from "vitest";
import { Scene, Sprite, Texture, Vector3 } from "three";
import { Aftermath } from "../src/tactical/aftermath";
import { Battle, BattleEvent } from "../src/tactical/battle";
import { CITY_STYLES } from "../src/tactical/cityMap";
import { TacMap } from "../src/tactical/map";
import { flyover, trackRun } from "../src/tactical/moments";
import { TacticalView } from "../src/tactical/view";

describe("action camera", () => {
  it("hands off at the same focus, zoom and bearing in either direction", () => {
    const frame = {x:7, z:-8, distance:18, yaw:73};
    expect(flyover(7,-8,18,73,1,true)).toEqual(frame);
    expect(flyover(7,-8,18,73,0,false)).toEqual(frame);
    expect(flyover(7,-8,18,73,0,true).distance).toBeGreaterThan(30);
    expect(flyover(7,-8,18,73,1,false).yaw).toBeGreaterThan(73);
  });

  it("tracks a visible run without anticipating hidden steps or another unit", () => {
    const step = {kind:"move",unit:1,facing:0,to:{x:3,y:4},seen:true} as const;
    expect(trackRun([step,step,{kind:"door",at:step.to},step],1)).toBe(true);
    expect(trackRun([step,step,{...step,seen:false}],1)).toBe(false);
    expect(trackRun([step,step,{...step,unit:2}],1)).toBe(false);
  });
});

const wreck: Extract<BattleEvent,{kind:"wreck"}> = {
  kind:"wreck", at:{x:3,y:3}, amount:24, broke:true, thing:"none", look:null,
  ground:"rubble", seen:true, was:"Crate", tough:0,
};

function room() {
  const map = new TacMap(7,7);
  map.ground.fill("floor");
  map.look[map.idx(3,3)] = "crate";
  map.thing[map.idx(3,3)] = "cover";
  const art = new Aftermath(p => new Vector3(p.x,0,p.y),new Texture());
  return {map,art};
}

describe("battlefield history", () => {
  it("keeps tracks on soft surfaces and makes blood opt-in", () => {
    const {map,art} = room();
    const p = {x:1,y:1};
    art.step(map,p,0,true,"rain");
    expect(art.root.children).toHaveLength(0);
    map.ground[map.idx(1,1)] = "yard";
    art.step(map,p,0,true,"rain");
    expect(art.root.children.map(g=>g.name)).toEqual(["footprints"]);
    art.blood = true;
    art.beginRound(2);
    art.step(map,p,1,true,"clear");
    art.step(map,p,1,true,"clear");
    expect(art.root.children.map(g=>g.name)).toEqual(["footprints","blood"]);
    art.rewind(2);
    expect(art.root.children.map(g=>g.name)).toEqual(["footprints"]);
    art.rewind(1);
    expect(art.root.children).toHaveLength(0);
  });

  it("spreads to nearby fuel, leaves smoke, respects fog and never changes the rules map", () => {
    const {map,art} = room();
    map.thing[map.idx(4,3)] = "wall";
    art.wreck(map,{...wreck,seen:false});
    expect(art.root.children).toHaveLength(0);
    art.wreck(map,wreck);
    const visible = new Uint8Array(map.plane);
    art.visibility(map,visible,0);
    expect(art.root.children.every(o=>!o.visible)).toBe(true);
    art.visibility(map,visible.fill(1),0);
    const fires = art.root.children.filter(o=>o.name==="embers");
    expect(fires).toHaveLength(3);
    expect(fires.every(o=>o.position.x!==4)).toBe(true);
    art.update(.1,map,false);
    expect(fires.filter(g=>g.children[0].visible)).toHaveLength(1);
    art.update(4,map,false);
    expect(fires.every(g=>g.children[0].visible)).toBe(true);
    art.update(13,map,false);
    expect(fires[0].children[0].visible).toBe(false);
    expect(fires[0].children[1].visible).toBe(true);
    art.update(18,map,false);
    expect(fires.every(g=>g.children.every(s=>!s.visible))).toBe(true);
    expect(map.thing[map.idx(3,3)]).toBe("cover");
    expect(art.root.getObjectByName("overturned")).toBeDefined();
    expect(art.root.children.filter(o=>o.name==="scorch")).toHaveLength(3);
    art.visibility(map,visible,1);
    expect(art.root.children.every(o=>!o.visible)).toBe(true);
    art.rewind(1);
    expect(art.root.children).toHaveLength(0);
  });

  it("preserves prints and debris through a second scene rebuild", () => {
    const {map} = room();
    map.ground[map.idx(1,1)] = "road";
    const b = new Battle(map,[]);
    b.visible.fill(1);
    const view = new TacticalView(new Scene());
    view.build(map,CITY_STYLES.temperate,[],"day","ice");
    view.sync(b);
    view.tracks({x:1,y:1},2,false);
    view.wreck(wreck);
    view.wreck({...wreck,at:{x:2,y:2},was:"Wall",tough:2});
    view.fog(b);
    for (const name of ["footprints","scorch","overturned"]) {
      expect(view.root.getObjectByName(name)?.visible).toBe(true);
    }
    expect(view.root.getObjectByName("embers")!.children[1]).toBeInstanceOf(Sprite);
  });
});
