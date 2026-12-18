import { assess } from "../../campaign/threat";
import { LOCAL_HOURS, RAPID_GRANT, REQUEST_DAYS } from "../../campaign/region";
import { HOUR_MS } from "../../campaign/sightings";
import { MAX_TEAM } from "../../campaign/scavenge";
import { distanceKm } from "../../geoscape/geo";
import { MISSIONS } from "../../missions";
import { $, escape, money, segmented, sendState } from "../dom";
import type { PanelSpec, Ui } from "../panel";
import { fillTeam, teamNames } from "../people";

const duration = (hours: number) => hours < 1 ? Math.max(1, Math.ceil(hours * 60)) + " min" : hours.toFixed(1) + " h";

export function regionPanel(ui: Ui, locate: () => void, enter: () => void): PanelSpec {
  const team = new Set<number>();
  let origin = 0;
  const branchAction = $("branchAction") as HTMLButtonElement;
  $("locateTown").onclick = locate;
  branchAction.onclick = () => {
    const c = ui.campaign;
    if (c.bases[1]) return enter();
    const b = c.found(c.town!, true);
    ui.persist();
    ui.refresh();
    ui.toast(b.name + " established. Transfer staff or hire a local team.");
  };
  $("sendRegional").onclick = () => {
    ui.campaign.sendExpedition(origin, [...team]);
    team.clear();
    ui.persist();
    ui.refresh();
  };

  function draw() {
    const c = ui.campaign;
    const town = c.town!;
    const home = c.homeCity!;
    const [hq, branch] = c.bases;
    const region = c.region, run = c.expedition;
    if (!c.bases.some(b => b.id === origin)) origin = hq.id;
    const localCount = branch ? c.staff.filter(p => p.base === branch.id && !p.away).length : 0;
    const wait = region.nextDay - c.day;
    const intel = assess(region.threat.areas[0].reports, c.day, region.trust);
    $("regionRoute").innerHTML = `<div><small>${escape(hq.name)}</small><b>${escape(home.name)}</b></div>
      <div class="road"><small>${Math.round(distanceKm(home,town))} km</small><i></i><small>${duration(c.regionalETA(hq.id))} by road</small></div>
      <div><small>${branch ? escape(branch.name) : "Relief site"}</small><b>${escape(town.name)}</b></div>`;
    $("regionalIntel").textContent = town.name + " trust " + region.trust + " · Estimated activity · " + intel.label + (intel.label === "Unknown" ? "" :
      " · " + (intel.stale ? "Stale" : intel.confidence + " confidence") + (intel.trend ? " · " + intel.trend : ""));
    $("regionalReport").textContent = region.report || "The town council needs an evacuation crew at the transit depot. Bring at least one civilian to safety to earn permission for a base.";
    $("agreementTitle").textContent = branch ? branch.name + " · " + localCount + " on site" :
      region.agreement ? "Basing agreement granted" : "Basing agreement pending";
    $("branchBenefit").textContent = "A team stationed here arrives in " + duration(LOCAL_HOURS) + " and earns " +
      money(RAPID_GRANT) + " for each successful rapid response. Both bases share funds and stores.";
    const survey = c.survey(town, true);
    $("branchStatus").textContent = branch ? "Base established" :
      money(c.funds) + " available" + (region.agreement && survey.reason ? " · " + survey.reason : "");
    branchAction.textContent = branch ? "Open base" : "Establish · " + money(survey.cost);
    branchAction.disabled = !branch && !!survey.reason;

    const mission = MISSIONS[region.kind];
    $("requestTitle").textContent = run ? "Convoy dispatched" : wait > 0 ? "Next request in " + wait + "d" : mission.name + " · Transit depot";
    $("regionRules").textContent = "Council transport is provided. Requests stay open until dispatch. After a successful mission the next request arrives in " + REQUEST_DAYS + " days. Transfer people in Staff & research or hire through Recruitment.";
    $("requestBrief").textContent = run ? teamNames(c, run.team) + " · " + duration((run.arrive! - c.time) / HOUR_MS) + " to arrival. Close to resume time." :
      wait > 0 ? "Town contacts are checking the route. Home city calls continue." :
      mission.objective;
    const waiting = !!run || wait > 0;
    $("departureOptions").hidden = !branch || waiting;
    $("regionalTeam").hidden = $("regionalDispatch").hidden = waiting;
    if (waiting) return;
    segmented($("departureOptions"), c.bases.map(b => ({value: b.id, label: b.name + " · " + duration(c.regionalETA(b.id))})), origin, id => {
      origin = id;
      team.clear();
      draw();
    });
    fillTeam($("regionalTeam"), c, { team, duty: "hunt", base: origin, max: MAX_TEAM, showKit: true, changed: draw });
    sendState("sendRegional", "regionalOdds", "Dispatch convoy", c.checkExpedition(origin, [...team]),
      "Arrival in " + duration(c.regionalETA(origin)), c.dutyWarnings("sighting", [...team]));
  }

  return {
    modal: "regionModal", open: "openRegion", close: "closeRegion", draw,
    summary() {
      const c = ui.campaign;
      $("openRegion").hidden = !c.town;
      if (!c.town) return;
      const wait = c.region.nextDay - c.day;
      $("regionSummary").textContent = c.town.name + " · " + (c.expedition ? "En route" :
        c.region.agreement && !c.bases[1] ? "Site approved" : wait > 0 ? "Next in " + wait + "d" : "Request ready");
    },
  };
}
