import { roster } from "../campaign/advisers";
import type { Campaign } from "../campaign/campaign";
import { lessons } from "../campaign/guide";
import { foodSite, shelterStage, shiftReport, Stage, stages } from "../campaign/shelter";
import { $, escape } from "./dom";
import { showHelp } from "./help";
import { face } from "./panels/advisers";

const titles = {kit:"Take stock", build:"Make a way down", supplies:"Bring in supplies", return:"Bring them home", report:"Your next move"};
const notes = {kit:lessons.kit, build:lessons.build, supplies:lessons.supplies, return:lessons.supplies, report:lessons.plan};

export function shelterGuide(get: () => Campaign, save: () => void, home: () => void, manual: () => void) {
  function card(id: string, stage: Stage, text: string, redraw: () => void, button?: string, run?: () => void) {
    const c = get(), tour = c.guide.tour;
    const el = $(id);
    el.hidden = false;
    const note = notes[stage];
    const author = roster(c,note.topic).speaker;
    el.innerHTML = `<div class="guideAuthor">${face(author)}<span>${escape(author?.name ?? "Field notes")} · ${stages.indexOf(stage)+1}/5
      <strong>${titles[stage]}</strong></span></div><p>${escape(text)}</p>`;
    function add(label:string, action:()=>void) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.onclick = action;
      el.append(b);
      return b;
    }
    if (button && run) add(button,run).className = "go";
    add("Review", () => showHelp("Shelter guide", stages.map(k =>
      `<details ${k === stage ? "open" : ""}><summary>${titles[k]}</summary><p>${k === "return" ?
        "Use +1 day at the base. The team eats even while away. Only builders at home can work. A call or ambush can interrupt the day." :
        escape(notes[k].text)}</p></details>`).join("")));
    if (stage !== "report" && id !== "kitLesson") add("Skip step", () => {
      tour.skipped.push(stage);
      if (stage === "supplies" && !tour.skipped.includes("return")) tour.skipped.push("return");
      save();
      redraw();
    });
    add(stage === "report" ? "Finish" : "End guide", () => {
      tour.active = false;
      save();
      redraw();
    });
  }

  function base(surface: boolean, placing: boolean) {
    const c = get(), stage = shelterStage(c);
    $("deskLesson").hidden = true;
    $("deskBrief").hidden = !!stage;
    $("baseLesson").hidden = true;
    $("frontTarget").hidden = true;
    document.querySelectorAll("#baseScreen .tourFocus").forEach(b => b.classList.remove("tourFocus"));
    if (!stage) return;
    const redraw = () => base(surface,placing);
    const desk = ($("operationDesk") as HTMLDialogElement).open;
    const slot = desk ? "deskLesson" : "baseLesson";
    const focus = (selector:string) => document.querySelector(selector)?.classList.add("tourFocus");
    if (stage === "report") {
      card(slot,stage,shiftReport(c),redraw,"First Week",() => {
        c.guide.tour.active = false;
        save();
        manual();
      });
      return;
    }
    if (desk) {
      const text = {
        kit: `We’ve got ${c.supplies.food} food for ${c.mouths} people. Open Armoury to check what we can take outside.`,
        build: "The front building is our cover. Choose Inspect & build to start a free conversion.",
        supplies: foodSite(c) ? "We can gather food while the builders work. Choose Scavenge to check the nearby stores." :
          "The known sites are empty. Scout for somewhere new.",
        return: "The team is out. Choose Back to base to advance time.",
      };
      focus("#" + ({kit:"deskArmoury",build:"deskBuild",supplies:foodSite(c) ? "deskSupplies" : "deskScout",return:"closeDesk"})[stage]);
      card(slot,stage,text[stage],redraw);
    } else if (stage === "build") {
      focus(!surface ? "#levels button:first-child" : placing ? "#frontTarget" : "#palette [data-type=accessPoint]");
      $("frontTarget").hidden = !surface || !placing;
      card(slot,stage,!surface ? "Return to the surface using the top level button." : placing ?
        "Select the gold ring on FRONT to start work. On touch, tap twice." :
        "Choose Access point in the build list. It costs nothing and keeps our entrance hidden.",redraw);
    } else if (stage === "supplies" && !c.staff.some(p => c.canScavenge(p))) {
      focus("#wait1");
      card(slot,stage,"No one can leave yet. Check the food supply and use +1 day to let people recover or return.",redraw);
    } else if (stage === "return") {
      const run = c.runs.find(r => r.place !== undefined)!;
      focus("#wait1");
      card(slot,stage,`Team due back in ${run.daysLeft}d. ${c.foodDays} full days of food left. ${c.builders(c.bases[0].id).length ? "" : "No builders home. "}Use +1 day to advance.`,redraw);
    } else {
      focus("#operations");
      card(slot,stage,stage === "kit" ? "Open Operations to check the team’s kit." :
        (c.bases[0].layout.hasEntrance() ? "Access planned. " : "") + "Open Operations to organise a supply run.",redraw);
    }
  }

  function kit() {
    const el = $("kitLesson");
    el.hidden = true;
    if (!get().guide.tour.active || get().guide.paused || get().guide.tour.skipped.includes("kit")) return;
    card(el.id,"kit","Stores are spares. Check Loadouts below for what each person actually carries. Look for a loaded gun and someone with a medikit.",kit,"Back to shelter",home);
  }

  function team(site: number | "search", selected: Set<number>, days:number) {
    const c = get(), stage = shelterStage(c);
    const el = $("teamLesson");
    el.hidden = true;
    for (const id of ["teamList","sendRun"]) $(id).classList.remove("tourFocus");
    if (site === "search" || (stage !== "supplies" && stage !== "return")) return;
    const redraw = () => team(site,selected,days);
    if (stage === "return") {
      card(el.id,stage,"They’re on their way. Return to the shelter to move time forward.",redraw,"Back to shelter",home);
      return;
    }
    const builders = c.builders(c.bases[0].id);
    const building = [...c.bases[0].layout.items.values()].some(i => i.workLeft > 0);
    const warn = building && !builders.some(b => !selected.has(b.id));
    const reason = c.checkRun(site,[...selected],days);
    const available = c.staff.filter(p => c.canScavenge(p));
    const text = !available.length ? "Nobody is fit and available. Return home to check recovery or wait for the team." :
      !selected.size && available.length === 1 ? "Tick the available survivor for a one-day trip. They’ll face any ambush alone." :
      !selected.size ? "Start with a one-day trip. Tick a fit survivor below. Two can cover each other if there’s trouble." :
      reason ?? ((warn ? "No builders will be home. Construction will pause. " : "") +
      `${selected.size} going for ${days}d. Check the risk, then choose Send them.`);
    $(reason ? "teamList" : "sendRun").classList.add("tourFocus");
    card(el.id,stage,text,redraw,available.length ? undefined : "Back to shelter",home);
    const place = c.findPlace(site);
    if (place) el.querySelector("strong")!.textContent = place.name;
  }
  return {base,kit,team};
}
