import { AREAS, areaOf } from "../../campaign/threat";
import { priceShare } from "../../tactical/attributes";
import { profileOf } from "../../campaign/staff";
import { SCRAP_VALUE } from "../../base/rooms";
import { Duty, dutyOf } from "../../campaign/allocation";
import { MARKET_LOT, MARKET_PRICE, MAX_RUN_DAYS, MAX_SEARCHERS, MAX_TEAM, Run, SCRAP_SALE, SITES, Traded, cleanChance, describeSupplies, runWhere } from "../../campaign/scavenge";
import { $, addItem, choiceButton, dayOptions, money, segmented, sendState, summaryButton } from "../dom";
import type { PanelSpec, Ui } from "../panel";
import { fillTeam, teamNames } from "../people";

/** Runs that belong on the scavenging panel: out for supplies, or searching for places. */
const scavenging = (r: Run) => r.transferTo === undefined && !r.recruit && !r.call && !r.repair && !r.patrol && r.site !== "community";

/** Scavenging: the stores, the black market, and sending people out for supplies or new places. */
export function scavengePanel(ui: Ui, teach?: (site:number | "search", team:Set<number>, days:number) => void): PanelSpec {
  /** A known place by id, or "search" to look for new ones. */
  let runSite: number | "search" = 1;
  const picker = $("scoutArea") as HTMLSelectElement;
  picker.add(new Option("Any neighbourhood", ""));
  AREAS.forEach((area, i) => picker.add(new Option(area, String(i))));
  let runDays = 1;
  const runTeam = new Set<number>();

  function summary() {
    const { campaign } = ui;
    const scavs = campaign.runs.filter(scavenging);
    const text = scavs.length
      ? scavs.map((r) => `${r.search ? "Scouting " + AREAS[areaOf(r)] : r.where ?? SITES[r.site].name}${r.ambush ? ", in trouble" : `, ${r.daysLeft}d`}`).join(" · ")
      : "Nobody out";
    summaryButton("openScavenge", "scavengeSummary", !!campaign.bases.length, text);
  }

  function draw() {
    const { campaign } = ui;
    const s = campaign.supplies;
    const days = campaign.foodDays;
    $("supplyRows").innerHTML = `
      <div class="row"><span>Food</span><span${days < 3 ? ' class="bad"' : ""}>${s.food}, ${days === Infinity ? "nobody to feed" : `${days} day${days === 1 ? "" : "s"} for ${campaign.mouths}`}</span></div>
      <div class="row"><span>Medicine</span><span>${s.medicine}</span></div>
      <div class="row"><span>Scrap</span><span>${s.scrap} (worth ${money(s.scrap * SCRAP_VALUE)} in rooms)</span></div>
      <div class="row"><span>Fuel</span><span>${s.fuel}</span></div>
      <div class="row"><span>Ammo</span><span>${s.ammo} spare clip${s.ammo === 1 ? "" : "s"} in the stores</span></div>`;

    const market = $("marketRows");
    market.replaceChildren();
    const sale = document.createElement("div");
    sale.className = "sendrow";
    sale.innerHTML = `<span class="dim">Scrap sells for ${money(SCRAP_SALE)} each. Building with it saves ${money(SCRAP_VALUE)}.</span>`;
    for (const n of [1, 5]) {
      const button = document.createElement("button");
      button.textContent = `Sell ${n} scrap`;
      button.disabled = s.scrap < n;
      button.onclick = () => {
        campaign.sellScrap(n);
        ui.persist();
        ui.refresh();
      };
      sale.append(button);
    }
    market.append(sale);
    $("marketTitle").textContent = campaign.sponsored ? "Government supplies · Fixed prices" : "Black market";
    const dealer = campaign.sponsored ? null : campaign.haggler();
    if (dealer) {
      const note = document.createElement("div");
      note.className = "dim";
      const share = Math.round(priceShare(profileOf(dealer)) * 100);
      note.textContent = `${dealer.name} does the dealing: ${share === 100 ? "the going rate" : `${Math.abs(share - 100)}% ${share < 100 ? "under" : "over"} what others would pay`}.`;
      market.append(note);
    }
    for (const kind of ["food", "medicine", "fuel", "ammo"] as Traded[]) {
      const n = MARKET_LOT[kind];
      const cost = campaign.buyCost(kind, n);
      const row = document.createElement("div");
      row.className = "sendrow";
      const heat = campaign.sponsored ? 1 : campaign.market[kind];
      row.innerHTML = `<span class="dim"></span><button type="button"></button>`;
      row.querySelector("span")!.textContent = `${n} ${kind} for ${money(cost)}${campaign.sponsored ? "" : heat > 1.05 ? `, ${Math.round((heat - 1) * 100)}% over the going rate of ${money(MARKET_PRICE[kind])} a unit` : `, ${money(MARKET_PRICE[kind])} a unit`}`;
      const b = row.querySelector("button")!;
      b.textContent = "Buy";
      const reason = campaign.checkBuy(kind, n);
      b.disabled = !!reason;
      if (reason) b.title = reason;
      b.addEventListener("click", () => {
        campaign.buy(kind, n);
        ui.persist();
        ui.refresh();
      });
      market.appendChild(row);
    }

    const runs = $("runList");
    runs.replaceChildren();
    for (const r of campaign.runs.filter(scavenging)) {
      const li = document.createElement("li");
      li.innerHTML = `<div><b></b><div class="meta"></div></div>`;
      li.querySelector("b")!.textContent = r.search ? "Scouting " + AREAS[areaOf(r)] : r.where ?? SITES[r.site].name;
      const found = r.search ? `${r.found ?? 0} new place${r.found === 1 ? "" : "s"}` : describeSupplies(r.loot);
      li.querySelector(".meta")!.textContent = `${teamNames(campaign, r.team)} · ${r.ambush ? "in a fight" : `back in ${r.daysLeft}d`} · found ${found}`;
      runs.appendChild(li);
    }
    if (!campaign.runs.some(scavenging)) runs.innerHTML = `<li class="dim">Nobody is out.</li>`;

    const sites = $("siteList");
    sites.replaceChildren();
    if (runSite !== "search" && !campaign.findPlace(runSite)) runSite = campaign.places[0]?.id ?? "search";
    const option = (picked: boolean, name: string, meta: string, pick: () => void) => {
      const b = choiceButton(name, meta, picked);
      b.addEventListener("click", () => {
        pick();
        draw();
      });
      addItem(sites, b);
    };
    for (const place of campaign.places) {
      const site = SITES[place.kind];
      const finds = Object.entries(site.yields).map(([k, [lo, hi]]) => `${k} ${lo}–${hi}`).join(", ");
      const area = areaOf(place);
      option(place.id === runSite, place.name, `${AREAS[area]} · ${campaign.assessment(area).label} · ${site.name}. ${describeSupplies(place.stock)} left. Each person finds ${finds} a day while it lasts.`, () => (runSite = place.id));
    }
    if (!campaign.places.length) sites.innerHTML = `<li class="dim">Nowhere left that you know of.</li>`;
    option(
      runSite === "search",
      "Search for new places",
      `${SITES.search.blurb} Up to ${MAX_SEARCHERS} people; each has a ${Math.round(campaign.searchChance * 100)}% chance a day of finding somewhere new. Scouts prioritise food and scrap when known sites run low.`,
      () => (runSite = "search"),
    );

    segmented($("runDays"), dayOptions(MAX_RUN_DAYS), runDays, (d) => {
      runDays = d;
      draw();
    });

    const searching = runSite === "search";
    $("areaPicker").hidden = !searching;
    const duty: Duty = searching ? "search" : dutyOf(campaign.findPlace(runSite)!.kind);
    fillTeam($("teamList"), campaign, { team: runTeam, duty, max: searching ? MAX_SEARCHERS : MAX_TEAM, showKit: true, changed: draw });
    const reason = searching && runTeam.size > MAX_SEARCHERS ? `No more than ${MAX_SEARCHERS} searching at once` : campaign.checkRun(runSite, [...runTeam], runDays);
    const kind = searching ? "search" : campaign.findPlace(runSite)!.kind;
    sendState("sendRun", "runOdds", "Send them", reason, `${Math.round(cleanChance(kind, runTeam.size, runDays, campaign.watch([...runTeam]), campaign.homeCity ? campaign.day : undefined) * 100)}% chance of getting back without trouble`, campaign.dutyWarnings(runSite, [...runTeam]));
    teach?.(runSite,runTeam,runDays);
  }

  $("sendRun").addEventListener("click", () => {
    const { campaign } = ui;
    const run = runSite === "search" ? campaign.startSearch([...runTeam], runDays, picker.value === "" ? undefined : Number(picker.value)) : campaign.startRun(runSite, [...runTeam], runDays);
    runTeam.clear();
    ui.persist();
    const who = run.team.length === 1 ? "One person heads" : `${run.team.length} head`;
    ui.toast(run.search ? `${who} to scout ${AREAS[run.area!]}` : `${who} out to ${runWhere(run)}`);
    ui.refresh();
    if (!$("teamLesson").hidden) $("teamLesson").scrollIntoView({block:"center"});
  });

  return { select: (id, area) => { runSite = id; picker.value = area === undefined ? "" : String(area); }, modal: "scavengeModal", open: "openScavenge", close: "closeScavenge", draw, summary };
}
