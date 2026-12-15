import { InstancedMesh, Matrix4, Scene, Vector3 } from "three";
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
  const wall = batches.find(b => b.count === 1 && b.name !== "door")!;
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
