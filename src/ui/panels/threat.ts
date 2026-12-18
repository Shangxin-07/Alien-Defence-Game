import { recoveryVisible } from "../../campaign/firstWeek";
import { AREAS, areaOf } from "../../campaign/threat";
import { standing } from "../../campaign/trust";
import { $, escape } from "../dom";
import type { PanelSpec, Ui } from "../panel";

export function threatPanel(ui: Ui, scout: (area: number) => void, answer: (id: number) => void, recover: (area: number) => void): PanelSpec {
  return {
    modal: "threatModal", open: "openThreat", close: "closeThreat",
    summary() {
      const c = ui.campaign;
      $("openThreat").hidden = !c.homeCity || !c.bases.length;
      const fresh = AREAS.filter((_, i) => !c.assessment(i).stale).length;
      $("threatSummary").textContent = fresh ? `${fresh} of ${AREAS.length} areas recently assessed` : "No recent estimates · Send scouts";
    },
    draw() {
      const c = ui.campaign;
      const tier = standing(c.trust);
      $("threatTitle").textContent = c.homeCity?.name + " · Threat reports";
      $("threatBrief").textContent = tier + " · " + (tier === "Proven" ? "Contacts share daily updates. Compare recent reports for trends." :
        tier === "Trusted" ? "Residents share broad estimates and occasional updates." :
        "Residents report individual sightings. Send scouts or supply teams to assess the wider area.");
      const grid = $("threatGrid");
      grid.replaceChildren();
      AREAS.forEach((name, i) => {
        const estimate = c.assessment(i);
        const reports = c.threat.areas[i].reports;
        const call = c.openCalls.find(x => areaOf(x) === i);
        const scouting = c.runs.some(r => r.search && r.area === i);
        const card = document.createElement("section");
        card.className = "intel " + estimate.tone;
        const age = !reports.length ? "No field reports" : estimate.age === 0 ? "Today" : estimate.age + "d ago";
        const status = estimate.conflict ? "Conflicting reports" : estimate.stale && reports.length ? "Stale" :
          reports.length ? estimate.confidence + " confidence" : "Scout to assess";
        card.innerHTML = `<header><b>${name}</b><span>${age}</span></header>
          <strong>${estimate.label}</strong>
          <span>${status}${estimate.trend ? " · " + estimate.trend : ""}</span>
          <div class="sources">${reports.slice(0, 2).map(r => escape(r.source) + " · D" + r.day).join(" / ") || "—"}</div>
          <div class="intelActions"><button type="button">${scouting ? "Scouts out" : "Scout area"}</button></div>`;
        const button = card.querySelector("button")!;
        button.disabled = scouting;
        button.onclick = () => scout(i);
        const service = document.createElement("button");
        service.textContent = "Recovery";
        service.onclick = () => recover(i);
        if (recoveryVisible(c)) button.after(service);
        if (call) {
          const respond = document.createElement("button");
          respond.textContent = "Sighting";
          respond.onclick = () => answer(call.id);
          button.after(respond);
        }
        grid.append(card);
      });
    },
  };
}
