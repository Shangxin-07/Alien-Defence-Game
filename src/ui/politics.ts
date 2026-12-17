import { byCountry, Country, COUNTRIES, homeCountry } from "../geoscape/countries";
import { BLOCS } from "../geoscape/blocs";
import { distanceKm } from "../geoscape/geo";
import { checkNational, domestic, entryBlock, invited, nationalRun, negotiate, operation,
  scout, sendAid, sendNational, sponsors, stale, STATES, surveyBlock, SUPPORT, travelTime } from "../campaign/politics";
import { MAX_TEAM } from "../campaign/scavenge";
import { MISSIONS } from "../missions";
import { $, money, sendState } from "./dom";
import { fillTeam } from "./people";
import type { Ui } from "./panel";

const objectives = [
  "Reports from outside the border can establish need without sending personnel.",
  "Open a humanitarian corridor. Evacuate at least one civilian to restore a foothold.",
  "Restore local command. Disable the leader and extract a survivor, or clear the squad.",
  "Break the siege. Clear the stronghold so local forces can protect essential services.",
  "Investigate the final lead and eliminate or capture the remaining scout.",
  "No established alien presence. Local forces have taken responsibility.",
];

export function politicalPanel(ui: Ui, focus: (land: Country) => void, close: () => void) {
  const list = $("countryList") as HTMLSelectElement;
  const bases = $("nationalBase") as HTMLSelectElement;
  const scan = $("scanNation") as HTMLButtonElement;
  const team = new Set<number>();
  const legend = $("countryLegend");
  for (const [name,colour,symbol] of STATES) {
    const entry = document.createElement("span");
    entry.style.color = colour;
    entry.textContent = symbol + " " + name;
    legend.append(entry);
  }
  for (const land of COUNTRIES) list.add(new Option(land.name, land.id));
  const current = () => byCountry.get(list.value)!;
  function select(land: Country) {
    list.value = land.id;
    team.clear();
    focus(land);
    ui.refresh();
  }
  function change(action: () => void) {
    action();
    ui.persist();
    ui.refresh();
  }
  $("exitPolitics").onclick = close;
  list.onchange = () => select(current());
  $("homeNation").onclick = () => select(homeCountry(ui.campaign.homeCity!));
  $("nextNation").onclick = () => {
    const c = ui.campaign;
    const unknown = COUNTRIES.filter(x => !c.politics.records[x.id] && x.id !== c.politics.survey?.id);
    const distance = (x: Country) => distanceKm(c.homeCity!, x.site);
    const next = unknown.sort((a,b) => distance(a)-distance(b))[0];
    if (next) select(next);
    else ui.toast("All countries have been surveyed or assigned.");
  };
  const aid = $("nationalAid") as HTMLButtonElement;
  aid.onclick = () => change(() => sendAid(ui.campaign, current()));
  scan.onclick = () => change(() => scout(ui.campaign, current()));
  $("inviteNation").onclick = () => change(() => negotiate(ui.campaign, current()));
  bases.onchange = () => { team.clear(); draw(); };
  $("sendNation").onclick = () => change(() => {
    sendNational(ui.campaign, current(), Number(bases.value), [...team]);
    team.clear();
  });

  function draw() {
    const c = ui.campaign, p = c.politics, land = current(), r = p.records[land.id];
    const home = domestic(c,land), state = r?.seen ?? 0;
    const [label,colour,mark] = STATES[state];
    const records = Object.values(p.records);
    const free = records.filter(x => x.seen === 5).length;
    $("worldProgress").textContent = (free === COUNTRIES.length ? "Earth liberated" :
      records.length + " surveyed · " + free + "/" + COUNTRIES.length + " free") +
      " · " + money(sponsors(c)*SUPPORT) + " per grant";
    for (const [i,x] of COUNTRIES.entries()) {
      const report = p.records[x.id];
      const text = STATES[report?.seen ?? 0][2] + "  " + x.name + (report && stale(report,c.day) ? " · stale" : "");
      if (list.options[i].text !== text) list.options[i].text = text;
    }
    $("countryBloc").textContent = BLOCS.find(b => b.id === land.bloc)?.name ?? "";
    $("countryInfo").style.borderColor = $("countryState").style.color = colour;
    $("countryState").textContent = mark + " " + label + (home ? " · Home nation" : "");
    $("countryReport").textContent = r ? "Day " + r.day + " · " +
      (stale(r,c.day) ? "Stale · Hatched on map" : r.day === c.day || state === 5 ? "High confidence" : "Moderate confidence") +
      " · " + r.evidence : "No verified assessment. Click a country or select one above.";
    $("surveyStatus").textContent = p.survey ? "Surveying " + byCountry.get(p.survey.id)!.name + " · Report on day " + p.survey.due : "";
    scan.hidden = state === 5;
    scan.disabled = !!surveyBlock(c,land);
    scan.textContent = (r?.cleared ? "Verify handover" : r ? "Refresh intelligence" : "Scout remotely") + " · Next day";
    const permission = invited(c,land);
    const access = home ? "Domestic operations" : r?.credited ? "Sponsor · " + money(SUPPORT) + " per grant" :
      state === 5 ? "Independent · No intervention credited" : r?.victories && permission ? "Joint operations agreement" :
      permission ? "One mission · Expires day " + r.invitation : "Entry closed";
    $("diplomacy").textContent = access + (home ? "" : " · No base rights") +
      (r ?  " · National trust " + r.trust : "") + " · Home trust " + c.trust;
    aid.hidden = home || !r || r.trust >= 0 || state === 5;
    aid.disabled = r?.aidDay === c.day || c.supplies.food < 5;
    aid.textContent = r?.aidDay === c.day ? "Relief sent · Return tomorrow" :
      "Send relief · 5 food (" + c.supplies.food + " stored) · Up to +2 trust";
    const reason = entryBlock(c,land), run = nationalRun(c);
    const objective = r?.cleared && !r.credited ? "Last lead cleared. Local confirmation outstanding." : objectives[state];
    $("nationalGoal").textContent = run?.call?.country === land.id ?
      "Team dispatched · " + Math.max(0, Math.ceil((run.arrive! - c.time)/3600000)) + " h to arrival" :
      objective + (state > 0 && state < 5 ? " " + (reason || MISSIONS[operation(r)].name +
        (permission ? "" : " · One mission within three days.")) : "");
    $("inviteNation").hidden = !!reason || permission;
    const hidden = !!reason || !permission || !!run;
    $("nationalTeamBox").hidden = hidden;
    if (run && run.call?.country !== land.id) $("nationalGoal").textContent += " Team operating in " + byCountry.get(run.call!.country!)!.name + ".";
    if (hidden) return;
    const origin = Number(bases.value);
    bases.replaceChildren(...c.bases.map(b => new Option(b.name + " · " + travelTime(c,land,b.id) + " h by partner transport", String(b.id))));
    if (c.bases.some(b => b.id === origin)) bases.value = String(origin);
    const base = Number(bases.value);
    fillTeam($("nationalTeam"), c, { team, duty: "hunt", base, max: MAX_TEAM, showKit: true, changed: draw });
    sendState("sendNation","nationalOdds","Dispatch team",checkNational(c,land,base,[...team]),"Partner transport provided",c.dutyWarnings("sighting",[...team]));
  }
  return { current, select, draw };
}
