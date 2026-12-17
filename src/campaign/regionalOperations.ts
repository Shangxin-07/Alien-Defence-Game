import type { Campaign, AmbushResult } from "./campaign";
import type { Run } from "./scavenge";
import { RAPID_GRANT, REQUEST_DAYS } from "./region";
import { resolveMission } from "./missionResolution";
import { incident, observe as observeArea } from "./threat";

export function regionalResult(c: Campaign, run: Run, result?: AmbushResult) {
  if (!run.call?.regional) return;
  const r = c.region;
  const { won: cleared, relay: disrupted, rescued, success, activity } = resolveMission(run.call.kind, result);
  const first = !r.agreement && success;
  if (success) {
    r.agreement = true;
    r.completed++;
  }
  const bonus = success && run.call.base === c.bases[1]?.id;
  if (bonus) c.funds += RAPID_GRANT;
  r.nextDay = c.day + (success ? REQUEST_DAYS : 1);
  incident(r.threat, 0, activity);
  if (result) observeArea(r.threat, 0, "Battle", c.day, r.trust);
  r.report = "Day " + c.day + " · " + (run.call.kind === "evacuation" ? rescued + " evacuated" :
    cleared ? "Threat cleared" : disrupted ? "Command disrupted" : "Threat unresolved") +
    (first ? " · Basing agreement granted" : bonus ? " · Rapid response grant +$" + RAPID_GRANT.toLocaleString("en-US") : "") +
    (success ? "" : " · Retry tomorrow");
  c.news.push(c.town!.name + " · " + r.report);
}
