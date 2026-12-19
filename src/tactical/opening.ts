import { Topic, topics } from "./alerts";
import { Battle, conscious, Unit } from "./battle";
import { dist, lvl, Point, samePoint } from "./map";
import { withinHelp } from "./rescue";
import { KNEEL_TU } from "./rules";

export const steps = ["select", "camera", "move", "reserve", "facing", "rescue", "cover", "end"] as const;
export type Step = typeof steps[number];
export type Teaching = "guided" | "advisory" | "independent";
export interface Opening {
  mode: Teaching;
  encounters: Topic[];
  learned: Step[];
  skipped: Step[];
  seed?: number;
}

export function opening(data?: Partial<Opening>): Opening {
  const valid = (keys?: Step[]) => steps.filter(k => Array.isArray(keys) && keys.includes(k));
  return {
    mode: data?.mode === "advisory" || data?.mode === "independent" ? data.mode : "guided",
    encounters: Array.isArray(data?.encounters) ? [...new Set(data.encounters.filter(k => topics.includes(k)))] : [],
    learned: valid(data?.learned), skipped: valid(data?.skipped),
    seed: Number.isSafeInteger(data?.seed) ? data?.seed : undefined,
  };
}

export function current(o: Opening) {
  if (o.mode === "guided") return steps.find(k => !o.learned.includes(k) && !o.skipped.includes(k));
}

export function record(o: Opening, step: Step, skip = false) {
  if (o.mode !== "guided" || o.learned.includes(step) || o.skipped.includes(step)) return false;
  (skip ? o.skipped : o.learned).push(step);
  return true;
}

function besideCover(b: Battle, p: Point) {
  return b.map.neighbours(p).some(t => dist(p,t) === 1 && ["cover","wall","window"].includes(b.map.thingAt(t.x,t.y,lvl(t))));
}

export function rescueMove(b: Battle, u: Unit, held = 0, displaced?: { unit: Unit; to: Point }) {
  const c = b.rescue?.people[0];
  if (!c || c.status !== "sheltering") return;
  const m = b.map;
  const index = (p: Point) => m.idx(p.x,p.y,lvl(p));
  // For map selection, test the medic's route after the suggested first step.
  const path = displaced ? m.reach(u, u.tu - KNEEL_TU, new Set(b.units.filter(v => v !== u)
    .map(v => index(v === displaced.unit ? displaced.to : v)))) : b.reach(u, held);
  const cost = (t: Point) => path.cost[index(t)];
  return m.neighbours(c).filter(t => withinHelp(m,t,c) && cost(t) > 0 && Number.isFinite(cost(t)) &&
    !b.rescue!.people.some(person => samePoint(person,t)))
    .sort((a,z) => cost(a) - cost(z))[0];
}

export function firstMove(b: Battle, u: Unit, held = 0) {
  const m = b.map;
  const medic = b.humans.find(v => v.role === "Paramedic");
  const candidates = m.neighbours(u).filter(t => lvl(t) === lvl(u) && m.thingAt(t.x,t.y,lvl(t)) === "none" &&
    m.groundAt(t.x,t.y,lvl(t)) === "floor" && m.stepCost(u,t) <= u.tu - held &&
    !b.unitAt(t) && !b.rescue?.people.some(c => withinHelp(m,t,c)));
  return candidates.sort((a,z) => Number(besideCover(b,z)) - Number(besideCover(b,a)))
    .find(t => !medic || medic === u || rescueMove(b,medic,0,{unit:u,to:t}));
}

export function pointPerson(b: Battle) {
  return b.humans.find(u => u.role !== "Paramedic" && conscious(u) && firstMove(b,u));
}

export function suitableOpening(b: Battle) {
  const start = b.humans[0], c = b.rescue?.people[0];
  return !!c && dist(start,c) <= 4 && b.map.clearLine(start,c) &&
    b.aliens.every(a => dist(a,start) > 12 && !b.isSeen(a)) && !!pointPerson(b);
}

export function facingTarget(b: Battle, u: Unit, held: number) {
  const options: Point[] = [];
  b.map.thing.forEach((thing,i) => {
    if (thing === "door" || thing === "open") {
      const t = b.map.at(i);
      if (lvl(t) === lvl(u) && dist(t,u) <= 5 && !b.previewTurn(u,t,held).reason) options.push(t);
    }
  });
  return options.sort((a,z) => dist(u,a)-dist(u,z))[0] ??
    b.map.neighbours(u).find(t => lvl(t) === lvl(u) && !b.previewTurn(u,t,held).reason);
}

export function speaker(b: Battle, role: string) {
  return b.humans.find(u => conscious(u) && u.role === role) ?? b.humans.find(conscious);
}
