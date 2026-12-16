import { Battle, conscious, Unit } from "./battle";
import { DIRS, facingTo, lvl, Point } from "./map";

export function budgetColor(left: number, max: number, reserve: number | null) {
  if (left <= 0 || (reserve !== null && left < reserve)) return 0xff9954;
  return left >= max / 2 ? 0x52ebcf : 0x69acff;
}

/** The arrival facing follows the final horizontal step, even on a stair landing. */
export function arrivalIntel(b: Battle, u: Unit, path: Point[]) {
  let map = b.map;
  let from: Point = u, facing = u.facing;
  for (const step of path) {
    if (step.x !== from.x || step.y !== from.y) facing = facingTo(from, step);
    if (b.alienSeen && map.thingAt(step.x, step.y, lvl(step)) === "door") {
      if (map === b.map) map = map.clone();
      map.thing[map.idx(step.x, step.y, lvl(step))] = "open";
    }
    from = step;
  }
  const at = { ...u, ...from, z: lvl(from), facing, kneeling: false };
  const cover = DIRS.filter((d, i) => i % 2 === 0 && b.map.isCover(at.x + d.x, at.y + d.y, at.z));
  // Only project sight to contacts already shared by the squad.
  const contacts = b.aliens.filter(a => b.isSeen(a) && conscious(a) && b.canSee(at, a, a.revealed, map));
  return { at, cover, contacts };
}
