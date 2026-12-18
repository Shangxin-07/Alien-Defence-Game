import { memory } from "../../campaign/bonds";
import { appoint, briefing, knowledge, roster, subjects, syncAdvisers, topics, Topic, voiceOf } from "../../campaign/advisers";
import type { Person } from "../../campaign/staff";
import { FACES } from "../../tactical/portraits";
import { $, escape } from "../dom";
import type { PanelSpec, Ui } from "../panel";

export function face(p?: Person) {
  const src = FACES[p?.portraitId ?? -1];
  return src ? `<img src="${src}" alt="">` : '<span class="notesIcon" aria-hidden="true">✎</span>';
}

export function adviserPanel(ui: Ui, viewPerson: (id: number) => void): PanelSpec {
  let selected: Topic = "combat";
  $("openAdvisers").addEventListener("click", () => {
    const state = ui.campaign.advisers;
    if (!state.muted && state.unread) selected = state.log[0].topic;
  });
  const update = () => { ui.persist(); ui.refresh(); };
  $("readAdvisers").onclick = () => { ui.campaign.advisers.unread = 0; update(); };
  const mute = $("muteAdvisers") as HTMLInputElement;
  mute.onchange = () => { ui.campaign.advisers.muted = mute.checked; update(); };

  function draw() {
    const c = ui.campaign;
    const state = c.advisers;
    const nav = $("subjects");
    nav.replaceChildren();
    for (const t of subjects) {
      const { speaker, lead } = roster(c,t);
      const button = document.createElement("button");
      button.setAttribute("aria-pressed", String(t === selected));
      button.innerHTML = `${face(speaker)}<span>${topics[t].title}<small>${speaker ?
        (speaker === lead ? "" : "Acting · ") + escape(speaker.name) : "Field notes"}</small></span>`;
      button.onclick = () => { selected = t; draw(); nav.children[subjects.indexOf(t)].scrollIntoView({block:"nearest"}); };
      nav.append(button);
    }
    const { lead, deputy, speaker } = roster(c, selected);
    const { line, help } = briefing(selected, speaker);
    const recollection = speaker && memory(c,speaker.id,selected);
    const k = speaker && knowledge(speaker, selected);
    const panel = $("briefing");
    panel.innerHTML = `<h2>${topics[selected].title}</h2>
      <div class="speaker">${face(speaker)}<div>${speaker ?
        `<b>${escape(speaker.name)}</b><br>${escape(speaker.role)} · ${voiceOf(speaker)}<br>
          <button id="viewAdviser">Service record</button>` : "<b>Field notes</b><br>No one is on duty."}</div></div>
      <blockquote>${speaker ? "“" + escape(recollection || line) + "”" : line}</blockquote>
      <p>${help}</p>
      ${k ? `<div class="note">${k.level} · ${k.total} points<br>Skills &amp; attributes ${k.skill} · Background ${k.background} · Experience ${k.practice} · Duties ${k.assignment} · Perks ${k.perks}</div>` : ""}
      <h2>Coverage</h2>
      <p>Lead · ${lead ? escape(lead.name) + (lead === speaker ? "" : lead.away ? " (away)" : " (recovering)") : "Vacant"}<br>
      Deputy · ${deputy ? escape(deputy.name) + (deputy === speaker ? " (acting)" : "") : "Field notes"}</p>
      <label>Choose lead <select id="appointAdviser"></select></label>
      <p class="note dim">Automatic keeps the lead until someone scores over five points higher. A deputy covers absences. Advising takes no work time.</p>`;
    if (speaker) $("viewAdviser").onclick = () => viewPerson(speaker.id);
    const select = $("appointAdviser") as HTMLSelectElement;
    select.add(new Option("Automatic", ""));
    for (const p of c.staff) select.add(new Option(p.name + " · " + knowledge(p,selected).total, String(p.id)));
    select.value = String(state.posts[selected]?.pinned ?? "");
    select.onchange = () => { appoint(c, selected, select.value ? Number(select.value) : undefined); update(); };

    mute.checked = state.muted;
    $("readAdvisers").hidden = !state.unread;
    const history = $("handovers");
    history.textContent = state.log.length ? "" : "No handovers yet.";
    state.log.forEach((h,i) => {
      const row = document.createElement("button");
      row.textContent = (i < state.unread ? "● " : "") + "Day " + h.day + " · " + topics[h.topic].title + " · " + h.message;
      row.onclick = () => { selected = h.topic; draw(); panel.scrollIntoView({ block: "nearest" }); };
      history.append(row);
    });
  }

  function summary() {
    const c = ui.campaign;
    const state = c.advisers;
    const btn = $("openAdvisers");
    btn.hidden = !c.staff.length && !c.bases.length && !c.prologue;
    if (btn.hidden) return;
    syncAdvisers(c);
    const latest = !state.muted && state.unread ? state.log[0] : undefined;
    const speaker = latest && c.staff.find(p => p.id === latest.speaker);
    $("adviserBadge").innerHTML = speaker ? face(speaker) : "";
    $("adviserBadge").hidden = !speaker;
    $("adviserSummary").textContent = latest ?
      state.unread + " new · " + topics[latest.topic].title + " · " + latest.message : "Advice & field notes";
  }
  return { modal: "adviserModal", open: "openAdvisers", close: "closeAdvisers", draw, summary };
}
