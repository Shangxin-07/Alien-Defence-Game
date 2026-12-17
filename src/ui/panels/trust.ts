import { RECOGNITION_TRUST, signed, standing } from "../../campaign/trust";
import { $, escape } from "../dom";
import type { PanelSpec, Ui } from "../panel";

export function trustPanel(ui: Ui): PanelSpec {
  const help = $("helpNeighbours") as HTMLButtonElement;
  help.onclick = () => {
    ui.campaign.helpNeighbours();
    ui.persist();
    ui.refresh();
  };
  return {
    modal: "trustModal", open: "openTrust", close: "closeTrust",
    summary() {
      const c = ui.campaign;
      $("openTrust").hidden = !c.homeCity;
      $("localTrust").textContent = `${standing(c.trust)} · ${c.trust} · ${c.sponsored ? "Funded" : "Reports"}`;
      $("openTrust").classList.toggle("bad", c.trust < 0);
    },
    draw() {
      const c = ui.campaign;
      const score = c.trust;
      $("trustStanding").textContent = `${c.homeCity?.name} · ${standing(score)} · ${score} trust`;
      $("trustScale").innerHTML = [-1, 0, 20, 40].map(n =>
        `<span class="${standing(n) === standing(score) ? "current" : ""}">${standing(n)}<br>${n < 0 ? "Below 0" : n + "+"}</span>`).join("");
      $("trustEffect").textContent = score < 0
        ? "Offers have dried up. Answer calls or help neighbours once a day to restore trust."
        : score < 20 ? `Rescued civilians can volunteer. Earn ${20 - score} more trust for walk-in applicants.`
        : score < 40 ? "Residents may approach you each week. Reach 40 for more frequent introductions."
        : "Residents regularly recommend you to potential recruits.";
      $("sponsorGoal").textContent = c.sponsored ? "Recognised on day " + c.recognitionDay + " · Next grant in " + c.nextGrant + " days"
        : "Government recognition · " + (RECOGNITION_TRUST - score) + " more trust needed to reach " + RECOGNITION_TRUST;
      const progress = $("trustProgress") as HTMLProgressElement;
      progress.max = RECOGNITION_TRUST;
      progress.value = c.sponsored ? RECOGNITION_TRUST : Math.max(0, score);
      help.hidden = score >= 0 || !c.bases.length;
      help.disabled = c.day < c.reliefDay;
      help.textContent = help.disabled ? "Shelter requests relayed · Available tomorrow" : "Relay shelter requests (+1 trust)";
      $("trustHistory").innerHTML = c.trustLog.map(e =>
        `<li><div><b>Day ${e.day} · ${escape(e.subject)}</b><div class="meta">${escape(e.detail)}</div></div><b style="color:var(--${e.delta < 0 ? "alert" : "coast"})">${signed(e.delta)} → ${e.total}</b></li>`
      ).join("") || '<li class="dim">No reports yet. Answer a sighting to help your neighbours.</li>';
    },
  };
}
