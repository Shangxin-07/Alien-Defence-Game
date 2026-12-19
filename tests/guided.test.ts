import { expect, it } from "vitest";
import { guidedPrologue } from "../src/tactical/prologue";
import { CITIES } from "../src/geoscape/cities";
import { current, facingTarget, firstMove, pointPerson, opening, record, rescueMove, steps, suitableOpening } from "../src/tactical/opening";
import { Campaign } from "../src/campaign/campaign";
import { decodeSave } from "../src/campaign/storage";

it("keeps skipped and completed lessons distinct through a checkpoint", () => {
  const c = new Campaign();
  c.startCity(CITIES[0]);
  const o = c.guide.opening;
  o.seed = 0;
  expect(current(o)).toBe("select");
  record(o,"select");
  record(o,"camera",true);
  expect(record(o,"select")).toBe(false);
  const restored = decodeSave(JSON.stringify(c.save())).guide.opening;
  expect(restored).toEqual(o);
  expect(current(restored)).toBe("move");
  for (const step of steps) record(restored,step);
  expect(current(restored)).toBeUndefined();
  expect(restored.learned).not.toContain("camera");
  for (const mode of ["independent","advisory"] as const) expect(current(opening({mode}))).toBeUndefined();
});

it("allows the guided route, shot reserve, turn and rescue on the first turn across cities", () => {
  for (let seed = 0; seed < 60; seed++) {
    const b = guidedPrologue(CITIES[seed % CITIES.length],seed).battle;
    expect(suitableOpening(b), "layout " + seed).toBe(true);
    const officer = pointPerson(b)!, medic = b.humans[3];
    const tile = firstMove(b,officer)!;
    expect(b.move(officer.id,tile).some(e => e.kind === "move")).toBe(true);
    const held = b.shotTu(officer,"snap");
    const face = facingTarget(b,officer,held)!;
    expect(b.face(officer.id,face,held).some(e => e.kind === "face")).toBe(true);
    expect(officer.tu).toBeGreaterThanOrEqual(held);
    b.move(medic.id,rescueMove(b,medic)!);
    expect(b.rescue!.people[0].status).toBe("guided");
    b.kneel(medic.id);
    expect(medic.kneeling).toBe(true);
    expect(b.turn).toBe(1);
  }
},30000);
