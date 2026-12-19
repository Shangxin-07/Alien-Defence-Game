import { expect, it } from "vitest";
import { Campaign } from "../src/campaign/campaign";
import { complete, loadGuide, syncGuide } from "../src/campaign/guide";
import { foodSite, shelterStage, shiftReport } from "../src/campaign/shelter";
import { decodeSave } from "../src/campaign/storage";
import { rollCall } from "../src/campaign/sightings";
import { CITIES } from "../src/geoscape/cities";
import type { Teaching } from "../src/tactical/opening";

function start(mode:Teaching = "guided") {
  const c = new Campaign();
  c.startCity(CITIES[0]);
  c.guide.opening.mode = mode;
  c.enlist([]);
  c.found(c.homeCity!,true);
  return c;
}

it("guides even a lone volunteer through a real conversion and supply trip", () => {
  const c = start();
  expect(shelterStage(c)).toBe("kit");
  complete(c,"kit");
  expect(shelterStage(c)).toBe("build");
  const home = c.bases[0];
  const layout = c.open(home);
  layout.place("accessPoint",0,3,3,false);
  c.settle(home);
  syncGuide(c);
  expect(shelterStage(c)).toBe("supplies");
  const shop = foodSite(c)!;
  expect(shop.kind).toBe("grocery");
  c.startRun(shop.id,[c.staff[0].id],1);
  expect(shelterStage(c)).toBe("return");
  expect(c.builders(home.id)).toHaveLength(0);
  expect(c.guide.completed).not.toContain("supplies");
  const restored = decodeSave(JSON.stringify(c.save()));
  expect(shelterStage(restored)).toBe("return");
  restored.rand = () => .99;
  restored.advanceDays(1);
  expect(shelterStage(restored)).toBe("report");
  expect(shiftReport(restored)).toContain(shop.name);
  expect(restored.guide.completed).toEqual(["kit","supplies","build"]);
});

it("keeps skipped steps separate from real progress and gives calls priority", () => {
  const c = start();
  c.guide.tour.skipped.push("kit","build");
  expect(shelterStage(c)).toBe("supplies");
  expect(c.guide.completed).toEqual([]);
  c.calls.push(rollCall(999,c.bases[0].id,c.time,()=>.1));
  expect(shelterStage(c)).toBeUndefined();
  c.calls.length = 0;
  c.guide.paused = true;
  expect(shelterStage(c)).toBeUndefined();
  c.guide.paused = false;
  expect(shelterStage(decodeSave(JSON.stringify(c.save())))).toBe("supplies");
});

it("leaves older saves and quieter teaching modes alone", () => {
  for (const mode of ["advisory","independent"] as const) expect(shelterStage(start(mode))).toBeUndefined();
  const c = start();
  c.guide = loadGuide();
  expect(shelterStage(c)).toBeUndefined();
});

it("supports building first, an alternate site and empty shelves", () => {
  const c = start();
  c.open(c.bases[0]).place("accessPoint",0,3,3,false);
  expect(shelterStage(c)).toBe("kit");
  complete(c,"kit");
  expect(shelterStage(c)).toBe("supplies");
  c.places.find(p=>p.kind === "grocery")!.stock.food = 0;
  expect(foodSite(c)?.kind).not.toBe("grocery");
  c.places.length = 0;
  expect(foodSite(c)).toBeUndefined();
});
