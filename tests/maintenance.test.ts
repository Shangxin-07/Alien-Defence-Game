import { expect, it, vi } from "vitest";
import { PerspectiveCamera } from "three";
import { Campaign } from "../src/campaign/campaign";
import { decodeSave } from "../src/campaign/storage";
import { CITIES } from "../src/geoscape/cities";
import { pruneTeam } from "../src/ui/people";
import { TacMap } from "../src/tactical/map";
import { TacticalCamera } from "../src/tactical/camera";
import { BaseCamera } from "../src/base/baseCamera";

function ready() {
  const c = new Campaign();
  c.startCity(CITIES.find(city => city.name === "Perth")!);
  c.enlist([]);
  c.found(c.homeCity!, true);
  c.trust = 40;
  c.checkRecognition();
  c.recognitionPending = false;
  c.rand = () => .99;
  c.supplies.food = 500;
  return c;
}

it("drops casualties from another panel's selection before applying its team limit", () => {
  const c = ready();
  const team = new Set([c.staff[0].id]);
  const run = c.sendExpedition(c.bases[0].id, [...team]);
  c.advanceTo(run.arrive!);
  c.resolveAmbush({ outcome: "wiped", people: [] });
  const eligible = pruneTeam(c, { team, duty: "hunt", max: 1, showKit: false, changed() {} });
  expect(team.size).toBe(0);
  expect(eligible.has(c.staff[0].id)).toBe(true);
});

it("only primary clicks confirm base edits, and secondary clicks cancel", () => {
  const events = new Map<string, (event: Partial<PointerEvent>) => void>();
  const canvas = { addEventListener: events.set.bind(events), setPointerCapture() {},
    classList: { remove() {}, add() {} } } as unknown as HTMLElement;
  const camera = new BaseCamera(new PerspectiveCamera(), canvas);
  camera.onClick = vi.fn();
  camera.onCancel = vi.fn();
  for (const button of [0, 1, 2]) {
    for (const type of ["pointerdown", "pointerup", "pointerdown", "pointercancel"])
      events.get(type)!({ pointerId: 1, type, button });
  }
  expect(camera.onClick).toHaveBeenCalledTimes(1);
  expect(camera.onCancel).toHaveBeenCalledTimes(1);
});

it("rejects duplicate or inconsistent deployments before a fight can remove unrelated staff", () => {
  const c = ready();
  const id = c.staff[0].id;
  c.hire("Nurse");
  c.sendExpedition(c.bases[0].id, [id]);
  const save = c.save();
  const load = () => decodeSave(JSON.stringify(save));
  expect(load().staff).toHaveLength(2);
  save.runs![0].team.push(id);
  expect(load).toThrow(/assignment/);
  save.runs![0].team.pop();
  delete save.staff![0].away;
  expect(load).toThrow(/assignment/);
  save.staff![0].away = save.runs![0].id;
  save.staff![1].away = save.runs![0].id;
  expect(load).toThrow(/Missing deployment/);
});

function twoBases() {
  const c = ready();
  const id = c.staff[0].id;
  const run = c.sendExpedition(c.bases[0].id, [id]);
  c.advanceTo(run.arrive!);
  c.resolveAmbush({ outcome: "fled", rescued: 5, civilianDeaths: 1, people: [{ id, health: 30 }] });
  c.found(c.town!, true);
  return c;
}

it("keeps a transfer off both rosters until the road trip ends, including across saves", () => {
  const c = twoBases();
  const id = c.staff[0].id;
  const [home, branch] = c.bases;
  c.advanceDays(5);
  c.transfer(id, branch.id);
  const end = c.time + c.regionalETA(home.id) * 3600000;
  c.advanceTo(end - 1);
  const copy = decodeSave(JSON.stringify(c.save()));
  expect(copy.canScavenge(copy.staff[0])).toBe(false);
  expect(copy.checkExpedition(branch.id, [id])).toBeTruthy();
  expect(() => copy.transfer(id, home.id)).toThrow(/deployed/);
  copy.advanceTo(end);
  expect(copy.checkExpedition(branch.id, [id])).toBeNull();
  copy.transfer(id, home.id);
  expect(copy.canScavenge(copy.staff[0])).toBe(false);
  copy.advanceTo(end + copy.regionalETA(home.id) * 3600000);
  expect(copy.canScavenge(copy.staff[0])).toBe(true);
});

it("keeps trust, rescue offers and the town location separate across saves", () => {
  const c = twoBases();
  expect(c.trust).toBe(40);
  expect(c.region.trust).toBe(5);
  expect(c.candidates[0].regional).toBe(true);
  expect(c.trustLog).toHaveLength(0);
  const data = c.save();
  data.region!.town!.lon += .01;
  data.bases[1].lon = data.region!.town!.lon;
  const copy = decodeSave(JSON.stringify(data));
  expect(copy.town).toEqual(data.region!.town);
  expect(copy.region.trust).toBe(5);
});

it("applies the same infestation penalty when a regional team leaves", () => {
  const c = twoBases();
  c.region.threat.areas[0].activity = 100;
  c.advanceDays(5);
  expect(c.region.kind).toBe("infestation");
  const run = c.sendExpedition(c.bases[0].id, [c.staff[0].id]);
  c.advanceTo(run.arrive!);
  c.region.threat.areas[0].activity = 55;
  c.fleeAmbush();
  expect(c.region.threat.areas[0].activity).toBe(67);
  expect(c.trustLog).toHaveLength(0);
});

it("does not promise the same bed twice or count beds at a different base", () => {
  const c = twoBases();
  const p = c.hire("Nurse");
  c.pledges.push({ person: p.id, wants: "bed", amount: 0, due: 20 });
  const stats = c.bases.map(b => b.layout.stats());
  for (const [i,b] of c.bases.entries()) vi.spyOn(b.layout, "stats").mockImplementation(() =>
    ({ ...stats[i], capacity: { ...stats[i].capacity, crew: i ? 5 : 1 } }));
  c.advanceDays(1);
  expect(c.pledges).toHaveLength(1);
  c.transfer(p.id, c.bases[1].id);
  c.advanceDays(1);
  expect(c.pledges).toHaveLength(0);
});


it("keeps a tactical secondary tap distinct from a drag or pinch", () => {
  const events = new Map<string, (event: Partial<PointerEvent>) => void>();
  const canvas = { addEventListener: events.set.bind(events), setPointerCapture() {},
    classList: { remove() {}, add() {} } } as unknown as HTMLElement;
  const camera = new TacticalCamera(new PerspectiveCamera(), canvas);
  camera.onClick = vi.fn();
  camera.onTurn = vi.fn();
  const emit = (type: string, pointerId = 1, clientX = 0) =>
    events.get(type)!({ type, pointerId, button: 2, buttons: 2, clientX, clientY: 0 });
  emit("pointerdown");
  emit("pointerup");
  emit("pointerdown");
  emit("pointermove", 1, 50);
  emit("pointerup");
  emit("pointerdown");
  emit("pointerdown", 2, 20);
  emit("pointermove", 2, 40);
  emit("pointerup", 2);
  emit("pointerup");
  expect(camera.onTurn).toHaveBeenCalledTimes(1);
  expect(camera.onClick).not.toHaveBeenCalled();
});

it("agrees on line of sight and projectile traversal across levels, corners and slabs", () => {
  const m = new TacMap(6, 6, 3, -1);
  for (let i = 0; i < m.thing.length; i++) {
    m.thing[i] = i % 7 === 0 ? "door" : i % 5 === 0 ? "wall" : "none";
    m.ground[i] = i >= 72 && i % 3 ? "air" : "floor";
  }
  for (let i = 0; i < m.thing.length; i++) for (let j = 0; j < m.thing.length; j++) {
    const a = m.at(i), b = m.at(j);
    const path = m.line(a, b);
    const blocked = path.some((p, k) => p.slab || (k > 0 && k < path.length - 1 && m.stops(p)));
    if (m.clearLine(a, b) === blocked) throw Error(JSON.stringify({ a, b, path }));
  }
});

it("loads earlier regional saves with a branch and no town or trust fields", () => {
  const c = twoBases();
  const data = c.save();
  for (const field of ["town", "trust", "localAid", "rescuesSinceVolunteer"]) Reflect.deleteProperty(data.region!, field);
  const restored = decodeSave(JSON.stringify(data));
  expect(restored.trust).toBe(c.trust);
  expect(restored.region.trust).toBe(0);
  expect(restored.town).toEqual(c.town);
  expect(restored.bases[1].id).toBe(c.bases[1].id);
});

it("sends new town volunteers to the branch and charges civilian losses to the town", () => {
  const c = twoBases();
  c.advanceDays(5);
  c.region.kind = "evacuation";
  const id = c.staff[0].id;
  const run = c.sendExpedition(c.bases[0].id, [id]);
  c.advanceTo(run.arrive!);
  c.resolveAmbush({ outcome: "fled", rescued: 5, civilianDeaths: 7, people: [{ id, health: 30 }] });
  expect(c.region.trust).toBe(4);
  expect(c.trust).toBe(40);
  const volunteer = c.candidates.at(-1)!;
  expect(c.accept(volunteer.id).base).toBe(c.bases[1].id);
});
