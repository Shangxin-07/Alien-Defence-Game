import { CALM_DAYS, DELIVERY_DAYS, REPAIR_COST, SERVICES, serviceStatus } from "../../campaign/recovery";
import { MAX_TEAM } from "../../campaign/scavenge";
import { AREAS } from "../../campaign/threat";
import { $, sendState, summaryButton } from "../dom";
import type { PanelSpec, Ui } from "../panel";
import { fillTeam } from "../people";

export function recoveryPanel(ui: Ui, help: (area: number) => void): PanelSpec {
  let area = 0;
  const team = new Set<number>();
  $("areaService").onclick = () => help(area);
  const repair = $("repairService") as HTMLButtonElement;
  repair.onclick = () => {
    ui.campaign.restoreService(area);
    ui.persist();
    ui.refresh();
    ui.toast(SERVICES[area].name + " reopened in " + AREAS[area]);
  };
  $("sendPatrol").onclick = () => {
    ui.campaign.startPatrol(area, [...team]);
    team.clear();
    ui.persist();
    ui.refresh();
    ui.toast("Patrol dispatched to " + AREAS[area]);
  };
  function draw() {
    const c = ui.campaign;
    const r = c.recovery[area], s = SERVICES[area];
    $("recoveryTitle").textContent = c.homeCity?.name + " · City recovery";
    $("recoveryBrief").textContent = c.openServices === AREAS.length
      ? "All six neighbourhoods are supporting the resistance. Keep the streets safe to maintain deliveries."
      : c.openServices + "/" + AREAS.length + " services open · Make contact by winning a fight or completing a patrol. After " + CALM_DAYS + " quiet days, help residents rebuild.";
    $("serviceGrid").replaceChildren(...SERVICES.map((service, i) => {
      const state = c.recovery[i];
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-pressed", String(i === area));
      b.className = state.warning ? "danger" : state.open ? "working" : state.calm ? "reviving" : "";
      const status = c.runs.some(run => run.patrol && run.area === i) ? "Patrolling" : serviceStatus(state);
      b.innerHTML = `<b>${AREAS[i]}</b><small>${status}</small><span>${service.name}</span>`;
      b.onclick = () => { area = i; draw(); };
      return b;
    }));
    $("areaService").textContent = "Community service · " + (c.communityReady(area) ? "Ready" : "View requirements");
    $("serviceName").textContent = s.name + " · +" + s.quantity + " " + s.supply + " every " + DELIVERY_DAYS + " working days";
    $("serviceStory").textContent = s.story;
    $("serviceProgress").textContent = r.warning ? "At risk · Another dangerous day will suspend deliveries. Patrol now."
      : r.open ? "Open · Next delivery in " + (DELIVERY_DAYS - r.worked) + " working days · Deliveries made " + r.deliveries
      : !r.contacted ? "Cut off · Patrol here or clear a local encounter."
      : r.calm === CALM_DAYS ? "Ready to rebuild · " + c.supplies.scrap + " scrap in stores"
      : r.calm + "/" + CALM_DAYS + " quiet days · " + (r.repaired ? "Reopens automatically once calm returns." : "Patrol to keep activity down.");
    repair.hidden = r.repaired;
    repair.disabled = r.calm < CALM_DAYS || c.supplies.scrap < REPAIR_COST;
    repair.textContent = "Repair for " + REPAIR_COST + " scrap";
    const intel = c.assessment(area);
    $("patrolTitle").textContent = AREAS[area] + " · One-day patrol · " + (intel.stale && intel.age < 10 ? "Stale estimate " : "Estimate ") + intel.label;
    fillTeam($("patrolTeam"), c, { team, duty: "hunt", max: MAX_TEAM, showKit: true, changed: draw });
    sendState("sendPatrol", "patrolOdds", "Send patrol", c.checkPatrol(area, [...team]),
      "Contact is more likely in dangerous areas.", c.dutyWarnings("sighting", [...team]));
  }
  return {
    modal: "recoveryModal", open: "openRecovery", close: "closeRecovery", draw,
    select(i) { if (typeof i === "number") area = i; },
    summary() {
      const c = ui.campaign;
      const risk = c.recovery.filter(r => r.warning).length;
      const ready = c.recovery.filter(r => serviceStatus(r) === "Ready").length;
      const out = c.runs.filter(r => r.patrol).length;
      summaryButton("openRecovery", "recoverySummary", !!c.homeCity && !!c.bases.length,
        c.openServices + "/" + AREAS.length + " open" + (risk ? " · " + risk + " at risk" : ready ? " · " + ready + " ready" : out ? " · " + out + " out" : ""), !!risk);
    },
  };
}
