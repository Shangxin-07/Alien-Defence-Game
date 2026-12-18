import { attributeLine, skillLine } from "../../tactical/attributes";
import { describeKit } from "../../campaign/armoury";
import { HIRE_COST, HIRE_ROLES, WANT_TEXT } from "../../campaign/recruit";
import { WALK_IN_TRUST } from "../../campaign/campaign";
import { $, money, summaryButton } from "../dom";
import type { PanelSpec, Ui } from "../panel";

export function recruitPanel(ui: Ui): PanelSpec {
  const role = $("hireRole") as HTMLSelectElement;
  const destination = $("hireBase") as HTMLSelectElement;
  const hire = $("hirePerson") as HTMLButtonElement;
  for (const name of HIRE_ROLES) role.add(new Option(name, name));
  hire.onclick = () => {
    const p = ui.campaign.hire(role.value, Number(destination.value));
    ui.persist();
    ui.refresh();
    ui.toast(p.name + " joined as " + p.role);
  };

  function summary() {
    const { campaign } = ui;
    const text =
      [campaign.sponsored ? "Hire by role" : "", campaign.candidates.length ? `${campaign.candidates.length} want to join` : "", campaign.pledges.length ? `${campaign.pledges.length} promises` : ""]
        .filter(Boolean)
        .join(" · ") || "Nobody waiting";
    summaryButton("openRecruit", "recruitSummary", !!campaign.bases.length, text);
  }

  function draw() {
    const { campaign } = ui;
    const previous = destination.value;
    destination.replaceChildren(...campaign.bases.map(b => new Option(b.name, String(b.id))));
    if (campaign.bases.some(b => String(b.id) === previous)) destination.value = previous;
    destination.hidden = campaign.bases.length < 2;
    $("paidHiring").hidden = !campaign.sponsored;
    hire.textContent = "Hire · " + money(HIRE_COST);
    hire.disabled = campaign.funds < HIRE_COST;
    $("hireTerms").textContent = money(campaign.funds) + " available · One ration per day";
    const list = $("candidateList");
    list.replaceChildren();
    for (const c of campaign.candidates) {
      const li = document.createElement("li");
      li.innerHTML = `<div><b></b> <span class="dim"></span><div class="meta"></div><div class="meta attrs"></div><div class="want"></div></div><div class="acts"><button type="button" class="no">Turn away</button><button type="button" class="yes">Take on</button></div>`;
      li.querySelector("b")!.textContent = c.name;
      li.querySelector(".dim")!.textContent = c.role;
      const left = c.until - campaign.day;
      const brings = c.kit ? (describeKit(c.kit) === "unarmed" ? "nothing" : describeKit(c.kit).replace(/^unarmed, /, "")) : "nothing";
      li.querySelector(".meta")!.textContent = `build ${c.build.toFixed(2)} · research ${c.aptitude.toFixed(2)} · HP ${c.stats.health} · aim ${c.stats.accuracy} · waits ${left <= 0 ? "until tomorrow" : `${left} more day${left === 1 ? "" : "s"}`} · brings ${brings}`;
      if (c.attributes && c.skills) {
        const skills = skillLine(c.skills);
        li.querySelector(".attrs")!.textContent = `${attributeLine(c.attributes)}${skills ? ` · ${skills}` : ""}`;
      }
      li.querySelector(".want")!.textContent = c.rescued ? (c.regional ? campaign.town?.name + " · " : "") + "Rescued civilian · Volunteers freely · Needs one ration a day" : `Wants ${WANT_TEXT[c.wants](c.amount)}`;
      const reason = campaign.checkCandidate(c.id);
      const yes = li.querySelector(".yes") as HTMLButtonElement;
      yes.disabled = !!reason;
      if (reason) yes.title = reason;
      yes.addEventListener("click", () => {
        const p = campaign.accept(c.id);
        ui.persist();
        ui.toast(`${p.name} joins${p.dependants ? ` with ${p.dependants === 1 ? "a partner" : `a family of ${p.dependants}`}` : ""}`);
        ui.refresh();
      });
      li.querySelector(".no")!.addEventListener("click", () => {
        campaign.turnAway(c.id);
        ui.persist();
        ui.refresh();
      });
      list.appendChild(li);
    }
    if (!campaign.candidates.length) list.innerHTML = `<li class="dim">No offers yet.</li>`;

    const pledges = $("pledgeList");
    pledges.replaceChildren();
    for (const pl of campaign.pledges) {
      const p = campaign.staff.find((x) => x.id === pl.person);
      if (!p) continue;
      const li = document.createElement("li");
      const left = pl.due - campaign.day;
      const what = pl.wants === "medicine" ? `${pl.amount} medicine (you have ${campaign.supplies.medicine})` : pl.wants === "bed" ? "a bed: living quarters working in a base" : "an alien dead or caught";
      li.innerHTML = `<div><b></b><div class="meta"></div></div>`;
      li.querySelector("b")!.textContent = p.name;
      li.querySelector(".meta")!.textContent = `Promised ${what} · ${left > 0 ? `${left} day${left === 1 ? "" : "s"} left` : "due today"} · loyalty ${p.loyalty ?? 100}`;
      pledges.appendChild(li);
    }
    if (!campaign.pledges.length) pledges.innerHTML = `<li class="dim">No promises to keep.</li>`;

    $("recruitStatus").textContent = campaign.trust < 0 ? "Recruitment suspended · Distrusted" : "Local trust · " + campaign.trust;
    $("recruitNote").textContent = campaign.trust < 0 ? "No new volunteers while Distrusted. See Local trust for ways to help." : `Rescued civilians may volunteer. Each new recruit needs food every day. At ${WALK_IN_TRUST} local trust, people may also approach you with requests. You have ${campaign.trust} trust.`;
  }

  return { modal: "recruitModal", open: "openRecruit", close: "closeRecruit", draw, summary };
}
