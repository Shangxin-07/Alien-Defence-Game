import { Atmosphere, weather } from "../src/tactical/atmosphere";
import { Battle } from "../src/tactical/battle";
import { figure, furniture, storefront } from "../src/tactical/models";
import { RACES } from "../src/tactical/aliens";
import { Motion } from "../src/tactical/motion";
import { Color, InstancedMesh, Matrix4, Scene, Texture, Vector3 } from "three";
import { expect, it } from "vitest";
import { CITY_STYLES } from "../src/tactical/cityMap";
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
  expect(door.instanceMatrix.array[0]).toBeCloseTo(.12);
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
