import { briefing, roster, Topic, topics } from "../../campaign/advisers";
import { Advice, complete, Destination, destinations, Lesson, lessonAdvice, lessons, shelterReport, underway, nextLesson, order, priority, syncGuide, warnings } from "../../campaign/guide";
import { searchManual } from "../../campaign/manual";
import { $, escape } from "../dom";
import type { PanelSpec, Ui } from "../panel";
import { face } from "./advisers";

type Tab = "Alerts" | "Training" | "Library";
export function guidePanel(ui: Ui, go: (target: Destination, call: number | undefined, scout: boolean, opened: () => void) => void): PanelSpec {
  const list = $("guideList");
  const search = $("guideSearch") as HTMLInputElement;
  const tabs: Tab[] = ["Alerts","Training","Library"];
  let tab: Tab = "Library";
  const update = () => { ui.persist(); ui.refresh(); };
  function select(t: Tab) {
    tab = t;
    list.scrollTop = 0;
    draw();
    if (t === "Library") search.focus();
  }
  for (const t of tabs) $("guide" + t).onclick = () => select(t);
  search.oninput = draw;
  $("openGuide").addEventListener("click", () => {
    const c = ui.campaign;
    tab = priority(c) ? "Alerts" : (!c.bases.length || nextLesson(c)) ? "Training" : "Library";
    search.value = "";
    list.scrollTop = 0;
  });

  // These two lessons require opening the actual screen, even outside the tutorial.
  for (const step of ["kit","trust"] as const) {
    $("open" + lessons[step].to).addEventListener("click", () => {
      const c = ui.campaign;
      if (c.bases.length && !c.guide.completed.includes(step) && (step !== "trust" || c.guide.completed.includes("respond"))) {
        complete(c,step);
        ui.persist();
        summary();
      }
    });
  }

  function attribution(topic: Topic) {
    const p = roster(ui.campaign,topic).speaker;
    return `<span class="guideAuthor">${face(p)}<span>${escape(p?.name ?? "Field notes")} · ${topics[topic].title}</span></span>`;
  }

  function button(parent: HTMLElement, label: string, action: () => void) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = action;
    parent.append(b);
    return b;
  }

  function updateNote() {
    const note = document.querySelector<HTMLElement>(".guideNote");
    if (!note) return;
    const step = note.dataset.lesson as Lesson | undefined;
    if (step && ui.campaign.guide.completed.includes(step)) {
      note.querySelector("button")!.textContent = "✓ Done · First Week";
    }
    if (step && underway(ui.campaign,step)) {
      note.querySelector("p")!.textContent = lessonAdvice(ui.campaign,step).text;
    }
    if (note.dataset.warning && !warnings(ui.campaign).some(a => a.key === note.dataset.warning)) note.remove();
  }

  function card(a: Advice, title: string, step?: Lesson, warning?: string) {
    const item = document.createElement("article");
    item.innerHTML = `${attribution(a.topic)}<b>${escape(title)}</b><p>${escape(a.text)}</p>`;
    const c = ui.campaign;
    if (step === "plan") {
      for (const target of ["Scavenge","Build","Staff"] as const) {
        button(item, destinations[target], () => {
          complete(c,"plan");
          update();
          go(target, undefined, false, () => {});
        });
      }
    } else if (a.to === "Build") {
      button(item, "Inspect & build", () => go("Build", undefined, false, () => {}));
    } else if (step === "respond" && !c.openCalls.length) {
      button(item, "Radio & vehicles", () => go("Sightings", undefined, false, () => {}));
    } else if (!(step && underway(c,step)) && !$("open" + a.to).hidden) {
      button(item, step === "scout" ? "Choose scouting area" : step === "supplies" ? "Choose supply site" : "Open " + destinations[a.to], () => {
        const target = $("open" + a.to);
        if (target.hidden) return;
        go(a.to, a.call, step === "scout", attachHint);
      });
      function attachHint() {
        const header = document.querySelector<HTMLElement>("#close" + a.to)?.closest(".cardhead");
        if (!header) return;
        const note = document.createElement("div");
        note.className = "guideNote";
        note.innerHTML = attribution(a.topic) + "<p>" + escape(a.text) + "</p>";
        if (step) note.dataset.lesson = step;
        if (warning) note.dataset.warning = warning;
        button(note, step ? "First Week" : "Field manual", () => {
          $("close" + a.to).click();
          $("openGuide").click();
          select(step ? "Training" : "Alerts");
        });
        button(note, "Dismiss", () => note.remove());
        header.after(note);
        header.closest(".card")!.scrollTop = 0;
        updateNote();
      }
    }
    list.append(item);
    return item;
  }

  // A hint belongs only to the visit that started it.
  for (const target of Object.keys(destinations)) {
    if (target === "Build") continue;
    const modal = $("close" + target).closest(".modal")!;
    new MutationObserver(() => {
      if (modal.hasAttribute("hidden")) modal.querySelector(".guideNote")?.remove();
    }).observe(modal, { attributes: true, attributeFilter: ["hidden"] });
  }

  function draw() {
    const c = ui.campaign;
    const g = c.guide;
    list.replaceChildren();
    for (const t of tabs) $("guide" + t).setAttribute("aria-pressed", String(t === tab));
    search.hidden = tab !== "Library";
    const alerts = warnings(c);
    $("guideAlerts").textContent = "Advice · " + alerts.length;
    $("guideTraining").textContent = "First Week · " + g.completed.length + "/" + order.length;
    if (tab === "Library") {
      for (const page of searchManual(search.value)) {
        const entry = document.createElement("details");
        entry.innerHTML = `<summary>${escape(page.title)}</summary>${attribution(page.topic)}<p>${escape(page.body)}</p>`;
        list.append(entry);
      }
      if (!list.childElementCount) list.textContent = "No entries found. Try a shorter search.";
    } else if (tab === "Alerts") {
      button(list, g.muted ? "Resume reminders" : "Mute reminders", () => { g.muted = !g.muted; update(); });
      if (!alerts.length) list.append(" No current warnings.");
      for (const a of alerts) {
        const hidden = g.dismissed.includes(a.key);
        const item = card(a, hidden ? "Quiet until tomorrow" : destinations[a.to], undefined, a.key);
        button(item, hidden ? "Restore" : "Quiet today", () => {
          g.dismissed = hidden ? g.dismissed.filter(k => k !== a.key) : [...g.dismissed,a.key];
          update();
        });
      }
    } else {
      if (!c.bases.length) {
        list.append("Choose a city and start the prologue. Your team guides you through the first night. Select Field help during combat to review the controls. After the report, establish your free shelter to unlock operations.");
        return;
      }
      const current = nextLesson(c);
      const finished = g.completed.length === order.length;
      if (finished || current === "plan") {
        const report = document.createElement("p");
        report.textContent = (finished ? "First Week complete. " : "") + shelterReport(c);
        list.append(report);
      }
      if (!finished) button(list, g.paused ? "Resume tutorial" : "Pause tutorial", () => { g.paused = !g.paused; update(); });
      if (c.homeCity && !g.paused && !c.openCalls.length && !finished) {
        button(list, g.tour.active ? "Resume shelter guide" : "Start shelter guide", () => {
          if (!g.tour.active) g.tour.skipped = [];
          g.tour.active = true;
          ui.persist();
          go("Build", undefined, false, () => {});
        });
      }
      const steps = order.filter(k => g.completed.includes(k));
      if (current) steps.unshift(current);
      if (g.paused && !finished) list.append(" Lessons paused. All field notes are available in Reference.");
      for (const key of steps) {
        const done = g.completed.includes(key);
        const step = done ? lessons[key] : lessonAdvice(c,key);
        const item = card(step, (done ? "✓ " : "Next · ") + step.title, key);
        item.classList.toggle("suggested", key === nextLesson(c));
        if (done) item.classList.add("finished");
        else {
          const p = roster(c,step.topic).speaker;
          if (p) {
            const quote = document.createElement("blockquote");
            quote.textContent = "“" + briefing(step.topic,p).line + "”";
            item.querySelector("p")!.before(quote);
          }
        }
      }
    }
  }

  function summary() {
    const c = ui.campaign;
    syncGuide(c);
    updateNote();
    const warning = priority(c);
    const key = nextLesson(c);
    const line = $("guideSummary");
    line.classList.toggle("urgent", !!warning);
    if (warning) {
      const name = roster(c,warning.topic).speaker?.name ?? "Field notes";
      line.textContent = name + " · " + warning.text;
    } else line.textContent = key ? "First Week · " + lessonAdvice(c,key).title : "Advice, First Week & reference";
  }
  return { modal: "guideModal", open: "openGuide", close: "closeGuide", draw, summary };
}
