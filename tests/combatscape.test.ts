import { bearing, stepPitch } from "../src/tactical/sound";
import { arrivalIntel, budgetColor } from "../src/tactical/intel";
import { PointLight, SpotLight } from "three";
import { Atmosphere, weather } from "../src/tactical/atmosphere";
import { Battle } from "../src/tactical/battle";
import { doorway, wallPanel, streetProp, figure, furniture, storefront } from "../src/tactical/models";
import { RACES } from "../src/tactical/aliens";
import { Motion } from "../src/tactical/motion";
import { Color, InstancedMesh, Matrix4, Scene, Texture, Vector3 } from "three";
import { expect, it } from "vitest";
import { buildCity, CITY_STYLES } from "../src/tactical/cityMap";
import { strike } from "../src/tactical/terrain";
import { TacMap } from "../src/tactical/map";
import { prologueCity, startPrologue, unitLook } from "../src/tactical/prologue";
import { TacticalView } from "../src/tactical/view";

function scene() {
  const view = new TacticalView(new Scene());
  const map = new TacMap(5, 5);
  map.ground.fill("floor");
  map.thing[map.idx(2, 3)] = "wall";
  map.thing[map.idx(3, 2)] = "door";
  view.build(map, CITY_STYLES.temperate, []);
  const batches: InstancedMesh[] = [];
  view.root.traverse(o => { if (o instanceof InstancedMesh) batches.push(o); });
  return { view, map, batches };
}

it("cuts away the foreground wall without changing the map, and restores it on rotation", () => {
  const { view, map, batches } = scene();
  const u = { ...startPrologue(prologueCity(7), 7).battle.humans[0], x: 2, y: 2, z: 0 };
  view.addUnit(u, unitLook(u));
  const wall = batches.find(b => b.name === "wall")!;
  const matrix = new Matrix4();
  view.update(0, new Vector3(0, 10, 10));
  wall.getMatrixAt(0, matrix);
  expect(matrix.elements[5]).toBeLessThan(.5);
  expect(map.thing[map.idx(2, 3)]).toBe("wall");
  view.update(0, new Vector3(0, 10, -10));
  wall.getMatrixAt(0, matrix);
  expect(matrix.elements[5]).toBe(1);
});

it("leaves the floor intact when a door opens", () => {
  const { view, map, batches } = scene();
  const floor = batches.find(b => b.count === map.plane)!;
  const before = floor.instanceMatrix.array.slice();
  view.openDoor({ x: 3, y: 2 });
  expect(floor.instanceMatrix.array).toEqual(before);
  const door = batches.find(b => b.name === "door")!;
  expect(door.instanceMatrix.array[0]).toBeCloseTo(0);
  expect(Math.abs(door.instanceMatrix.array[2])).toBeCloseTo(1);
  expect(door.instanceMatrix.array[12]).toBeCloseTo(.608);
});

it("draws the route even after an empty preview and clears the destination afterwards", () => {
  const { view, batches } = scene();
  view.showPath([], true);
  const markers = batches.find(m => m.geometry.type === "CircleGeometry")!;
  markers.computeBoundingSphere();
  view.showPath([{ x: 2, y: 1 }, { x: 2, y: 0 }], true);
  expect(markers.count).toBe(2);
  expect(markers.frustumCulled).toBe(false);
  const destination = view.root.children.find(o => o.visible && o.position.y === .082)!;
  expect(destination.position.z).toBe(-2);
  view.showPath([], true);
  expect(destination.visible).toBe(false);
});

it("moves feet independently, bends at the knee and recovers from a hit", () => {
  const motion = new Motion(null, 0);
  const feet = motion.root.children.filter(p => p.name === "foot");
  motion.update(.035, .25);
  expect(feet[0].position.y).toBeGreaterThan(feet[1].position.y);
  motion.update(.07, .75);
  expect(feet[1].position.y).toBeGreaterThan(feet[0].position.y);
  motion.stance(true, false);
  motion.update(.25, 1);
  expect(motion.torso.position.y).toBeLessThan(.35);
  expect(feet.every(f => f.position.y > 0)).toBe(true);
  motion.hit();
  motion.update(.06, 1);
  expect(motion.torso.rotation.z).not.toBe(0);
  motion.update(.3, 1);
  expect(Math.abs(motion.torso.rotation.z)).toBe(0);
});

it("keeps furniture, shopfronts and species geometry finite and distinct", () => {
  const geometries = [
    ...Object.values(RACES).map(r => figure(r.id, r.look, false)),
    furniture("sofa"), furniture("desk"), furniture("shelves"), storefront(true, 1),
  ];
  for (const g of geometries) {
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y).toBeGreaterThan(0);
    expect(g.attributes.position.count).toBe(g.attributes.color.count);
  }
  expect(new Set(geometries.slice(0, 3).map(g => g.boundingBox!.max.y)).size).toBe(3);
  const gait = Object.values(RACES).map(r => {
    const rig = new Motion(r.id, 0);
    rig.update(.035, .25);
    return rig.torso.rotation.x;
  });
  expect(gait[2]).toBeLessThan(gait[0]);
});

it("keeps weather out of interiors and selects precipitation by climate", () => {
  expect(weather("desert", 1)).toBe("dust");
  expect(weather("tundra", 1)).toBe("snow");
  expect(weather("jungle", 1)).toBe("rain");
  const map = new TacMap(4, 4);
  map.ground.fill("floor");
  const air = new Atmosphere(map, "jungle", 1, new Texture());
  air.update(.1);
  for (const obj of air.root.children) {
    expect((obj as InstancedMesh).geometry.attributes.position.count).toBe(0);
  }
  air.dispose();
});

it("retains damage after another object breaks and keeps unseen hits quiet", () => {
  const { view, map } = scene();
  const battle = new Battle(map, []);
  battle.visible.fill(1);
  const doorColor = () => {
    view.fog(battle);
    const color = new Color();
    (view.root.getObjectByName("door") as InstancedMesh).getColorAt(0, color);
    return color.r;
  };
  const initial = doorColor();
  const count = view.root.children.length;
  view.wreck({ kind: "wreck", at: { x: 3, y: 2 }, amount: 15, broke: false,
    thing: "door", look: null, ground: "floor", seen: false, was: "Door", tough: 1 });
  expect(view.root.children.length).toBe(count);
  const damaged = doorColor();
  expect(damaged).toBeLessThan(initial);
  view.wreck({ kind: "wreck", at: { x: 2, y: 3 }, amount: 100, broke: true,
    thing: "none", look: null, ground: "rubble", seen: true, was: "Wall", tough: 2 });
  expect(doorColor()).toBeCloseTo(damaged);
  view.update(1.2, new Vector3(0, 8, 8));
  expect(view.root.children.length).toBe(count);
  expect(map.wear.every(w => w === 0)).toBe(true);
  expect(map.thingAt(2, 3)).toBe("wall");
});

it("rotates the sound field and gives unseen steps only a rough bearing", () => {
  expect(bearing(6, 0, 0, false)).toBeCloseTo(-bearing(6, 0, 180, false));
  expect(bearing(4, 2, 0, true)).toBe(bearing(17, -8, 0, true));
  expect(bearing(0, 2, 0, true)).toBe(0);
  expect(stepPitch("rubble")).not.toBe(stepPitch("floor"));
  expect(stepPitch("road", "shade")).not.toBe(stepPitch("road", "brute"));
});

it("projects facing and cover without exposing unseen contacts or moving the unit", () => {
  const p = startPrologue(prologueCity(7), 7);
  const u = { ...p.battle.humans[0], x: 1, y: 2, z: 0, facing: 0 };
  const a = { ...p.battle.aliens[0], x: 4, y: 2, z: 0 };
  const m = new TacMap(6, 6);
  m.thing[m.idx(2,1)] = "cover";
  const b = new Battle(m, [u,a]);
  const path = [{ x: 2, y: 2 }];
  const preview = arrivalIntel(b, u, path);
  expect(preview.cover).toHaveLength(1);
  expect(preview.at.facing).toBe(2);
  expect(u.x).toBe(1);
  expect(u.facing).toBe(0);
  expect(b.canSee(preview.at, a)).toBe(true);
  expect(preview.contacts).toEqual([]);
  expect(budgetColor(15, 60, 15)).not.toBe(budgetColor(14, 60, 15));
  expect(budgetColor(30, 60, null)).not.toBe(budgetColor(29, 60, null));
});

it("casts shadows at night and clears temporary lighting on rebuild", () => {
  const s = new Scene(), view = new TacticalView(s), m = new TacMap(6, 6);
  view.build(m, CITY_STYLES.temperate, [{x: 1, y: 2}]);
  const lamp = s.children.find(o => o instanceof SpotLight) as SpotLight;
  const impact = s.children.find(o => o instanceof PointLight) as PointLight;
  view.showGrid(true);
  view.update(.01, new Vector3(0, 8, 6));
  expect(lamp.castShadow).toBe(true);
  expect(lamp.intensity).toBeGreaterThan(0);
  view.tracer({x:1, y:2}, {x:3, y:2}, true, false);
  expect(impact.intensity).toBeGreaterThan(0);
  view.update(.5, new Vector3(0, 8, 6));
  expect(impact.intensity).toBe(0);
  view.build(m, CITY_STYLES.temperate, [], "day");
  expect(lamp.intensity).toBe(0);
});

it("projects sight through a door opened en route without changing the live map", () => {
  const p = startPrologue(prologueCity(7), 7);
  const u = { ...p.battle.humans[0], x: 3, y: 1, z: 0, facing: 4 };
  const a = { ...p.battle.aliens[0], x: 4, y: 2, z: 0 };
  const m = new TacMap(6, 6);
  m.thing[m.idx(3,2)] = "door";
  const b = new Battle(m, [u, a]);
  b.restore({ ...b.snapshot(), inView: [a.id] }, 7);
  const path = [{x:3,y:2}, {x:2,y:3}, {x:1,y:3}, {x:2,y:2}];
  const preview = arrivalIntel(b, u, path);
  expect(b.canSee(preview.at, a)).toBe(false);
  expect(preview.contacts.map(c => c.id)).toEqual([a.id]);
  expect(b.map.thingAt(3,2)).toBe("door");
});

it("keeps a standing figure below the lintel and a saloon inside six tiles", () => {
  const size = (g: ReturnType<typeof figure>) => {
    g.computeBoundingBox();
    const extent = g.boundingBox!.getSize(new Vector3());
    g.dispose();
    return extent;
  };
  const door = size(doorway(false, 2.02));
  expect(door.y).toBeGreaterThan(1.42);
  expect(door.z).toBeLessThan(.16);
  expect(size(wallPanel("#888888", 2.02, 10)).z).toBeLessThan(.2);
  const car = size(streetProp("car", "#555555", 1, 1));
  expect(car.x).toBeGreaterThan(2.8);
  expect(car.x).toBeLessThan(3);
  expect(car.z).toBeGreaterThan(1.45);
  expect(car.z).toBeLessThan(2);
});

it("parks one solid vehicle across six tiles and shares damage through a rewind", () => {
  const { map } = buildCity(42, CITY_STYLES.temperate);
  const cars = new Set(map.vehicles.values());
  expect(cars.size).toBeGreaterThan(0);
  for (const tiles of cars) {
    expect(tiles).toHaveLength(6);
    for (const i of tiles) {
      const {x,y} = map.at(i);
      expect(map.walkable(x,y)).toBe(false);
      expect(map.vehicle(i)).toBe(tiles);
    }
  }
  const tiles = [...cars].find(t => map.look[t[0]] === "car")!;
  const b = new Battle(map, []);
  const snap = b.snapshot();
  strike(map, tiles[1], 20, 1);
  expect(tiles.every(i => map.wear[i] === 20)).toBe(true);
  strike(map, tiles[4], 25, 1);
  expect(tiles.every(i => map.look[i] === "wreck")).toBe(true);
  strike(map, tiles[2], 90, 1);
  expect(tiles.every(i => map.thing[i] === "none" && !map.vehicle(i))).toBe(true);
  b.restore(snap, 1);
  expect(tiles.every(i => map.vehicle(i) === tiles && map.look[i] === "car")).toBe(true);
});
