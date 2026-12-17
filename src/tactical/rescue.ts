import { CROWD, DEPARTURE } from "../missions";
import { dist, lvl, Point, samePoint, TacMap } from "./map";

export interface Civilian extends Point {
  injured: boolean;
  threatened?: boolean;
  status: "dead" | "sheltering" | "fleeing" | "guided" | "safe";
}
export interface Rescue {
  departure?: number;
  pickup: Point;
  people: Civilian[];
}

/** Keep the first survivor near the squad and the others further along the street. */
export function rescueSite(map: TacMap, start: Point, occupied: Point[], convoy = false): Rescue {
  const people: Civilian[] = [];
  const options: Point[] = [];
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    if (map.thingAt(x,y) !== "none" || !map.walkable(x,y)) continue;
    const p = { x, y, z: 0 };
    if (occupied.every(u => dist(u,p) >= 2)) options.push(p);
  }
  const middle = { x: map.w / 2, y: map.h / 2 };
  const reach = convoy ? map.reach(start, Infinity, new Set()).cost : null;
  const groups = convoy ? Array.from({ length: CROWD }, (_, i) => i < 3 ? 0 : i < 7 ? .55 : 1.18) : [0, .52, 1];
  for (const fraction of groups) {
    const target = { x: start.x + fraction * (middle.x - start.x), y: start.y + fraction * (middle.y - start.y) };
    const score = (p: Point) => dist(p,target) + (fraction === 0 && (!map.clearLine(start,p) || map.groundAt(p.x,p.y) !== "floor") ? 8 : 0);
    let best: Point | undefined;
    let min = Infinity;
    for (const p of options) {
      if (reach && !Number.isFinite(reach[map.idx(p.x,p.y,0)])) continue;
      if (people.some(c => dist(c,p) < (convoy ? 1.5 : 3))) continue;
      const value = score(p);
      if (value < min) { best = p; min = value; }
    }
    if (best) people.push({ ...best, injured: convoy ? people.length % 4 === 0 : fraction === 0, status: "sheltering" });
  }
  return { departure: convoy ? DEPARTURE : undefined, pickup: { x: start.x, y: start.y, z: lvl(start) }, people };
}

export function copyRescue(site: Rescue): Rescue {
  return { ...site, pickup: { ...site.pickup }, people: site.people.map(c => ({ ...c })) };
}

export function withinHelp(map: TacMap, from: Point, to: Point) {
  return lvl(from) === lvl(to) && dist(from,to) < 1.5 &&
    (samePoint(from,to) || Number.isFinite(map.stepCost(from,to)));
}

/** A short retreat from visible danger. Never cross a shut door or a solid corner. */
export function retreat(map: TacMap, c: Civilian, danger: Point, occupied: Point[]) {
  if (c.injured || c.status === "dead" || c.status === "safe" || c.status === "guided" || lvl(c) !== lvl(danger) ||
      dist(c,danger) > 5 || !map.clearLine(c,danger)) return;
  const options = map.neighbours(c).filter(p => lvl(p) === lvl(c) && map.thingAt(p.x,p.y,lvl(p)) === "none" &&
    Number.isFinite(map.stepCost(c,p)) && dist(p,danger) > dist(c,danger) && !occupied.some(o => samePoint(p,o)));
  return options.sort((a,b) => dist(b,danger) - dist(a,danger))[0];
}

/** Route back to the assembly point using only open passages. Evacuees yield to combatants. */
export function returnRoute(map: TacMap, c: Civilian, pickup: Point) {
  const blocked = new Set<number>();
  map.thing.forEach((t,i) => { if (t === "door") blocked.add(i); });
  const { prev, cost } = map.reach(c, Infinity, blocked);
  if (!Number.isFinite(cost[map.idx(pickup.x,pickup.y,lvl(pickup))])) return [];
  return map.route(prev,pickup).slice(0, c.injured ? 3 : 5);
}
