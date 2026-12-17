import { briefFor } from "../missions";
import type { Run } from "./scavenge";
import { Call, HOUR_MS, TRAIL_HOURS, freshness, travelHours } from "./sightings";

interface TravelState {
  time: number;
  runs: Run[];
  calls: Call[];
  news: string[];
  rand(): number;
  heardCall(call: Call): void;
  missedCall(call: Call): void;
  coldTrail(call: Call, late: boolean): void;
}

/**
 * Moves sighting responses on to `until`: arrivals, trails gone cold, teams home. Returns true,
 * with the clock set to the moment, when a team finds the alien still there.
 */
export function advanceTravel(state: TravelState, until: number, returnHome: (run: Run) => void): boolean {
  // A return can fall between two arrivals. Re-evaluate after each event.
  while (true) {
    let next: Run | undefined;
    let at = Infinity;
    for (const run of state.runs) {
      if ((!run.call && run.transferTo === undefined) || run.ambush) continue;
      const when = run.arrived ? run.back! : run.arrive!;
      if (when <= until && when < at) {
        at = when;
        next = run;
      }
    }
    if (!next) break;
    state.time = Math.max(state.time, at);
    if (next.arrived || next.transferTo !== undefined) {
      returnHome(next);
      continue;
    }
    next.arrived = true;
    const call = next.call!;
    if (call.country || call.regional || state.rand() < freshness(call, at)) {
      next.ambush = true;
      state.news.push(briefFor(call).name + " · Team arrived " + call.place);
      break;
    }
    state.coldTrail(call, at - call.at >= TRAIL_HOURS * HOUR_MS);
    next.back = at + travelHours(call.km, next.by!) * HOUR_MS;
    state.news.push("Nothing " + call.place + " by the time they got there");
  }
  const stopped = state.runs.some(run => run.ambush);
  const reached = stopped ? state.time : until;
  for (let i = state.calls.length - 1; i >= 0; i--) {
    const call = state.calls[i];
    if (reached - call.at >= TRAIL_HOURS * HOUR_MS) {
      state.calls.splice(i, 1);
      if (call.heard) state.missedCall(call);
    }
    else if (!call.heard && call.at <= reached) {
      call.heard = true;
      state.heardCall(call);
      state.news.push(briefFor(call).name + " · " + call.caller + " needs help " + call.place + ", " + call.km + " km away");
    }
  }
  return stopped;
}
