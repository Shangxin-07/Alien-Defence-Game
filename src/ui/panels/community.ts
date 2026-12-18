import { dutyClash } from "../../campaign/allocation";
import { AID, AID_TYPES, DONATION_DAYS, PROJECT_DAYS, PROJECT_TRUST, PROJECTS } from "../../campaign/community";
import { AREAS } from "../../campaign/threat";
import { RECOGNITION_TRUST } from "../../campaign/trust";
import { $, sendState } from "../dom";
import type { PanelSpec, Ui } from "../panel";

export function communityPanel(ui: Ui): PanelSpec {
  let area = 0;
  const worker = $("aidWorker") as HTMLSelectElement;
  const commit = () => { ui.persist(); ui.refresh(); };
  const team = () => worker.value ? [Number(worker.value)] : [];
  worker.onchange = draw;
  $("sendWorker").onclick = () => {
    ui.campaign.startRun("community", team(), 1, area);
    commit();
  };
  const areas = AREAS.map((name, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = `<b>${name}</b><small></small>`;
    b.onclick = () => { area = i; draw(); };
    $("aidAreas").append(b);
    return b;
  });
  const cards = AID_TYPES.map(kind => {
    const name = kind === "food" ? "Food" : "Medicine";
    const { amount, trust } = AID[kind];
    const card = document.createElement("section");
    card.innerHTML = `<b></b>
      <label><input type="checkbox"> Auto-donate ${kind}</label>
      <label>Keep <input type="number" min="1" max="99" aria-label="${name} reserve"> ${kind === "food" ? "days of food" : "medicine"}</label>
      <button type="button">Donate ${amount} ${kind} · +${trust} trust</button><small></small>`;
    $("donationCards").append(card);
    const [auto, reserve] = card.querySelectorAll("input");
    const donate = card.querySelector("button")!;
    auto.onchange = () => {
      const p = ui.campaign.community[kind];
      p.auto = auto.checked;
      p.surplus = 0;
      commit();
    };
    reserve.onchange = () => {
      const p = ui.campaign.community[kind];
      if (reserve.validity.valid && reserve.value) p.reserve = reserve.valueAsNumber;
      commit();
    };
    donate.onclick = () => { ui.campaign.donate(area, kind); commit(); };
    return () => {
      const c = ui.campaign, p = c.community[kind];
      auto.checked = p.auto;
      reserve.value = String(p.reserve);
      card.querySelector("b")!.textContent = name + " · " + c.supplies[kind] + " stored · " + c.reserveFor(kind) + " protected";
      const reason = c.checkDonation(area, kind);
      donate.disabled = !!reason;
      card.querySelector("small")!.textContent = (reason ?? "Ready for " + AREAS[area]) +
        (p.auto ? " · Surplus " + p.surplus + " · Parcel size " + amount : "");
    };
  });

  function draw() {
    const c = ui.campaign;
    $("communityStanding").textContent = c.homeCity?.name + " · " + c.trust + " trust · " +
      (c.sponsored ? "Government funded" : (RECOGNITION_TRUST - c.trust) + " to recognition");
    areas.forEach((b, i) => {
      const ready = c.communityReady(i);
      b.classList.toggle("ready", ready);
      b.setAttribute("aria-pressed", String(i === area));
      b.querySelector("small")!.textContent = ready ? "Ready" : !c.recovery[i].contacted ? "No contact" : "On hold";
    });
    const previous = worker.value;
    worker.replaceChildren(new Option("Choose a worker", ""));
    for (const p of c.staff) {
      if (!c.canScavenge(p) || dutyClash(p, "construction")?.locked) continue;
      worker.add(new Option(p.name + " · " + p.role, String(p.id)));
    }
    worker.value = previous;
    if (worker.selectedIndex < 0) worker.selectedIndex = 0;
    worker.disabled = !!c.project || worker.options.length < 2;
    $("projectTitle").textContent = PROJECTS[area] + " · +" + PROJECT_TRUST + " trust";
    const reason = c.project ? c.project.where! + " underway" : c.checkRun("community", team(), 1, area);
    sendState("sendWorker", "workerStatus", "Send worker", reason, "One day away from base · One project every " +
      PROJECT_DAYS + " days citywide", c.dutyWarnings("community", team()));
    for (const update of cards) update();
    const target = AREAS.find((_, i) => c.communityReady(i));
    $("autoNoteCommunity").textContent = "Automatic deliveries · " + (target ?? "Waiting for a safe area");
    $("aidRules").textContent = "Manual deliveries go to the selected area. Automatic deliveries " +
      (target ? "go to " + target : "wait for a safe area") + " using surplus from farms, kitchens and clinics after daily needs. " +
      "One parcel of each type every " + DONATION_DAYS + " days citywide. Reserves include dependants, medical promises and kit refills.";
  }

  return {
    modal: "communityModal", open: "openCommunity", close: "closeCommunity", draw,
    select(i) { if (typeof i === "number") area = i; },
    summary() {
      const c = ui.campaign;
      $("openCommunity").hidden = !c.homeCity || !c.bases.length;
      const ready = AREAS.filter((_, i) => c.communityReady(i)).length;
      $("communitySummary").textContent = (c.project ? "Worker out" : ready + (ready === 1 ? " area ready" : " areas ready")) +
        (AID_TYPES.some(k => c.community[k].auto) ? " · Auto on" : " · Donations");
    },
  };
}
