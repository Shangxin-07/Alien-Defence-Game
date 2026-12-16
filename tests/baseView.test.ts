import { describe, expect, it } from "vitest";
import { Box3, Scene } from "three";
import { Resident, stationStaff } from "../src/base/activity";
import { BaseView } from "../src/base/baseView";
import { furnish } from "../src/base/furnish";
import { BaseLayout, Item } from "../src/base/layout";
import { RoomId, ROOMS } from "../src/base/rooms";

function item(type: RoomId,x=0,y=0,level=0,workLeft=0): Item {
  return {uid:1,type,x,y,level,w:ROOMS[type].w,h:ROOMS[type].h,workLeft};
}
function layout(...items: Item[]) {
  return BaseLayout.load({day:0,funds:0,items:items.map((a,i)=>({...a,uid:i+1}))});
}
const staff: Resident[] = [
  {id:1,name:"A",duty:"building"}, {id:2,name:"B",duty:"research"},
  {id:3,name:"C",duty:"recovery"}, {id:4,name:"D",duty:"rest"},
];

describe("base activity", () => {
  it("shows the actual builder on an accessible job, then returns them to standby", () => {
    const b = layout(item("lift"),item("lab",5,5,1,20),item("tunnel",1,0,0,1));
    b.setCrew([{id:1,skill:1}]);
    const people = stationStaff(b,staff);
    expect(people.get(3)).toEqual([staff[0]]);
    expect(people.has(2)).toBe(false);
    expect(people.get(1)).toHaveLength(3);
    b.workDay();
    expect(stationStaff(b,staff).get(1)?.[0].duty).toBe("standby");
    expect(staff[0].duty).toBe("building");
  });

  it("uses powered rooms and never duplicates a resident", () => {
    const b = layout(item("lift",3,3),item("lift",3,3,1),item("generator",1,2,1),
      item("lab",1,2),item("medbay",3,2),item("quarters",3,4),item("lab",6,6));
    const people = stationStaff(b,staff);
    expect(people.get(4)).toEqual([staff[1]]);
    expect(people.get(5)).toEqual([staff[2]]);
    expect(people.get(6)).toEqual([staff[3]]);
    expect(people.has(7)).toBe(false);
    expect([...people.values()].flat()).toHaveLength(4);
    expect(stationStaff(BaseLayout.starter("city"),staff).get(1)).toHaveLength(4);
  });

  it("keeps fittings in the footprint, including rotated rooms", () => {
    for (const def of Object.values(ROOMS)) {
      if (def.detritus && !def.owned) continue;
      const a = {...item(def.id),w:def.h,h:def.w};
      const room = furnish(a,"online",1,[],[]);
      const bounds = new Box3().setFromObject(room);
      expect(bounds.min.x,def.id).toBeGreaterThanOrEqual(-a.w/2);
      expect(bounds.max.x,def.id).toBeLessThanOrEqual(a.w/2);
      expect(bounds.min.z,def.id).toBeGreaterThanOrEqual(-a.h/2);
      expect(bounds.max.z,def.id).toBeLessThanOrEqual(a.h/2);
    }
  });

  it("stops machinery without power and releases animation callbacks on a level change", () => {
    const ticks: ((t:number)=>void)[] = [];
    furnish(item("radar"),"unpowered",1,[],ticks);
    expect(ticks).toHaveLength(0);
    const view = new BaseView(new Scene(),{surface:"green",street:"grey",rock:"grey",grid:"white",build:"orange",alert:"red",ok:"green"});
    const b = BaseLayout.starter("remote");
    view.rebuild(b,0,stationStaff(b,staff));
    const cage = view.root.getObjectByName("lift cage")!;
    const arm = view.root.getObjectByName("arm")!;
    const before = [cage.position.y,arm.rotation.x];
    view.update(.4);
    expect(cage.position.y).not.toBe(before[0]);
    expect(arm.rotation.x).not.toBe(before[1]);
    view.rebuild(b,1);
    const y = cage.position.y;
    view.update(.5);
    expect(cage.position.y).toBe(y);
    expect(view.root.getObjectByName("arm")).toBeUndefined();
  });
});
